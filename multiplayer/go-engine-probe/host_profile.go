package main

import (
 "errors"
 "runtime"
 "sync"
 "github.com/dop251/goja"
)

// Existing game defaults are unchanged. Hockey is a proposed profile only;
// its factory, admission, persistence and player UI must qualify separately.
type hostProfile struct { snapshotHz, maxMessagesPerSecond int; isolatedDuels bool }
func profileFor(game string, requestedHz int)(hostProfile,error){
 switch game{
 case "puzzle-bubble","infinite-stairs","fish-bread","dance":
  if requestedHz!=0&&requestedHz!=15{return hostProfile{},errors.New("unsupported legacy cadence")}
  return hostProfile{15,60,false},nil
 case "air-hockey":
  if requestedHz==0{requestedHz=30}
  if requestedHz!=30&&requestedHz!=60{return hostProfile{},errors.New("unsupported hockey cadence")}
  return hostProfile{requestedHz,70,true},nil
 default:return hostProfile{},errors.New("unsupported game profile")
 }
}
var hostCompileOnce sync.Once
var hostProgram *goja.Program
var hostProgramError error
func compiledHostProgram()(*goja.Program,error){
 hostCompileOnce.Do(func(){hostProgram,hostProgramError=goja.Compile("host.bundle.js",string(hostBundle),false)})
 return hostProgram,hostProgramError
}

// Each isolated duel owns one runtime and one lock. Values never cross
// runtime boundaries. The task returns a Go error, not a goja.Value.
type duelRuntime struct { mu sync.Mutex; vm *goja.Runtime }
func newDuelRuntime(p *goja.Program)(*duelRuntime,error){
 if p==nil{return nil,errors.New("missing compiled program")}
 vm:=goja.New();if _,err:=vm.RunProgram(p);err!=nil{return nil,err};return &duelRuntime{vm:vm},nil
}
func(d *duelRuntime) withVM(fn func(*goja.Runtime)error)error{
 d.mu.Lock();defer d.mu.Unlock();return fn(d.vm)
}
// One bounded batch. No overlapping work on a Runtime even if two batches
// overlap. A failed duel does not prevent unrelated duels from advancing.
// The future live dispatcher must keep a single in-flight batch per tick,
// account for missed deadlines, and quarantine only the failed duel.
func stepDuelBatch(duels []*duelRuntime,workers int,step func(int,*goja.Runtime)error)[]error{
 out:=make([]error,len(duels));if len(duels)==0{return out}
 if workers<1{workers=1};if workers>runtime.GOMAXPROCS(0){workers=runtime.GOMAXPROCS(0)};if workers>len(duels){workers=len(duels)}
 var wg sync.WaitGroup
 for w:=0;w<workers;w++{wg.Add(1);go func(w int){defer wg.Done();for i:=w;i<len(duels);i+=workers{if duels[i]==nil{out[i]=errors.New("missing duel");continue};out[i]=duels[i].withVM(func(vm *goja.Runtime)error{return step(i,vm)})}}(w)}
 wg.Wait();return out
}

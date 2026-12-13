package main
import("errors";"testing";"github.com/dop251/goja")
func TestHostProfilePreservesExistingCadence(t *testing.T){
 for _,g:=range []string{"puzzle-bubble","infinite-stairs","fish-bread","dance"}{p,e:=profileFor(g,0);if e!=nil||p.snapshotHz!=15||p.maxMessagesPerSecond!=60||p.isolatedDuels{t.Fatal(g,p,e)};if _,e=profileFor(g,60);e==nil{t.Fatal("legacy override accepted")}}
 for _,hz:=range []int{0,30,60}{p,e:=profileFor("air-hockey",hz);if e!=nil||p.maxMessagesPerSecond!=70||!p.isolatedDuels{t.Fatal(p,e)}}
 if _,e:=profileFor("air-hockey",15);e==nil{t.Fatal("bad hockey profile")}
 if _,e:=newMatchHostForGame(4,30000,"air-hockey");e==nil{t.Fatal("invalid duel capacity became available")}
}
func TestDuelRuntimeIsolationAndFailure(t *testing.T){
 p,e:=goja.Compile("isolation.js","var score=0;",false);if e!=nil{t.Fatal(e)}
 ds:=make([]*duelRuntime,15);for i:=range ds{ds[i],e=newDuelRuntime(p);if e!=nil{t.Fatal(e)}}
 for tick:=0;tick<120;tick++{errs:=stepDuelBatch(ds,4,func(i int,vm *goja.Runtime)error{if i==3{return errors.New("one duel failed")};return vm.Set("score",vm.Get("score").ToInteger()+int64(i+1))});for i,e:=range errs{if (i==3)!=(e!=nil){t.Fatal(i,e)}}}
 for i,d:=range ds{e=d.withVM(func(vm *goja.Runtime)error{want:=int64((i+1)*120);if i==3{want=0};if vm.Get("score").ToInteger()!=want{t.Fatalf("duel %d state leaked",i)};return nil});if e!=nil{t.Fatal(e)}}
}

package main
import("encoding/json";"fmt";"os";"runtime";"sort";"time";"math";"strconv";"strings";"github.com/dop251/goja")
type rosterRow struct{ID string `json:"id"`;ClassID string `json:"classId"`;ClassLabel string `json:"classLabel"`;Number int `json:"number"`;Color string `json:"color"`;Status string `json:"status,omitempty"`}
type cursor struct{ID string `json:"id"`;After int `json:"after"`;FieldAfter int `json:"fieldAfter"`}
type field struct{Shot json.RawMessage `json:"shot"`;Lost bool `json:"lost"`;EventSeq int `json:"eventSeq"`;NextInputSeq int `json:"nextInputSeq"`;Events []struct{Type string `json:"type"`} `json:"events"`}
type projection struct{Phase string `json:"phase"`;EventSeq int `json:"eventSeq"`;Field *field `json:"field"`}
type batchReply struct{Players []rosterRow `json:"players"`;Views []struct{ID string `json:"id"`;View projection `json:"view"`} `json:"views"`}
type engine struct{vm *goja.Runtime;dispatch goja.Callable}
func makeEngine(program *goja.Program,config any)*engine{vm:=goja.New();_,e:=vm.RunProgram(program);must(e);create,ok:=goja.AssertFunction(vm.Get("hojaCreate"));if !ok{panic("missing create")};raw,e:=json.Marshal(config);must(e);v,e:=create(goja.Undefined(),vm.ToValue(string(raw)));must(e);d,ok:=goja.AssertFunction(v);if !ok{panic("missing dispatch")};return &engine{vm,d}}
func(e *engine) call(cmd map[string]any,out any)int{cmd["abi"]=1;raw,err:=json.Marshal(cmd);must(err);v,err:=e.dispatch(goja.Undefined(),e.vm.ToValue(string(raw)));must(err);reply:=v.String();if out!=nil{must(json.Unmarshal([]byte(reply),out))};return len(reply)}
func quantile(a []float64,p float64)float64{if len(a)==0{return 0};b:=append([]float64(nil),a...);sort.Float64s(b);return b[int(math.Ceil(float64(len(b))*p))-1]}
func millis(d time.Duration)float64{return float64(d)/float64(time.Millisecond)}
func rssMiB()float64{raw,e:=os.ReadFile("/proc/self/status");if e!=nil{return -1};for _,l:=range strings.Split(string(raw),"\n"){if strings.HasPrefix(l,"VmRSS:"){f:=strings.Fields(l);n,_:=strconv.ParseFloat(f[1],64);return n/1024}};return -1}
func benchmark(program *goja.Program,n,seconds int){
 if n<2||n>150||seconds<10||seconds>120{panic("invalid benchmark settings")}
 roster:=make([]rosterRow,n);seats:=make([]cursor,n);ids:=map[string]int{};chars:=[]string{"HOJA","NAHANSANG","SUMAKSAE","CHILJIDO_ELDER","MURYEONG_KING","BANGASAYUSANG","GWANGGAETO_KING"}
 for i:=range roster{c,label,color:="a","1반","#123456";if i>=n/2{c,label,color="b","2반","#654321"};id:=fmt.Sprintf("p%03d",i);number:=i+1;if c=="b"{number=i-n/2+1};roster[i]=rosterRow{ID:id,ClassID:c,ClassLabel:label,Number:number,Color:color};seats[i]=cursor{ID:id};ids[id]=i}
 runtime.GC();e:=makeEngine(program,map[string]any{"gameId":"puzzle-bubble","roster":roster,"options":map[string]any{"mode":"class","stage":"fast","seed":42,"durationMs":seconds*1000}})
 for i,p:=range roster{var a struct{Accepted bool};e.call(map[string]any{"op":"choose","id":p.ID,"round":1,"character":chars[i%len(chars)]},&a);if !a.Accepted{panic("choice rejected")}}
 e.call(map[string]any{"op":"start","round":1,"now":0},nil)
 var view batchReply; e.call(map[string]any{"op":"views","seats":seats},&view)
 var stepTimes,viewTimes,inputTimes,frames []float64;accepted,rejected,settled,steps,bytes,late,eliminated:=0,0,0,0,0,0,0;var peakHeap,peakRSS float64
 start:=time.Now()
 for frame:=0;frame<seconds*15;frame++{
  t:=time.Now();it:=time.Now()
  statuses:=map[string]string{};for _,p:=range view.Players{statuses[p.ID]=p.Status}
  for _,x:=range view.Views{f:=x.View.Field;i:=ids[x.ID];if x.View.Phase!="playing"||statuses[x.ID]=="out"||f==nil||f.Lost||string(f.Shot)!="null"{continue};if (frame+i)%4!=0{continue}
   var a struct{Accepted bool}
   if (frame+i)%20==0{e.call(map[string]any{"op":"input","id":x.ID,"round":1,"seq":f.NextInputSeq,"action":"skill"},&a);if a.Accepted{accepted++}else{rejected++};if a.Accepted{f.NextInputSeq++}}
   e.call(map[string]any{"op":"input","id":x.ID,"round":1,"seq":f.NextInputSeq,"action":"fire","angle":math.Sin(float64(i)*1.7+float64(frame)*.41)*.85},&a);if a.Accepted{accepted++}else{rejected++}
  }
  inputTimes=append(inputTimes,millis(time.Since(it)))
  st:=time.Now();var advanced struct{Advanced int;Phase string};e.call(map[string]any{"op":"step","round":1,"count":8},&advanced);stepTimes=append(stepTimes,millis(time.Since(st)));steps+=advanced.Advanced
  vt:=time.Now();view=batchReply{};bytes+=e.call(map[string]any{"op":"views","seats":seats},&view);viewTimes=append(viewTimes,millis(time.Since(vt)))
  for _,x:=range view.Views{i:=ids[x.ID];seats[i].After=x.View.EventSeq;if x.View.Field!=nil{seats[i].FieldAfter=x.View.Field.EventSeq;for _,event:=range x.View.Field.Events{if event.Type=="settle"{settled++}}}}
  elapsed:=millis(time.Since(t));frames=append(frames,elapsed);if elapsed>1000.0/15{late++}
  if frame%15==0||advanced.Phase=="finished"{var m runtime.MemStats;runtime.ReadMemStats(&m);peakHeap=math.Max(peakHeap,float64(m.HeapAlloc)/1048576);peakRSS=math.Max(peakRSS,rssMiB())}
  if advanced.Phase=="finished"{break}
 }
 wall:=millis(time.Since(start));for _,p:=range view.Players{if p.Status!="alive"{eliminated++}}
 if accepted==0||settled==0||steps==0{panic("benchmark did not exercise engine")}
 result:=map[string]any{"n":n,"logicalSeconds":float64(steps)/120,"wallMs":wall,"speedRatio":float64(steps)/120/(wall/1000),"frames":len(frames),"steps":steps,"frameP95Ms":quantile(frames,.95),"frameP99Ms":quantile(frames,.99),"frameMaxMs":quantile(frames,1),"step8P95Ms":quantile(stepTimes,.95),"viewBatchP95Ms":quantile(viewTimes,.95),"inputBatchP95Ms":quantile(inputTimes,.95),"overBudgetFrames":late,"accepted":accepted,"rejected":rejected,"settles":settled,"notAliveFinal":eliminated,"snapshotJSONBytes":bytes,"peakSampleHeapMiB":peakHeap,"peakSampleRSSMiB":peakRSS,"phase":view.Views[0].View.Phase}
 raw,err:=json.Marshal(result);must(err);fmt.Println("GOJA_BENCH "+string(raw));runtime.KeepAlive(e)
}
func runBench(bundle []byte){program,err:=goja.Compile("engine",string(bundle),false);must(err);seconds:=30;if x:=os.Getenv("HOJA_BENCH_SECONDS");x!=""{seconds,err=strconv.Atoi(x);must(err)};sizes:=os.Getenv("HOJA_BENCH_SIZES");if sizes==""{sizes="10,20,30"};for _,s:=range strings.Split(sizes,","){n,err:=strconv.Atoi(s);must(err);benchmark(program,n,seconds)}}

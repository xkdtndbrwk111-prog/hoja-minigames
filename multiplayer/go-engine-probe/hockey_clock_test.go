package main

import(
 "encoding/json"
 "fmt"
 "net/http/httptest"
 "strings"
 "sync"
 "testing"
 "time"
 "github.com/gorilla/websocket"
)
func TestDuelDeadlinesSkipStaleWakeups(t *testing.T){
 start:=time.Now();next,n:=nextDuelDeadline(start,start.Add(25*time.Millisecond),8*time.Millisecond)
 if n!=3||next.Sub(start)!=32*time.Millisecond{t.Fatal(n,next.Sub(start))}
 var s duelClockStats;s.observe(101*time.Millisecond,3);s.observe(time.Millisecond,0)
 if s.ticks.Load()!=2||s.skipped.Load()!=3||s.late100.Load()!=1||s.maxLateNS.Load()!=101000000{t.Fatal(s.snapshot())}
}
func TestTenIndependentHockeyHostsWebSocket(t *testing.T){
 const matches=10
 type room struct{h *matchHost;server *httptest.Server}
 rooms:=make([]room,matches)
 for i:=range rooms{
  h,e:=newMatchHostForGame(2,30000,"air-hockey");if e!=nil{t.Fatal(e)}
  h.store,e=openGameResultStore(t.TempDir(),"air-hockey");if e!=nil{t.Fatal(e)}
  rooms[i]=room{h,httptest.NewServer(h.handler())}
  go h.loopHockey(i)
 }
 defer func(){for _,r:=range rooms{r.h.shutdown();r.server.Close()}}()
 type invitation struct{Classes []struct{EntryToken string}}
 type credential struct{SessionID,PlayerToken,ID string}
 type wire struct{Type string;Accepted bool;RequestID int;View struct{Phase,SelfID string;Side int;Field struct{State struct{T int;M [][]float64}}}}
 var wg sync.WaitGroup;errs:=make(chan error,matches)
 for i,r:=range rooms{wg.Add(1);go func(i int,r room){defer wg.Done();errs<-func()error{
  call:=func(op string,v any,out any)error{b,e:=json.Marshal(v);if e!=nil{return e};reply,e:=r.h.call(op,"",b);if e!=nil{return e};if !reply.OK{return fmt.Errorf("%s: %s",op,reply.Error)};if out!=nil{return json.Unmarshal(reply.Body,out)};return nil}
  var inv invitation;if e:=call("invitations",map[string]any{},&inv);e!=nil{return e};if len(inv.Classes)!=1{return fmt.Errorf("class count")}
  peers:=make([]*websocket.Conn,2);creds:=make([]credential,2)
  defer func(){for _,c:=range peers{if c!=nil{c.Close()}}}()
  read:=func(c *websocket.Conn,pred func(wire)bool)(wire,error){c.SetReadDeadline(time.Now().Add(12*time.Second));for{var v wire;if e:=c.ReadJSON(&v);e!=nil{return v,e};if pred(v){return v,nil}}}
  for j:=0;j<2;j++{
   if e:=call("join",map[string]any{"entryToken":inv.Classes[0].EntryToken,"number":j+1,"name":fmt.Sprintf("T%d",j+1)},&creds[j]);e!=nil{return e}
   header:=map[string][]string{"Origin":{r.server.URL}};c,_,e:=websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(r.server.URL,"http")+"/match",header);if e!=nil{return e};peers[j]=c
   if e=c.WriteJSON(map[string]any{"type":"hello","version":1,"sessionId":creds[j].SessionID,"playerToken":creds[j].PlayerToken});e!=nil{return e}
   v,e:=read(c,func(v wire)bool{return v.Type=="welcome"});if e!=nil{return e};if v.View.SelfID!=creds[j].ID{return fmt.Errorf("wrong seat")}
   if e=c.WriteJSON(map[string]any{"type":"choice","requestId":1,"round":1,"character":"HOJA"});e!=nil{return e}
   v,e=read(c,func(v wire)bool{return v.Type=="ack"&&v.RequestID==1});if e!=nil||!v.Accepted{return fmt.Errorf("choice %v",e)}
  }
  // Reject a valid seat token paired with a different duel's session ID.
  foreign,e:=rooms[(i+1)%matches].h.call("invitations","",json.RawMessage(`{}`));if e!=nil{return e};var other struct{SessionID string};if e=json.Unmarshal(foreign.Body,&other);e!=nil{return e};if other.SessionID==creds[0].SessionID{return fmt.Errorf("duplicate session")}
  bad,_,e:=websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(r.server.URL,"http")+"/match",map[string][]string{"Origin":{r.server.URL}});if e!=nil{return e}
  if e=bad.WriteJSON(map[string]any{"type":"hello","version":1,"sessionId":other.SessionID,"playerToken":creds[0].PlayerToken});e!=nil{bad.Close();return e};v,e:=read(bad,func(v wire)bool{return v.Type=="fatal"||v.Type=="welcome"});bad.Close();if e!=nil||v.Type!="fatal"{return fmt.Errorf("foreign session not rejected: %v",e)}
  if e:=call("prepare",map[string]any{"delayMs":150},nil);e!=nil{return e}
  for j,c:=range peers{
   v,e:=read(c,func(v wire)bool{return v.View.Phase=="playing"});if e!=nil{return e}
   if v.View.Side!=j||v.View.SelfID!=creds[j].ID{return fmt.Errorf("cross-duel seat")}
   x:=200+i*10;if j==1{x=1240-i*10}
   if e=c.WriteJSON(map[string]any{"type":"input","requestId":2,"round":1,"input":map[string]any{"seq":0,"s":[][]int{{100,x,180+j*300}}}});e!=nil{return e}
   v,e=read(c,func(v wire)bool{return v.Type=="ack"&&v.RequestID==2});if e!=nil||!v.Accepted{return fmt.Errorf("input %v",e)}
  }
  for _,c:=range peers{v,e:=read(c,func(v wire)bool{return v.View.Phase=="playing"&&v.View.Field.State.T>=120});if e!=nil{return e};if len(v.View.Field.State.M)!=2{return fmt.Errorf("wrong mallet count")}}
  if r.h.hockeyClock.ticks.Load()==0{return fmt.Errorf("independent clock not running")}
  if r.h.sentFrames.Load()==0{return fmt.Errorf("no actual WS traffic")}
  return nil
 }()}(i,r)}
 wg.Wait();close(errs);for e:=range errs{if e!=nil{t.Error(e)}}
 var frames,bytes uint64
 for _,r:=range rooms{frames+=r.h.sentFrames.Load();bytes+=r.h.sentBytes.Load();t.Log(r.h.hockeyClock.snapshot())}
 t.Logf("20 clients / 10 isolated real Goja hosts with WS: frames=%d bytes=%d",frames,bytes)
}

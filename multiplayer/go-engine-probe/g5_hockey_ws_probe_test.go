package main

import (
 "encoding/json"
 "fmt"
 "net/http"
 "net/http/httptest"
 "os"
 "strings"
 "testing"
 "time"

 "github.com/dop251/goja"
 "github.com/gorilla/websocket"
)

// This fixture uses native matchHost.servePeer and actual WebSocket connections,
// but the dispatcher is deliberately test-only, not a P5/signed production mount.
func TestG5NativeWebSocketSeats(t *testing.T) {
 bundle,err:=os.ReadFile("g5-hockey-ws-probe.bundle.js")
 if err!=nil {t.Fatal(err)}
 program,err:=goja.Compile("g5-ws-probe",string(bundle),false)
 if err!=nil {t.Fatal(err)}
 for _,n:=range []int{21,22}{
  t.Run(fmt.Sprint(n),func(t *testing.T){
   vm:=goja.New()
   if err:=vm.Set("hojaToken",hostToken);err!=nil {t.Fatal(err)}
   if _,err:=vm.RunProgram(program);err!=nil {t.Fatal(err)}
   makeProbe,ok:=goja.AssertFunction(vm.Get("hojaG5SocketProbe"))
   if !ok {t.Fatal("missing test-only probe")}
   roster:=make([]hockeyRosterSeat,n)
   for i:=range roster{roster[i]=hockeyRosterSeat{Number:2*i+1,Name:fmt.Sprintf("T%d",i+1)}}
   cfg:=map[string]any{"roster":roster};if n==21{cfg["botLevel"]=2} // fixture only; not a product difficulty decision
   raw,_:=json.Marshal(cfg)
   dispatcher,err:=makeProbe(goja.Undefined(),vm.ToValue(string(raw)));if err!=nil{t.Fatal(err)}
   dispatch,ok:=goja.AssertFunction(dispatcher);if !ok{t.Fatal("missing dispatcher")}
   profile,err:=profileFor("air-hockey",0);if err!=nil{t.Fatal(err)}
   h:=&matchHost{gameID:"air-hockey",profile:profile,vm:vm,dispatch:dispatch,peers:map[string]*hostPeer{},start:time.Now(),stop:make(chan struct{}),capacity:22}
   server:=httptest.NewServer(http.HandlerFunc(h.ws));defer server.Close();defer h.shutdown()
   peers:=make([]*websocket.Conn,0,n+2)
   defer func(){for _,p:=range peers{p.Close()}}()
   call:=func(op string,body any,want bool)json.RawMessage{
    b,err:=json.Marshal(body);if err!=nil{t.Fatal(err)}
    r,err:=h.call(op,"",b);if err!=nil||r.OK!=want{t.Fatalf("%s want %t got %v %v (%s)",op,want,r.OK,err,r.Error)};return r.Body
   }
   type teacherStatus struct{SessionID string;Joined,Connected int;Started bool}
   status:=func()teacherStatus{var s teacherStatus;if err:=json.Unmarshal(call("teacherStatus",map[string]any{},true),&s);err!=nil{t.Fatal(err)};return s}
   session:=status().SessionID
   type seat struct{ID,SessionID,PlayerToken string;Number int}
   type hello struct{Type string;View struct{SelfID,Phase string}}
   connect:=func(s seat,want string)*websocket.Conn{
    p,_,err:=websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(server.URL,"http")+"/match",http.Header{"Origin":[]string{server.URL}})
    if err!=nil{t.Fatal(err)};peers=append(peers,p)
    p.SetReadDeadline(time.Now().Add(15*time.Second))
    if err:=p.WriteJSON(map[string]any{"type":"hello","version":1,"sessionId":s.SessionID,"playerToken":s.PlayerToken});err!=nil{t.Fatal(err)}
    var welcome hello;if err:=p.ReadJSON(&welcome);err!=nil||welcome.Type!=want{t.Fatalf("hello want %s got %s %v",want,welcome.Type,err)}
    if want=="welcome"&&welcome.View.SelfID!=s.ID{t.Fatal("cross-seat welcome")}
    return p
   }
   seats:=make([]seat,n);plan:=map[string]any{"sessionId":session}
   for i,r:=range roster{
    q:=map[string]any{"sessionId":session,"classId":"A","number":r.Number,"requestId":hostToken()}
    b:=call("scopedSeat",q,true);if err:=json.Unmarshal(b,&seats[i]);err!=nil{t.Fatal(err)}
    if seats[i].Number!=r.Number||seats[i].SessionID!=session||!safeSessionID.MatchString(seats[i].PlayerToken){t.Fatal("invalid teacher-issued human seat")}
    if i==0&&string(b)!=string(call("scopedSeat",q,true)){t.Fatal("lost response did not recover same seat")}
    if i==n-1{
     if s:=status();s.Joined!=n||s.Connected!=n-1{t.Fatalf("missing connection preflight %+v",s)}
     call("prepare",plan,false)
    }
    connect(seats[i],"welcome")
   }
   call("scopedSeat",map[string]any{"sessionId":session,"classId":"A","number":150,"requestId":hostToken()},false)
   if s:=status();s.Joined!=n||s.Connected!=n{t.Fatalf("human counts %+v",s)}
   var topology []struct{HumanIDs []string;BotID *string}
   if err:=json.Unmarshal(call("prepare",plan,true),&topology);err!=nil||len(topology)!=11{t.Fatal("wrong topology",err)}
   var bots,humans int
   seen:=map[string]bool{}
   for _,pair:=range topology{for _,id:=range pair.HumanIDs{if seen[id]{t.Fatal("duplicate human")};seen[id]=true;humans++};if pair.BotID!=nil{bots++}}
   if humans!=n||bots!=22-n{t.Fatal("human / bot topology mismatch")}
   for _,s:=range seats{if !seen[s.ID]{t.Fatal("seat lost")}}
   if n==21{
    bot:=topology[10].BotID
    if bot==nil||!strings.HasPrefix(*bot,"bot:")||seen[*bot]{t.Fatal("fake human bot")}
    connect(seat{SessionID:session,PlayerToken:*bot},"fatal")
   }
   connect(seat{SessionID:session,PlayerToken:hostToken()},"fatal")
   // Existing native socket replacement fences old connection. No second seat.
   last:=seats[n-1];replacement:=connect(last,"welcome")
   if err:=replacement.WriteJSON(map[string]any{"type":"input","requestId":1,"round":1,"input":map[string]any{"seq":1,"s":[][]int{{0,400,380}}}});err!=nil{t.Fatal(err)}
   var ack struct{Type string;Accepted bool};if err:=replacement.ReadJSON(&ack);err!=nil||ack.Type!="ack"||!ack.Accepted{t.Fatal("authenticated input failed",err,ack)}
   if s:=status();s.Joined!=n||s.Connected!=n{t.Fatalf("replacement changed human counts %+v",s)}
   // Manual clock batches: CPU advances inside canonical engine without a WS peer.
   call("tick",map[string]any{"steps":500},true)
   call("tick",map[string]any{"steps":500},true)
   before:=call("probeView",map[string]any{"playerToken":last.PlayerToken},true)
   call("tick",map[string]any{"steps":120},true)
   after:=call("probeView",map[string]any{"playerToken":last.PlayerToken},true)
   if string(before)==string(after){t.Fatal("simulation not advancing")}
   var results []struct{Rows []struct{ID string;Number int};Bot *struct{ID,Kind string};Rewards struct{Coins,HallOfFame bool};EligibleForHumanRank bool}
   if err:=json.Unmarshal(call("probeStop",map[string]any{},true),&results);err!=nil||len(results)!=11{t.Fatal("result projection",err)}
   rowCount:=0
   for _,r:=range results{for _,row:=range r.Rows{if !seen[row.ID]||row.Number<=0{t.Fatal("non-human in human result rows")};rowCount++};if r.Bot!=nil&&(r.Bot.Kind!="bot"||r.Rewards.Coins||r.Rewards.HallOfFame||r.EligibleForHumanRank){t.Fatal("bot reward/rank leakage")}}
   if rowCount!=n{t.Fatal("wrong human result count")}
   t.Logf("G5_WS_PROBE_PASS distinct_humans=%d bots=%d duels=%d result_humans=%d native_socket_replacement=true",n,bots,len(topology),rowCount)
  })
 }
}

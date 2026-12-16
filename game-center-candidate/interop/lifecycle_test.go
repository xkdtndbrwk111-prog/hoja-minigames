package main

import (
 "context"
 "encoding/json"
 "net/http"
 "net/http/httptest"
 "os"
 "os/exec"
 "strings"
 "sync"
 "testing"
 "time"
 auth "hoja.local/game-center-student-auth-candidate"
 api "hoja.local/game-center-student-auth-candidate/phoneapi"
)

// Candidate-only cross-repo integration. Signed host fixture and explicit
// test driver stand in for actual game timing; all student API replies,
// frozen lobby, preparation, grant and settlement are real candidate code.
func TestFrontendDurableLifecycleInterop(t *testing.T){
 var seatsMu sync.Mutex
 seats:=map[int]bool{}
 m,_,_,_,room:=setupPreparationControl(t,func(q controlRequest)testControlReply{
  switch q.Action{
  case "scopedSeat":
   var v struct{Number int}
   if json.Unmarshal(q.Payload,&v)!=nil||v.Number!=3&&v.Number!=25{return testControlReply{"rejected",json.RawMessage(`{}`),false}}
   seatsMu.Lock();seats[v.Number]=true;seatsMu.Unlock()
   id:="a";if v.Number==25{id="b"}
   raw,_:=json.Marshal(map[string]any{"id":strings.Repeat(id,48),"sessionId":strings.Repeat("5",48),"playerToken":strings.Repeat(id,48),"number":v.Number,"name":"가상","classId":"A"})
   return testControlReply{"ok",raw,false}
  case "status":
   seatsMu.Lock();n:=len(seats);seatsMu.Unlock()
   raw,_:=json.Marshal(map[string]any{"hostBoot":strings.Repeat("a",48),"sessionId":strings.Repeat("5",48),"reservation":map[string]string{"reservationId":strings.Repeat("3",48),"setupDigest":strings.Repeat("6",64)},"phase":"waiting","round":1,"startAt":nil,"admissionOpen":true,"joined":n,"connected":n})
   return testControlReply{"ok",raw,false}
  case "prepare":return testControlReply{"ok",json.RawMessage(`{"round":1,"phase":"playing","startAt":null}`),false}
  case "resultAck":return testControlReply{"ok",json.RawMessage(`{"accepted":true}`),false}
  default:return testControlReply{"rejected",json.RawMessage(`{}`),false}
  }
 })
 now:=m.now().UnixMilli()
 plan:=studentStartPlan{Fee:3,WarningAt:now+60000,StopAt:now+90000,StartBy:now+45000}
 if e:=m.prepareStudentAdmission(room,4,"policy1",now+90000,true);e!=nil{t.Fatal(e)}
 s,_,tokens:=registeredAdmissionFixture(t,m,room,boundGame,3,25)
 registered:=func(p auth.Principal,r Room)bool{
  for _,token:=range tokens{who,self,e:=s.Authenticate(token);if e!=nil||who!=p{continue}
   for _,member:=range lobbyMembers(r){if member.Principal==p&&member.Self.Number==self.Number&&member.Self.DisplayName==self.Name{return true}}
  };return false
 }
 var bridge frozenStudentLobby
 fresh:=func(r Room)bool{
  if !bridge.fresh(r){return false}
  for _,member:=range lobbyMembers(r){if !registered(member.Principal,r){return false}};return true
 }
 authority:=studentProjectionAuthority{m:m,context:func(auth.Principal)(api.Context,error){
  bal:=40;return api.Context{CoinBalance:&bal,Available:true,PolicyRevision:"policy1",WarningAt:&plan.WarningAt,StopAt:&plan.StopAt,Quotes:[]api.Quote{{GameID:"bubble",Mode:"friends",Coins:3}}},nil
 },consent:func(p auth.Principal,q api.Start)error{return bridge.consent(room,p,q,registered)}}
 h,lobby,e:=newStudentPhoneEndpointParts(s,authority,preparationAuthority{m,func(p auth.Principal,r Room)bool{return fresh(r)&&registered(p,r)}},m,admissionOrigin,time.Now)
 if e!=nil{t.Fatal(e)}
 bridge=frozenStudentLobby{m,lobby}
 l:=ledgerFixture{t.TempDir()};var init map[string]any
 dispatches,reads,ends:=0,0,0
 board:=func(v ledgerProof)studentBoardCharge{return studentBoardCharge{State:v.State,MatchID:v.MatchID,TxID:v.TxID,ReceiptID:v.ReceiptID,RosterDigest:v.RosterDigest,PolicyRevision:v.PolicyRevision,Participants:v.Participants,Fee:v.Fee}}
 starter:=&studentMatchStarter{m:m,fresh:func(r Room,_ studentStartPlan)bool{return fresh(r)},charge:func(_ Room,c studentChargeIntent,dispatch bool)(studentBoardCharge,error){
  if dispatch{dispatches++;l.call(t,"init",map[string]any{"n":2,"fee":3,"matchId":"match1","txId":c.TxID},&init);l.proof(t,"charge",nil);return studentBoardCharge{},errStudentStartPending}
  reads++;return board(l.proof(t,"charge",map[string]any{"readOnly":true})),nil
 }}
 settler:=&studentMatchSettler{m:m,closeLobby:bridge.close,settle:func(_ Room,i studentSettlementIntent)(studentBoardCharge,error){
  ends++;v:=l.proof(t,"settle",map[string]any{"outcome":i.Outcome});if ends==1{return studentBoardCharge{},errStudentSettlementPending};return board(v),nil
 }}
 // The fixture stage driver is processed on the Go test goroutine so failures
 // cannot strand the HTTP worker. It is not a student endpoint.
 type stage struct{op,id string;reply chan string}
 stages:=make(chan stage)
 ctx,cancel:=context.WithTimeout(context.Background(),75*time.Second);defer cancel()
 srv:=httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  if r.Method!="POST"{w.WriteHeader(405);return}
  if r.URL.Path=="/__fixture/stage"{
   if r.Header.Get("X-Fixture-Driver")!="test-only"{w.WriteHeader(403);return}
   var q struct{Op,ID string};if json.NewDecoder(r.Body).Decode(&q)!=nil{w.WriteHeader(400);return}
   st:=stage{q.Op,q.ID,make(chan string,1)}
   select{case stages<-st:case <-ctx.Done():w.WriteHeader(503);return}
   select{case x:=<-st.reply:_=json.NewEncoder(w).Encode(map[string]string{"state":x});case <-ctx.Done():w.WriteHeader(503)};return
  }
  var token string
  switch r.Header.Get("X-Fixture-Browser"){case "a":token=tokens[0];case "b":token=tokens[1];default:w.WriteHeader(403);return}
  if !strings.HasPrefix(r.URL.Path,"/candidate/v1/"){w.WriteHeader(404);return}
  q:=httptest.NewRequest("POST",admissionOrigin+r.URL.Path,r.Body);q.Header.Set("Origin",admissionOrigin);q.Header.Set("Content-Type","application/json");q.AddCookie(&http.Cookie{Name:"__Host-hoja-student",Value:token})
  h.ServeHTTP(w,q)
 }));defer srv.Close()
 cmd:=exec.CommandContext(ctx,"node",os.Getenv("HOJA_LIFECYCLE_INTEROP"),srv.URL)
 type result struct{out []byte;err error};done:=make(chan result,1)
 go func(){out,e:=cmd.CombinedOutput();done<-result{out,e}}()
 stored:=false
 for{
  select{
  case v:=<-done:
   if v.err!=nil{t.Fatal(v.err,string(v.out))};t.Log(string(v.out))
   if dispatches!=1||reads!=1||ends!=2{t.Fatal("transaction counts",dispatches,reads,ends)}
   l.balance(t,2,37,37,2,0)
   return
  case st:=<-stages:
   state:="error"
   switch st.op{
   case "freeze":if bridge.bind(room,st.id)==nil{state="frozen"}
   case "start":state,_=starter.advance(room,plan)
   case "finish":if !stored{putLedgerResult(t,m,room);stored=true};state,_=settler.advance(room)
   }
   st.reply<-state
  case <-ctx.Done():t.Fatal("interop timeout")
  }
 }
}

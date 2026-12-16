package main

import (
 "bytes"
 "crypto/hmac"
 "crypto/sha256"
 "encoding/hex"
 "encoding/json"
 "fmt"
 "os"
 "os/exec"
 "net/http"
 "net/http/httptest"
 "path/filepath"
 "strings"
 "testing"
 "time"
 "hoja-engine-probe/internal/poolcontrol"
 "github.com/gorilla/websocket"
)

// Actual embedded Go/JS host, signed control handler over TLS, student HTTP/WS.
// Match time is advanced by the test clock; this is not a device/load test.
func TestSchoolNativeLedgerBubble(t *testing.T){
 for _,tc:=range []struct{game string;n,ms int}{{"puzzle-bubble",4,10000}}{t.Run(tc.game+fmt.Sprint(tc.n),func(t *testing.T){
  t.Setenv("HOJA_SCOPED_ADMISSION_CANDIDATE","1")
  h,e:=newMatchHostForGame(tc.n,tc.ms,tc.game);if e!=nil{t.Fatal(e)};defer h.shutdown()
  dir:=t.TempDir();h.store,e=openGameResultStore(filepath.Join(dir,"results"),tc.game);if e!=nil{t.Fatal(e)}
  key:=bytes.Repeat([]byte{7},32);h.pool=&poolDiscovery{ident:poolIdentity{ID:"game-1",Boot:h.boot},key:key,seen:map[string]int64{}}
  receipts,e:=openControlReceipts(filepath.Join(dir,"receipts"));if e!=nil{t.Fatal(e)};nonces,e:=poolcontrol.NewNonceCache(100);if e!=nil{t.Fatal(e)}
  c:=&controlService{h:h,secret:key,receipts:receipts,nonces:nonces,reusable:true}
  tlsSrv:=httptest.NewTLSServer(c.handler());defer tlsSrv.Close();c.cfg.Bind=tlsSrv.Listener.Addr().String()
  res:=hostToken()
  call:=func(op,command string,payload any)poolcontrol.Response{
   raw:=signedControl(key,h.boot,command,hostToken(),op,res,payload)
   resp,e:=tlsSrv.Client().Post(tlsSrv.URL+poolcontrol.Path,"application/json",bytes.NewReader(raw));if e!=nil{t.Fatal(e)};defer resp.Body.Close()
   var out poolcontrol.Response;var sent poolcontrol.Request
   if resp.StatusCode!=200||json.NewDecoder(resp.Body).Decode(&out)!=nil||json.Unmarshal(raw,&sent)!=nil||out.RequestMAC!=sent.MAC||out.CommandID!=sent.CommandID||out.HostBoot!=h.boot||out.ServerID!="game-1"{t.Fatal("control response binding",op,resp.StatusCode)}
   b,_:=json.Marshal([]any{"hoja-pool-control-response-v1",out.Schema,out.ServerID,out.HostBoot,out.CommandID,out.Status,out.PayloadSHA256,out.RequestMAC});m:=hmac.New(sha256.New,key);m.Write(b);sum:=sha256.Sum256(out.Payload)
   if out.MAC!=hex.EncodeToString(m.Sum(nil))||out.PayloadSHA256!=hex.EncodeToString(sum[:]){t.Fatal("response signature")}
   return out
  }
  must:=func(op string,payload any)json.RawMessage{r:=call(op,hostToken(),payload);if r.Status!="ok"{t.Fatalf("%s: %s",op,r.Status)};return r.Payload}
  var caps struct{LinkedRoster bool;DurationMS int;Games []string};if json.Unmarshal(must("capabilities",map[string]any{}),&caps)!=nil||len(caps.Games)!=1||caps.Games[0]!=tc.game{t.Fatal("capability")}
  var initial struct{SessionID string};if json.Unmarshal(must("status",map[string]any{}),&initial)!=nil{t.Fatal("status")}
  fixture:=filepath.Join(dir,"school.json");script:=os.Getenv("HOJA_SCHOOL_PROJECTION");if script==""{t.Fatal("missing projection")}
  if out,e:=exec.Command("node",script,"prepare",fixture).CombinedOutput();e!=nil{t.Fatalf("projection: %v %s",e,out)}
  raw,e:=os.ReadFile(fixture);if e!=nil{t.Fatal(e)};var f struct{Roster struct{Mode string;Expected int;Classes []map[string]any};Seats []struct{Number int;Name,ClassID string};Mapping struct{Digest string}};if json.Unmarshal(raw,&f)!=nil||len(f.Seats)!=4||f.Roster.Expected!=4{t.Fatal("projection fixture")}
  nums:=[]int{};for _,s:=range f.Seats{nums=append(nums,s.Number)}
  setup:=map[string]any{"sessionId":initial.SessionID,"reservationId":res,"gameId":tc.game,"mode":"individual","classes":f.Roster.Classes,"durationMs":tc.ms,"expected":tc.n,"scoped":true}
  cmd:=hostToken();bound:=call("setup",cmd,setup)
  if bound.Status!="ok"{t.Fatal("linked setup",bound.Status)}
  again:=call("setup",cmd,setup);if again.Status!="ok"||!bytes.Equal(again.Payload,bound.Payload){t.Fatal("unstable setup receipt")}
  var session struct{SessionID,SetupDigest,ReservationID,HostBoot string};if json.Unmarshal(bound.Payload,&session)!=nil||session.SessionID==initial.SessionID{t.Fatal("bound session")}
  if call("invitations",hostToken(),map[string]any{}).Status=="ok"{t.Fatal("shared invitation exposed")}
  student:=httptest.NewServer(h.handler());defer student.Close()
  post:=func(op string,body any,want int)json.RawMessage{raw,_:=json.Marshal(body);r,e:=http.Post(student.URL+"/api/"+op,"application/json",bytes.NewReader(raw));if e!=nil{t.Fatal(e)};defer r.Body.Close();if r.StatusCode!=want{t.Fatalf("%s: %d want %d",op,r.StatusCode,want)};var out json.RawMessage;if json.NewDecoder(r.Body).Decode(&out)!=nil{t.Fatal("student JSON")};return out}
  post("join",map[string]any{"entryToken":hostToken(),"number":nums[0],"name":"위조"},400)
  type seat struct{ID,Name,PlayerToken,SessionID string;Number int};seats:=[]seat{};sockets:=[]*websocket.Conn{}
  defer func(){for _,w:=range sockets{w.Close()}}()
  connect:=func(p seat)*websocket.Conn{header:=http.Header{"Origin":[]string{student.URL}};w,_,e:=websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(student.URL,"http")+"/match",header);if e!=nil{t.Fatal(e)};sockets=append(sockets,w);w.SetReadDeadline(time.Now().Add(5*time.Second));if e=w.WriteJSON(map[string]any{"type":"hello","version":1,"sessionId":p.SessionID,"playerToken":p.PlayerToken});e!=nil{t.Fatal(e)};var m struct{Type string};if w.ReadJSON(&m)!=nil||m.Type!="welcome"{t.Fatal("WS welcome")};return w}
  for i,n:=range nums{
   req:=map[string]any{"sessionId":session.SessionID,"classId":"A","number":n,"requestId":hostToken()}
   var p seat;if json.Unmarshal(must("scopedSeat",req),&p)!=nil||p.Number!=n||p.Name!="가상학생"||p.SessionID!=session.SessionID||p.PlayerToken==""{t.Fatal("wrong scoped identity")}
   var replay seat;if json.Unmarshal(must("scopedSeat",req),&replay)!=nil||replay!=p{t.Fatal("non-idempotent seat")}
   wrong:=map[string]any{"sessionId":session.SessionID,"classId":"A","number":n,"requestId":hostToken()}
   if call("scopedSeat",hostToken(),wrong).Status=="ok"{t.Fatal("duplicate seat")}
   seats=append(seats,p);connect(p)
   if i==0&&call("prepare",hostToken(),map[string]any{"sessionId":session.SessionID,"delayMs":0}).Status=="ok"{t.Fatal("partial scoped start")}
  }
  sockets[0].Close();connect(seats[0]);var self struct{ID,Name string;Number int;Linked bool};if json.Unmarshal(post("self",map[string]any{"sessionId":session.SessionID,"playerToken":seats[0].PlayerToken},200),&self)!=nil||self.ID!=seats[0].ID||self.Name!="가상학생"||self.Number!=nums[0]||!self.Linked{t.Fatal("reconnect identity")}
  display,e:=h.call("poolDisplay","",nil);if e!=nil||!display.OK||bytes.Contains(display.Body,[]byte("가상"))||bytes.Contains(display.Body,[]byte("playerToken")){t.Fatal("display privacy")}
  if session.ReservationID!=res||session.HostBoot!=h.boot||len(session.SetupDigest)!=64||len(f.Mapping.Digest)!=64{t.Fatal("exact host binding")}
  binding:=map[string]any{"serverId":"game-1","boot":h.boot,"epoch":"e1","reservationId":res,"sessionId":session.SessionID,"setupDigest":session.SetupDigest,"mappingDigest":f.Mapping.Digest}
  proofPath:=filepath.Join(dir,"proof.json")
  ledgerStep:=func(op string,proof map[string]any){t.Helper();raw,e:=json.Marshal(proof);if e!=nil{t.Fatal(e)};if e=os.WriteFile(proofPath,raw,0600);e!=nil{t.Fatal(e)};out,e:=exec.Command("node",script,op,fixture,proofPath).CombinedOutput();if e!=nil{t.Fatalf("ledger %s: %v %s",op,e,out)};t.Log(string(out))}
  ledgerStep("charge",binding)
  var prepared struct{Round int;Phase string;StartAt *float64};if json.Unmarshal(must("prepare",map[string]any{"sessionId":session.SessionID,"delayMs":0}),&prepared)!=nil||prepared.Round!=1||prepared.Phase!="playing"||prepared.StartAt!=nil{t.Fatal("signed prepare proof",prepared)}
  var live struct{SessionID,Phase string;Round int};if json.Unmarshal(must("status",map[string]any{}),&live)!=nil||live.SessionID!=session.SessionID||live.Phase!="playing"||live.Round!=1{t.Fatal("exact signed live status",live)}
  binding["matchId"]="match-native";binding["state"]="started";ledgerStep("started",binding)
  // Advance the actual engine deterministically, not a manufactured result.
  for i:=1;i<=tc.ms/1000+3;i++{h.mu.Lock();h.start=time.Now().Add(-time.Duration(i)*time.Second);v,e:=h.callLocked("tick","",nil);h.mu.Unlock();if e!=nil||!v.OK{t.Fatal("tick",e)}}
  rid:=session.SessionID+"-1";var delivery struct{RecordJSON,ResultID,SessionID,Digest string};if json.Unmarshal(must("results",map[string]any{"resultId":rid}),&delivery)!=nil||delivery.ResultID!=rid||delivery.SessionID!=session.SessionID||len(delivery.Digest)!=64{t.Fatal("durable result")}
  var record resultRecord;if json.Unmarshal([]byte(delivery.RecordJSON),&record)!=nil||record.GameID!=tc.game||record.Digest!=delivery.Digest{t.Fatal("record")}
  var outcome struct{Rows []struct{Number int;ClassID string;Score,Rank *int};Metrics map[string]int};if json.Unmarshal(record.Result,&outcome)!=nil||len(outcome.Rows)!=tc.n||bytes.Contains(record.Result,[]byte("가상")){t.Fatal("result rows")}
  seen:=map[int]bool{};for _,p:=range outcome.Rows{if p.ClassID!="A"||seen[p.Number]{t.Fatal("bad result seat")};seen[p.Number]=true;}
  for _,n:=range nums{if !seen[n]{t.Fatal("seat lost")}}
  var rawOutcome struct{Rows []json.RawMessage};if json.Unmarshal(record.Result,&rawOutcome)!=nil{t.Fatal("outcome")};projectRows:=[]map[string]any{};for _,row:=range rawOutcome.Rows{var v struct{Number int;ClassID string};if json.Unmarshal(row,&v)!=nil{t.Fatal("row")};projectRows=append(projectRows,map[string]any{"number":v.Number,"classId":v.ClassID})};binding["resultId"]=rid;binding["resultDigest"]=delivery.Digest;binding["outcome"]="normal";binding["rows"]=projectRows;ledgerStep("result",binding)
  if call("resultAck",hostToken(),map[string]any{"resultId":rid,"digest":strings.Repeat("0",64)}).Status!="rejected"{t.Fatal("wrong ACK")}
  must("resultAck",map[string]any{"resultId":rid,"digest":delivery.Digest})
  reopened,e:=openGameResultStore(filepath.Join(dir,"results"),tc.game);if e!=nil{t.Fatal(e)};stored,e:=reopened.list();if e!=nil||len(stored)!=1||!stored[0].Acked||stored[0].Digest!=delivery.Digest{t.Fatal("ACK persistence")}
  t.Log("SCHOOL_NATIVE_LEDGER_END_TO_END_PASS",tc.game,tc.n)
 }) }
}

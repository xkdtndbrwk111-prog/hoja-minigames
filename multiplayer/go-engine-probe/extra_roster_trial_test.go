package main

import (
 "bytes"
 "crypto/hmac"
 "crypto/sha256"
 "encoding/hex"
 "encoding/json"
 "fmt"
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
func TestExtraLinkedRosterCandidate(t *testing.T){
 for _,tc:=range []struct{game string;n,ms int}{{"infinite-stairs",2,40000},{"fish-bread",2,120000},{"fish-bread",4,120000},{"dance",2,63000}}{t.Run(tc.game+fmt.Sprint(tc.n),func(t *testing.T){
  t.Setenv("HOJA_IDLE_ENGINE_TRIAL","1")
  t.Setenv("HOJA_FINISHED_HOST_TRIAL","1")
  h,e:=newMatchHostForGame(tc.n,tc.ms,tc.game);if e!=nil{t.Fatal(e)};defer h.shutdown()
  if !h.periodic("tick"){t.Fatal("initial tick must establish proof")};if h.periodic("tick")==extraRosterTrial{t.Fatal("default/idle gate mismatch")}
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
  var caps struct{LinkedRoster bool;DurationMS int;Games []string};if json.Unmarshal(must("capabilities",map[string]any{}),&caps)!=nil||caps.LinkedRoster!=extraRosterTrial||caps.DurationMS!=tc.ms||len(caps.Games)!=1||caps.Games[0]!=tc.game{t.Fatal("capability")}
  var initial struct{SessionID string};if json.Unmarshal(must("status",map[string]any{}),&initial)!=nil{t.Fatal("status")}
  nums:=[]int{3,25,29,31}[:tc.n];rows:=[]map[string]any{};for _,n:=range nums{rows=append(rows,map[string]any{"number":n,"name":"가상학생"})}
  setup:=map[string]any{"sessionId":initial.SessionID,"reservationId":res,"gameId":tc.game,"mode":"individual","classes":[]any{map[string]any{"label":"가상학급","capacity":tc.n,"roster":rows}},"durationMs":tc.ms,"expected":nil}
  cmd:=hostToken();bound:=call("setup",cmd,setup)
  if !extraRosterTrial{if bound.Status!="rejected"{t.Fatal("default build linked setup enabled")};return}
  if bound.Status!="ok"{t.Fatal("linked setup",bound.Status)}
  if !h.periodic("tick")||!h.periodic("broadcast"){t.Fatal("reserved host must tick") }
  again:=call("setup",cmd,setup);if again.Status!="ok"||!bytes.Equal(again.Payload,bound.Payload){t.Fatal("unstable setup receipt")}
  var session struct{SessionID string};if json.Unmarshal(bound.Payload,&session)!=nil||session.SessionID==initial.SessionID{t.Fatal("bound session")}
  var inv struct{Classes []struct{EntryToken string}};if json.Unmarshal(must("invitations",map[string]any{}),&inv)!=nil||len(inv.Classes)!=1{t.Fatal("invitation")}
  entry:=inv.Classes[0].EntryToken
  student:=httptest.NewServer(h.handler());defer student.Close()
  post:=func(op string,body any,want int)json.RawMessage{raw,_:=json.Marshal(body);r,e:=http.Post(student.URL+"/api/"+op,"application/json",bytes.NewReader(raw));if e!=nil{t.Fatal(e)};defer r.Body.Close();if r.StatusCode!=want{t.Fatalf("%s: %d want %d",op,r.StatusCode,want)};var out json.RawMessage;if json.NewDecoder(r.Body).Decode(&out)!=nil{t.Fatal("student JSON")};return out}
  var available struct{Linked bool;Numbers []struct{Number int;Name string}}
  if json.Unmarshal(post("invitation",map[string]any{"entryToken":entry},200),&available)!=nil||!available.Linked||len(available.Numbers)!=tc.n{t.Fatal("linked invitation")}
  post("join",map[string]any{"entryToken":entry,"number":1,"name":"위조"},400)
  type seat struct{ID,Name,PlayerToken,SessionID string;Number int};seats:=[]seat{};sockets:=[]*websocket.Conn{}
  defer func(){for _,w:=range sockets{w.Close()}}()
  connect:=func(p seat)*websocket.Conn{header:=http.Header{"Origin":[]string{student.URL}};w,_,e:=websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(student.URL,"http")+"/match",header);if e!=nil{t.Fatal(e)};sockets=append(sockets,w);w.SetReadDeadline(time.Now().Add(5*time.Second));if e=w.WriteJSON(map[string]any{"type":"hello","version":1,"sessionId":p.SessionID,"playerToken":p.PlayerToken});e!=nil{t.Fatal(e)};var m struct{Type string};if w.ReadJSON(&m)!=nil||m.Type!="welcome"{t.Fatal("WS welcome")};return w}
  for i,n:=range nums{if available.Numbers[i].Number!=n||available.Numbers[i].Name!="가상학생"{t.Fatal("wrong seat list")};var p seat;if json.Unmarshal(post("join",map[string]any{"entryToken":entry,"number":n,"name":"위조"},200),&p)!=nil||p.Number!=n||p.Name!="가상학생"||p.SessionID!=session.SessionID{t.Fatal("wrong identity")};seats=append(seats,p);connect(p)}
  post("join",map[string]any{"entryToken":entry,"number":nums[0],"name":"중복"},400)
  sockets[0].Close();connect(seats[0]);var self struct{ID,Name string;Number int;Linked bool};if json.Unmarshal(post("self",map[string]any{"sessionId":session.SessionID,"playerToken":seats[0].PlayerToken},200),&self)!=nil||self.ID!=seats[0].ID||self.Name!="가상학생"||self.Number!=nums[0]||!self.Linked{t.Fatal("reconnect identity")}
  display,e:=h.call("poolDisplay","",nil);if e!=nil||!display.OK||bytes.Contains(display.Body,[]byte("가상"))||bytes.Contains(display.Body,[]byte("playerToken")){t.Fatal("display privacy")}
  must("prepare",map[string]any{"sessionId":session.SessionID,"delayMs":0})
  // Advance the actual engine deterministically, not a manufactured result.
  for i:=1;i<=tc.ms/1000+3;i++{h.mu.Lock();h.start=time.Now().Add(-time.Duration(i)*time.Second);v,e:=h.callLocked("tick","",nil);h.mu.Unlock();if e!=nil||!v.OK{t.Fatal("tick",e)}}
  // The final state proof must not suppress the first final broadcast.
  if !h.finishedSafe||h.periodic("tick"){t.Fatal("durable terminal tick not suppressed")}
  if !h.periodic("broadcast"){t.Fatal("first final broadcast suppressed")}
  if h.periodic("broadcast"){t.Fatal("terminal heartbeat not throttled")}
  h.mu.Lock();h.lastFinalPush=time.Now().Add(-time.Second);h.mu.Unlock()
  if !h.periodic("broadcast"){t.Fatal("terminal heartbeat missing")}
  // Reconnecting before rearm receives a fresh final welcome and stays authorized.
  finalPeer:=connect(seats[0]);if finalPeer==nil{t.Fatal("finished reconnect")}
  if h.periodic("tick"){t.Fatal("finished reconnect woke simulation")}
  // Disabling the new opt-in preserves the original behavior for connected peers.
  h.mu.Lock();h.finishedTrial=false;h.mu.Unlock()
  if !h.periodic("tick"){t.Fatal("disabled terminal gate changed original behavior")}
  h.mu.Lock();h.finishedTrial=true;h.mu.Unlock()
  rid:=session.SessionID+"-1";var delivery struct{RecordJSON,ResultID,SessionID,Digest string};if json.Unmarshal(must("results",map[string]any{"resultId":rid}),&delivery)!=nil||delivery.ResultID!=rid||delivery.SessionID!=session.SessionID||len(delivery.Digest)!=64{t.Fatal("durable result")}
  var record resultRecord;if json.Unmarshal([]byte(delivery.RecordJSON),&record)!=nil||record.GameID!=tc.game||record.Digest!=delivery.Digest{t.Fatal("record")}
  var outcome struct{Rows []struct{Number int;ClassID string;Score,Rank *int};Metrics map[string]int};if json.Unmarshal(record.Result,&outcome)!=nil||len(outcome.Rows)!=tc.n||bytes.Contains(record.Result,[]byte("가상")){t.Fatal("result rows")}
  seen:=map[int]bool{};for _,p:=range outcome.Rows{if p.ClassID!="A"||seen[p.Number]{t.Fatal("bad result seat")};seen[p.Number]=true;if tc.game!="infinite-stairs"&&(p.Score!=nil||p.Rank!=nil){t.Fatal("duplicated cooperative score")}}
  for _,n:=range nums{if !seen[n]{t.Fatal("sparse seat lost")}}
  if call("resultAck",hostToken(),map[string]any{"resultId":rid,"digest":strings.Repeat("0",64)}).Status!="rejected"{t.Fatal("wrong ACK")}
  // A different reservation may not rearm a finished host until the old outcome is ACKed.
  oldRes,nextRes:=res,hostToken();res=nextRes
  if call("status",hostToken(),map[string]any{}).Status!="rejected"{t.Fatal("rearm before ACK")}
  res=oldRes
  must("resultAck",map[string]any{"resultId":rid,"digest":delivery.Digest})
  reopened,e:=openGameResultStore(filepath.Join(dir,"results"),tc.game);if e!=nil{t.Fatal(e)};stored,e:=reopened.list();if e!=nil||len(stored)!=1||!stored[0].Acked||stored[0].Digest!=delivery.Digest{t.Fatal("ACK persistence")}
  // The same process must still reject reuse unless explicitly opted in.
  res=nextRes;c.reusable=false
  if call("status",hostToken(),map[string]any{}).Status!="rejected"{t.Fatal("nonreusable host rearmed")}
  c.reusable=true
  var fresh struct{SessionID,Phase string;Reservation json.RawMessage;Joined,Connected int}
  if json.Unmarshal(must("status",map[string]any{}),&fresh)!=nil||fresh.SessionID==session.SessionID||fresh.Phase!="waiting"||string(fresh.Reservation)!="null"||fresh.Joined!=0||fresh.Connected!=0{t.Fatal("dirty new room")}
  post("invitation",map[string]any{"entryToken":entry},400)
  post("self",map[string]any{"sessionId":session.SessionID,"playerToken":seats[0].PlayerToken},400)
  // Rearm is a new unreserved room; no periodic work is needed once old peers are gone.
  // Go transport peers can still be closing, so wait for the native map to drain.
  idleDeadline:=time.Now().Add(3*time.Second);for {h.mu.Lock();n:=len(h.peers);h.mu.Unlock();if n==0{break};if time.Now().After(idleDeadline){t.Fatal("retired peers did not drain")};time.Sleep(10*time.Millisecond)}
  if h.periodic("tick"){t.Fatal("fresh rearm should idle")}
  // A retired reservation cannot reactivate the reset host.
  res=oldRes
  if call("status",hostToken(),map[string]any{}).Status!="rejected"{t.Fatal("retired reservation accepted")}
  oldResult:=must("results",map[string]any{"resultId":rid})
  var recovered struct{RecordJSON,Digest string};if json.Unmarshal(oldResult,&recovered)!=nil||recovered.RecordJSON!=delivery.RecordJSON||recovered.Digest!=delivery.Digest{t.Fatal("old result changed")}
  res=nextRes
  nextNums:=[]int{7,12,45,89}[:tc.n];nextRows:=[]map[string]any{};for _,n:=range nextNums{nextRows=append(nextRows,map[string]any{"number":n,"name":"새가상학생"})}
  nextSetup:=map[string]any{"sessionId":fresh.SessionID,"reservationId":res,"gameId":tc.game,"mode":"individual","classes":[]any{map[string]any{"label":"새가상학급","capacity":tc.n,"roster":nextRows}},"durationMs":tc.ms,"expected":nil}
  var nextSession struct{SessionID string};if json.Unmarshal(must("setup",nextSetup),&nextSession)!=nil||nextSession.SessionID==session.SessionID||nextSession.SessionID==fresh.SessionID{t.Fatal("second session")}
  var nextInv struct{Classes []struct{EntryToken string}};if json.Unmarshal(must("invitations",map[string]any{}),&nextInv)!=nil||len(nextInv.Classes)!=1||nextInv.Classes[0].EntryToken==entry{t.Fatal("second invitation")}
  nextEntry:=nextInv.Classes[0].EntryToken
  post("join",map[string]any{"entryToken":nextEntry,"number":nums[0],"name":"위조"},400)
  for _,n:=range nextNums{var p seat;if json.Unmarshal(post("join",map[string]any{"entryToken":nextEntry,"number":n,"name":"위조"},200),&p)!=nil||p.Number!=n||p.Name!="새가상학생"{t.Fatal("second roster")};connect(p)}
  must("prepare",map[string]any{"sessionId":nextSession.SessionID,"delayMs":0})
  if h.finishedSafe||!h.periodic("tick")||!h.periodic("broadcast"){t.Fatal("rearm failed to restore active cadence")}
  for i:=tc.ms/1000+4;i<=2*(tc.ms/1000)+8;i++{h.mu.Lock();h.start=time.Now().Add(-time.Duration(i)*time.Second);v,e:=h.callLocked("tick","",nil);h.mu.Unlock();if e!=nil||!v.OK{t.Fatal("second tick",e)}}
  secondID:=nextSession.SessionID+"-1";var second struct{RecordJSON,Digest string};if json.Unmarshal(must("results",map[string]any{"resultId":secondID}),&second)!=nil||len(second.Digest)!=64{t.Fatal("second result")}
  must("resultAck",map[string]any{"resultId":secondID,"digest":second.Digest})
  all,e:=reopened.list();if e!=nil||len(all)!=2{t.Fatal("two results")}
  for _,v:=range all{if !v.Acked{t.Fatal("missing durable ACK")};if v.SessionID==session.SessionID{if v.Digest!=delivery.Digest{t.Fatal("old result modified")}}else if v.SessionID==nextSession.SessionID{var o struct{Rows []struct{Number int}};if json.Unmarshal(v.Result,&o)!=nil||len(o.Rows)!=tc.n{t.Fatal("second outcome rows")};got:=map[int]bool{};for _,p:=range o.Rows{got[p.Number]=true};for _,n:=range nextNums{if !got[n]{t.Fatal("second result uses old roster")}}}else{t.Fatal("unexpected session")}}
 })}
}

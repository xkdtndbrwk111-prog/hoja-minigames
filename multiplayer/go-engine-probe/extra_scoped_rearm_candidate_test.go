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
func TestExtraScopedRearmCandidate(t *testing.T){
 for _,tc:=range []struct{game string;n,ms int}{{"infinite-stairs",2,40000},{"fish-bread",2,120000},{"fish-bread",4,120000},{"dance",2,63000}}{t.Run(tc.game+fmt.Sprint(tc.n),func(t *testing.T){
  t.Setenv("HOJA_SCOPED_ADMISSION_CANDIDATE","1");t.Setenv("HOJA_EXTRA_SCOPED_CANDIDATE","0")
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
  var caps struct{LinkedRoster bool;DurationMS int;Games []string};if json.Unmarshal(must("capabilities",map[string]any{}),&caps)!=nil||caps.DurationMS!=tc.ms||len(caps.Games)!=1||caps.Games[0]!=tc.game{t.Fatal("capability")}
  var initial struct{SessionID string};if json.Unmarshal(must("status",map[string]any{}),&initial)!=nil{t.Fatal("status")}
  nums:=[]int{3,25,29,31}[:tc.n];rows:=[]map[string]any{};for _,n:=range nums{rows=append(rows,map[string]any{"number":n,"name":"가상학생"})}
  setup:=map[string]any{"sessionId":initial.SessionID,"reservationId":res,"gameId":tc.game,"mode":"individual","classes":[]any{map[string]any{"label":"가상학급","capacity":tc.n,"roster":rows}},"durationMs":tc.ms,"expected":tc.n,"scoped":true}
  if call("setup",hostToken(),setup).Status!="rejected"{t.Fatal("extra scoped enabled by default")}
  t.Setenv("HOJA_EXTRA_SCOPED_CANDIDATE","1");cmd:=hostToken();bound:=call("setup",cmd,setup)
  if bound.Status!="ok"{t.Fatal("linked setup",bound.Status)}
  again:=call("setup",cmd,setup);if again.Status!="ok"||!bytes.Equal(again.Payload,bound.Payload){t.Fatal("unstable setup receipt")}
  var session struct{SessionID string};if json.Unmarshal(bound.Payload,&session)!=nil||session.SessionID==initial.SessionID{t.Fatal("bound session")}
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
  must("prepare",map[string]any{"sessionId":session.SessionID,"delayMs":0})
  // Advance the actual engine deterministically, not a manufactured result.
  for i:=1;i<=tc.ms/1000+3;i++{h.mu.Lock();h.start=time.Now().Add(-time.Duration(i)*time.Second);v,e:=h.callLocked("tick","",nil);h.mu.Unlock();if e!=nil||!v.OK{t.Fatal("tick",e)}}
  rid:=session.SessionID+"-1";var delivery struct{RecordJSON,ResultID,SessionID,Digest string};if json.Unmarshal(must("results",map[string]any{"resultId":rid}),&delivery)!=nil||delivery.ResultID!=rid||delivery.SessionID!=session.SessionID||len(delivery.Digest)!=64{t.Fatal("durable result")}
  var record resultRecord;if json.Unmarshal([]byte(delivery.RecordJSON),&record)!=nil||record.GameID!=tc.game||record.Digest!=delivery.Digest{t.Fatal("record")}
  var outcome struct{Rows []struct{Number int;ClassID string;Score,Rank *int};Metrics map[string]int};if json.Unmarshal(record.Result,&outcome)!=nil||len(outcome.Rows)!=tc.n||bytes.Contains(record.Result,[]byte("가상")){t.Fatal("result rows")}
  seen:=map[int]bool{};for _,p:=range outcome.Rows{if p.ClassID!="A"||seen[p.Number]{t.Fatal("bad result seat")};seen[p.Number]=true;if tc.game!="infinite-stairs"&&(p.Score!=nil||p.Rank!=nil){t.Fatal("duplicated cooperative score")}}
  for _,n:=range nums{if !seen[n]{t.Fatal("sparse seat lost")}}
  if call("resultAck",hostToken(),map[string]any{"resultId":rid,"digest":strings.Repeat("0",64)}).Status!="rejected"{t.Fatal("wrong ACK")}
  oldRes,newRes:=res,hostToken();res=newRes
  t.Setenv("HOJA_EXTRA_SCOPED_REARM_CANDIDATE","1")
  if call("status",hostToken(),map[string]any{}).Status!="rejected"{t.Fatal("rearmed before exact ACK")}
  res=oldRes
  must("resultAck",map[string]any{"resultId":rid,"digest":delivery.Digest})
  reopened,e:=openGameResultStore(filepath.Join(dir,"results"),tc.game);if e!=nil{t.Fatal(e)};stored,e:=reopened.list();if e!=nil||len(stored)!=1||!stored[0].Acked||stored[0].Digest!=delivery.Digest{t.Fatal("ACK persistence")}
  res=newRes;t.Setenv("HOJA_EXTRA_SCOPED_REARM_CANDIDATE","0")
  if call("status",hostToken(),map[string]any{}).Status!="rejected"{t.Fatal("default rearm unexpectedly enabled")}
  t.Setenv("HOJA_EXTRA_SCOPED_REARM_CANDIDATE","1");c.reusable=false
  if call("status",hostToken(),map[string]any{}).Status!="rejected"{t.Fatal("nonreusable host rearmed")}
  c.reusable=true
  var fresh struct{SessionID,Phase string;Reservation json.RawMessage;Joined,Connected int}
  if json.Unmarshal(must("status",map[string]any{}),&fresh)!=nil||fresh.SessionID==session.SessionID||fresh.Phase!="waiting"||string(fresh.Reservation)!="null"||fresh.Joined!=0||fresh.Connected!=0{t.Fatal("dirty fresh room")}
  post("self",map[string]any{"sessionId":session.SessionID,"playerToken":seats[0].PlayerToken},400)
  res=oldRes
  if call("status",hostToken(),map[string]any{}).Status!="rejected"{t.Fatal("retired reservation accepted")}
  original:=must("results",map[string]any{"resultId":rid})
  if !bytes.Equal(original,must("results",map[string]any{"resultId":rid})){t.Fatal("old result changed")}
  res=newRes;setup["sessionId"]=fresh.SessionID;setup["reservationId"]=newRes
  var next struct{SessionID string};if json.Unmarshal(must("setup",setup),&next)!=nil||next.SessionID==session.SessionID||next.SessionID==fresh.SessionID{t.Fatal("second bound session")}
  if call("scopedSeat",hostToken(),map[string]any{"sessionId":session.SessionID,"classId":"A","number":nums[0],"requestId":hostToken()}).Status=="ok"{t.Fatal("stale seat request accepted")}
  // Keep the original signed admission distinct from the successor.
  for i,n:=range nums{
   var p seat;req:=map[string]any{"sessionId":next.SessionID,"classId":"A","number":n,"requestId":hostToken()}
   if json.Unmarshal(must("scopedSeat",req),&p)!=nil||p.SessionID!=next.SessionID||p.PlayerToken==seats[i].PlayerToken||p.Number!=n{t.Fatal("second seat binding")}
   connect(p)
  }
  must("prepare",map[string]any{"sessionId":next.SessionID,"delayMs":0})
  // Advance relative to the current monotonic host clock, not to zero.
  h.mu.Lock();baseline:=h.start;h.mu.Unlock()
  for i:=1;i<=tc.ms/1000+3;i++{h.mu.Lock();h.start=baseline.Add(-time.Duration(i)*time.Second);v,e:=h.callLocked("tick","",nil);h.mu.Unlock();if e!=nil||!v.OK{t.Fatal("second tick",e)}}
  var second struct{ResultID,SessionID,Digest string}
  if json.Unmarshal(must("results",map[string]any{"resultId":next.SessionID+"-1"}),&second)!=nil||second.SessionID!=next.SessionID||second.ResultID==rid||len(second.Digest)!=64{t.Fatal("second result")}
  must("resultAck",map[string]any{"resultId":second.ResultID,"digest":second.Digest})
  reopened,e=openGameResultStore(filepath.Join(dir,"results"),tc.game);if e!=nil{t.Fatal(e)}
  stored,e=reopened.list();if e!=nil||len(stored)!=2{t.Fatal("two results",e)};for _,v:=range stored{if !v.Acked{t.Fatal("unacked result")}}
  res=oldRes;if !bytes.Equal(original,must("results",map[string]any{"resultId":rid})){t.Fatal("original result mutated")}
  t.Log("EXTRA_SCOPED_REARM_PASS",tc.game,tc.n)
 }) }
}

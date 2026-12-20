package main

import(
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

 "github.com/gorilla/websocket"
 "hoja-engine-probe/internal/poolcontrol"
)

func TestHockeyClassSignedControlCandidate(t *testing.T){
 boot,res,other:=hostToken(),hostToken(),hostToken()
 root:=t.TempDir();x,e:=newHockeyClassControl(boot,22,root);if e!=nil{t.Fatal(e)};defer x.close()
 receipts,e:=openControlReceipts(filepath.Join(t.TempDir(),"receipts"));if e!=nil{t.Fatal(e)}
 key:=[]byte(strings.Repeat("h",32));nonces,_:=poolcontrol.NewNonceCache(100)
 // Existing control TLS + signature handler, with a separate class backend.
 c:=&controlService{h:&matchHost{boot:boot,pool:&poolDiscovery{ident:poolIdentity{ID:"game-1"}}},class:x,secret:key,receipts:receipts,nonces:nonces}
 srv:=httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){c.handler().ServeHTTP(w,r)}));srv.StartTLS();defer srv.Close();c.cfg.Bind=srv.Listener.Addr().String()
 client:=srv.Client()
 call:=func(action,reservation,cmd string,body any,want string)json.RawMessage{
  raw:=signedControl(key,boot,cmd,hostToken(),action,reservation,body)
  resp,e:=client.Post(srv.URL+poolcontrol.Path,"application/json",bytes.NewReader(raw));if e!=nil{t.Fatal(e)};defer resp.Body.Close()
  var v poolcontrol.Response;var sent poolcontrol.Request
  if resp.StatusCode!=200||json.NewDecoder(resp.Body).Decode(&v)!=nil||json.Unmarshal(raw,&sent)!=nil||v.Status!=want||v.RequestMAC!=sent.MAC||v.CommandID!=cmd||v.HostBoot!=boot{t.Fatalf("%s HTTP %d status %s want %s",action,resp.StatusCode,v.Status,want)}
  canon,_:=json.Marshal([]any{"hoja-pool-control-response-v1",v.Schema,v.ServerID,v.HostBoot,v.CommandID,v.Status,v.PayloadSHA256,v.RequestMAC});mac:=hmac.New(sha256.New,key);mac.Write(canon);sum:=sha256.Sum256(v.Payload)
  if v.MAC!=hex.EncodeToString(mac.Sum(nil))||v.PayloadSHA256!=hex.EncodeToString(sum[:]){t.Fatal("bad response authentication")}
  return v.Payload
 }
 call("capabilities",res,hostToken(),map[string]any{},"ok")
 raw:=call("status",res,hostToken(),map[string]any{},"ok");var status struct{SessionID string;Joined,Connected int;Phase string;AdmissionOpen bool}
 if json.Unmarshal(raw,&status)!=nil||status.SessionID!=x.prior||!status.AdmissionOpen{t.Fatal("bad pre-setup status")}
 call("prepare",res,hostToken(),map[string]any{"sessionId":x.prior,"delayMs":600},"rejected")
 // Existing signed protocol has no bot contract: neither odd roster nor a bot padded as human may silently become a reservation.
 oddRoster:=make([]map[string]any,21);for i:=range oddRoster{oddRoster[i]=map[string]any{"number":i+1,"name":fmt.Sprintf("T%d",i+1)}}
 odd:=map[string]any{"sessionId":x.prior,"reservationId":res,"gameId":"air-hockey","mode":"individual","classes":[]any{map[string]any{"label":"5학년 4반","capacity":21,"roster":oddRoster}},"durationMs":90000,"expected":21}
 call("setup",res,hostToken(),odd,"rejected")
 odd["botLevel"]=2;call("setup",res,hostToken(),odd,"rejected");delete(odd,"botLevel")
 fake:=append(oddRoster,map[string]any{"number":22,"name":"BOT","bot":true});odd["classes"]=[]any{map[string]any{"label":"5학년 4반","capacity":22,"roster":fake}};odd["expected"]=22
 call("setup",res,hostToken(),odd,"rejected")
 if x.active!=nil||x.reservation!=nil{t.Fatal("unsupported bot setup reserved a class")}
 setup:=map[string]any{"sessionId":x.prior,"reservationId":res,"gameId":"air-hockey","mode":"individual","classes":[]any{map[string]any{"label":"5학년 4반","capacity":2}},"durationMs":90000,"expected":nil}
 cmd:=hostToken();first:=call("setup",res,cmd,setup,"ok");again:=call("setup",res,cmd,setup,"ok");if !bytes.Equal(first,again){t.Fatal("setup receipt changed")}
 var binding struct{SessionID,PriorSessionID,ReservationID,SetupDigest,HostBoot string};if json.Unmarshal(first,&binding)!=nil||binding.SessionID==x.prior||binding.HostBoot!=boot||binding.ReservationID!=res||binding.PriorSessionID!=x.prior{t.Fatal("bad class binding")}
 call("invitations",other,hostToken(),map[string]any{},"rejected")
 raw=call("invitations",res,hostToken(),map[string]any{},"ok");var inv struct{SessionID string;Classes []struct{EntryToken,ClassLabel string}}
 if json.Unmarshal(raw,&inv)!=nil||inv.SessionID!=binding.SessionID||len(inv.Classes)!=1||inv.Classes[0].ClassLabel!="5학년 4반"{t.Fatal("invitation mismatch")}
 students:=httptest.NewServer(x.studentHandler());defer students.Close()
 resp,e:=http.Post(students.URL+"/api/admin/prepare","application/json",strings.NewReader(`{"delayMs":600}`));if e!=nil{t.Fatal(e)};resp.Body.Close();if resp.StatusCode!=404{t.Fatal("student route exposed admin")}
 call("prepare",res,hostToken(),map[string]any{"sessionId":binding.SessionID,"delayMs":600},"rejected")
 type seat struct{SessionID,PlayerToken,ID string};peers:=make([]*websocket.Conn,2)
 defer func(){for _,p:=range peers{if p!=nil{p.Close()}}}()
 for i:=range peers{
  body,_:=json.Marshal(map[string]any{"entryToken":inv.Classes[0].EntryToken,"number":i+1,"name":fmt.Sprintf("T%d",i+1)})
  resp,e:=http.Post(students.URL+"/api/join","application/json",bytes.NewReader(body));if e!=nil{t.Fatal(e)};var s seat
  e=json.NewDecoder(resp.Body).Decode(&s);resp.Body.Close();if e!=nil||resp.StatusCode!=200||!safeSessionID.MatchString(s.PlayerToken){t.Fatal("join failed")}
  p,_,e:=websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(students.URL,"http")+"/match",http.Header{"Origin":[]string{students.URL}});if e!=nil{t.Fatal(e)};peers[i]=p
  p.SetReadDeadline(time.Now().Add(5*time.Second));if e=p.WriteJSON(map[string]any{"type":"hello","version":1,"sessionId":s.SessionID,"playerToken":s.PlayerToken});e!=nil{t.Fatal(e)}
  var welcome struct{Type string;View struct{SelfID string}};if e=p.ReadJSON(&welcome);e!=nil||welcome.Type!="welcome"||welcome.View.SelfID!=s.ID{t.Fatal("welcome",e,welcome)}
 }
 raw=call("status",res,hostToken(),map[string]any{},"ok");if json.Unmarshal(raw,&status)!=nil||status.Joined!=2||status.Connected!=2||status.SessionID!=binding.SessionID{t.Fatal("class counts")}
 start:=hostToken();body:=map[string]any{"sessionId":binding.SessionID,"delayMs":600}
 first=call("prepare",res,start,body,"ok");again=call("prepare",res,start,body,"ok");if !bytes.Equal(first,again){t.Fatal("prepare receipt changed")}
 // The existing real class20 E2E covers played results. Here exercise original
 // result transport / boot recovery using an explicitly synthetic durable outcome.
 x.mu.Lock();active:=x.active;x.mu.Unlock()
 active.mu.Lock();ledger:=active.ledger;active.mu.Unlock();if ledger==nil{t.Fatal("ledger missing")}
 x.reusable=true
 call("status",other,hostToken(),map[string]any{},"rejected")
 d:=ledger.manifest.Duels[0];rows:=[]any{}
 for i:=0;i<2;i++{rows=append(rows,map[string]any{"id":d.PlayerIDs[i],"classId":"A","number":d.Numbers[i],"side":i,"character":"HOJA","score":0,"outcome":"undecided","smash":0,"special":0})}
 result:=object(map[string]any{"schema":2,"gameId":"air-hockey","round":1,"mode":"duel","reason":"teacher-stop","decision":"pending","stage":"basic","profile":map[string]int{"w":1440,"h":760},"winnerId":nil,"durationTicks":20,"bestRally":0,"pauses":0,"rewards":map[string]bool{"hallOfFame":false,"coins":false},"rows":rows})
 if e=x.store.save(completedRound{d.SessionID,result});e!=nil{t.Fatal(e)}
 raw=call("results",res,hostToken(),map[string]any{"resultId":binding.SessionID+"-1"},"ok");var got struct{RecordJSON,Digest,SessionID,ResultID string}
 if json.Unmarshal(raw,&got)!=nil||got.SessionID!=binding.SessionID||got.ResultID!=binding.SessionID+"-1"||got.RecordJSON==""{t.Fatal("aggregate transport")}
 call("results",other,hostToken(),map[string]any{"resultId":got.ResultID},"rejected")
 // Synthetic durable outcome: ACK, then new reservation, same process.
 call("status",other,hostToken(),map[string]any{},"rejected")
 call("resultAck",res,hostToken(),map[string]any{"resultId":got.ResultID,"digest":got.Digest},"ok")
 fresh:=call("status",other,hostToken(),map[string]any{},"ok")
 if json.Unmarshal(fresh,&status)!=nil||status.SessionID==binding.SessionID||status.Joined!=0||!status.AdmissionOpen{t.Fatal("fresh lobby")}
 call("status",res,hostToken(),map[string]any{},"rejected")
 setup["sessionId"]=status.SessionID;setup["reservationId"]=other
 newRaw:=call("setup",other,hostToken(),setup,"ok")
 var newBinding struct{SessionID string};if json.Unmarshal(newRaw,&newBinding)!=nil||newBinding.SessionID==binding.SessionID{t.Fatal("session reused")}
 resp,e=http.Post(students.URL+"/api/join","application/json",strings.NewReader(fmt.Sprintf("{\"entryToken\":%q,\"number\":1,\"name\":\"Test\"}",inv.Classes[0].EntryToken)));if e!=nil{t.Fatal(e)};resp.Body.Close();if resp.StatusCode==200{t.Fatal("old QR accepted")}
 if recovered:=call("results",res,hostToken(),map[string]any{"resultId":got.ResultID},"ok");!bytes.Equal(recovered,raw){t.Fatal("original result changed")}
 x.close()
 // New process identity, reopened receipt/store, signed request still required
 // by the HTTP boundary (tested above). Direct execute isolates recovery logic.
 newBoot:=hostToken();y,e:=newHockeyClassControl(newBoot,20,root);if e!=nil{t.Fatal(e)};defer y.close()
 reopened,e:=openControlReceipts(receipts.dir);if e!=nil{t.Fatal(e)}
 q:=poolcontrol.Request{HostBoot:newBoot,ReservationID:res,CommandID:hostToken(),Action:"results",Payload:object(map[string]any{"resultId":got.ResultID})}
 st,b:=y.execute(q,reopened);if st!="ok"||!bytes.Equal(b,raw){t.Fatal("new boot result not identical",st)}
 q.Action="resultAck";q.CommandID=hostToken();q.Payload=object(map[string]any{"resultId":got.ResultID,"digest":got.Digest});sum:=sha256.Sum256(q.Payload);q.PayloadSHA256=hex.EncodeToString(sum[:])
 st,_=y.execute(q,reopened);if st!="ok"{t.Fatal("recovery ACK",st)};st,_=y.execute(q,reopened);if st!="ok"{t.Fatal("retry ACK",st)}
 recovered,e:=openHockeyClassLedger(y.store,binding.SessionID);if e!=nil{t.Fatal(e)};progress,e:=recovered.collect();if e!=nil||!progress.Acked||progress.Record.Digest!=got.Digest{t.Fatal("ACK not durable")}
}

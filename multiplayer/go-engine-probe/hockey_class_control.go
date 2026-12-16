package main

import (
 "encoding/json"
 "errors"
 "net/http"
 "os"
 "path/filepath"
 "strings"
 "sync"
 "unicode"
 "unicode/utf8"
 "unicode/utf16"
 "sort"
 "bytes"

 "hoja-engine-probe/internal/poolcontrol"
)

// P5-compatible class control backend. No network listener is opened by this
// type. Production/private-LAN wiring stays gated until embedded browser CI.
// One class per process; even 2–22 seats, ordered by actual student number.
type hockeyClassControl struct{
 mu sync.Mutex
 boot,prior string
 maxSeats int
 store *resultStore
 active *hockeyClass
 reservation *hockeyReservation
 stopped bool
 studentWeb bool
 reusable bool
}
type hockeyRosterSeat struct{Number int `json:"number"`;Name string `json:"name"`}
func decodeHockeyRoster(raw json.RawMessage,n int)([]hockeyRosterSeat,error){
 if raw==nil{return nil,nil}
 var rows []hockeyRosterSeat
 if bytes.Equal(bytes.TrimSpace(raw),[]byte("null"))||strictDecode(raw,&rows)!=nil||len(rows)!=n{return nil,errors.New("invalid linked roster")}
 sort.Slice(rows,func(i,j int)bool{return rows[i].Number<rows[j].Number})
 last:=0;for _,p:=range rows{if p.Number<=last||p.Number>150||p.Name==""||strings.TrimSpace(p.Name)!=p.Name||!utf8.ValidString(p.Name)||len(utf16.Encode([]rune(p.Name)))>64{return nil,errors.New("invalid roster seat")};for _,r:=range p.Name{if unicode.In(r,unicode.C){return nil,errors.New("invalid roster name")}};last=p.Number}
 return rows,nil
}
type hockeyReservation struct {
 ReservationID string `json:"reservationId"`
 PriorSessionID string `json:"priorSessionId"`
 SetupDigest string `json:"setupDigest"`
}
func newHockeyClassControl(boot string,maxSeats int,dir string)(*hockeyClassControl,error){
 if !safeSessionID.MatchString(boot)||maxSeats<2||maxSeats>22||maxSeats%2!=0{return nil,errors.New("invalid class control capacity")}
 store,e:=openGameResultStore(dir,"air-hockey");if e!=nil{return nil,e}
 return &hockeyClassControl{boot:boot,prior:hostToken(),maxSeats:maxSeats,store:store},nil
}
func(x *hockeyClassControl) close(){x.mu.Lock();defer x.mu.Unlock();if x.stopped{return};x.stopped=true;if x.active!=nil{x.active.shutdown()}}
func validHockeyClassLabel(s string)bool{
 if strings.TrimSpace(s)!=s||s==""||!utf8.ValidString(s)||len(utf16.Encode([]rune(s)))>24{return false}
 for _,r:=range s{if unicode.IsControl(r){return false}};return true
}
func(x *hockeyClassControl) statusLocked()(json.RawMessage,error){
 if x.active==nil{return object(map[string]any{"hostBoot":x.boot,"sessionId":x.prior,"reservation":nil,"phase":"waiting","round":1,"startAt":nil,"admissionOpen":true,"joined":0,"connected":0}),nil}
 c:=x.active;c.mu.Lock();defer c.mu.Unlock()
 if c.fault{return nil,errors.New("class fault")}
 joined,connected,finished:=0,0,0;phase:="waiting";var startAt *float64
 for _,d:=range c.duels{
  q,e:=d.h.call("teacherStatus","",nil);if e!=nil||!q.OK{return nil,errors.New("duel status unavailable")}
  var v struct{Phase string;StartAt *float64;Connected int;Roster []json.RawMessage}
  if json.Unmarshal(q.Body,&v)!=nil||v.Connected<0||v.Connected>len(v.Roster)||len(v.Roster)>2{return nil,errors.New("duel status invalid")}
  joined+=len(v.Roster);connected+=v.Connected
  switch v.Phase{case "waiting":if v.StartAt!=nil&&startAt==nil{startAt=v.StartAt};case "playing":phase="playing";case "finished":phase="playing";finished++;default:return nil,errors.New("invalid duel phase")}
 }
 if finished==len(c.duels){phase="finished"}
 return object(map[string]any{"hostBoot":x.boot,"sessionId":c.id,"reservation":x.reservation,"phase":phase,"round":1,"startAt":startAt,"admissionOpen":!c.started,"joined":joined,"connected":connected}),nil
}
func(x *hockeyClassControl) execute(q poolcontrol.Request,receipts *controlReceipts)(string,json.RawMessage){
 x.mu.Lock();defer x.mu.Unlock()
 fail:=func(status string)(string,json.RawMessage){return status,object(map[string]any{})}
 if q.HostBoot!=x.boot||receipts==nil{return fail("rejected")}
 if x.stopped&&q.Action!="results"&&q.Action!="resultAck"{return fail("unavailable")}
 if q.Action=="capabilities"{
  if string(q.Payload)!="{}"{return fail("rejected")}
  return "ok",object(map[string]any{"schema":1,"games":[]string{"air-hockey"},"linkedRoster":true,"modes":map[string]bool{"individual":true},"maxClasses":1,"maxSeats":x.maxSeats,"maxRounds":1,"formats":[]string{"single"},"cancelWaiting":false,"end":false,"rematch":false,"resultAck":true,"durationMs":90000})
 }
 if status,payload,found:=receipts.check(q);found{return status,payload}
 if q.Action=="cancel-waiting"{return fail("unsupported")}
 // Old boot results are recovered via the durable setup receipt, never a fresh
 // invitation or the current in-memory class. No incomplete outcome is invented.
 if q.Action=="results"||q.Action=="resultAck"{
  session,e:=receipts.recoveryBinding(q.ReservationID);if e!=nil{return fail("rejected")}
  var v struct{ResultID string `json:"resultId"`;Digest string `json:"digest,omitempty"`}
  if strictDecode(q.Payload,&v)!=nil||v.ResultID!=session+"-1"{return fail("rejected")}
  l,e:=openHockeyClassLedger(x.store,session);if e!=nil{return fail("unavailable")}
  progress,e:=l.collect();if e!=nil||progress.Record==nil{return fail("unavailable")}
  rec:=progress.Record
  if q.Action=="results"{
   if v.Digest!=""{return fail("rejected")}
   b,e:=os.ReadFile(filepath.Join(x.store.dir,l.name("result")));if e!=nil||len(b)>100000{return fail("unavailable")}
   payload:=object(map[string]any{"recordJson":string(b),"resultId":rec.ResultID,"sessionId":rec.SessionID,"digest":rec.Digest})
   if len(payload)>131072{return fail("unavailable")};return "ok",payload
  }
  if v.Digest!=rec.Digest{return fail("rejected")}
  return receipts.transact(q,func()(string,json.RawMessage){if l.ack(v.ResultID,v.Digest)!=nil{return fail("quarantined")};return "ok",object(map[string]bool{"accepted":true})})
 }
 if q.Action=="status"{
  if string(q.Payload)!="{}"{return fail("rejected")}
  if x.reservation!=nil&&x.reservation.ReservationID!=q.ReservationID{
   if !x.reusable||!safeSessionID.MatchString(q.ReservationID)||receipts.knownReservation(q.ReservationID)||x.active==nil{return fail("rejected")}
   old:=x.active
   ledger,e:=openHockeyClassLedger(x.store,old.id);if e!=nil{return fail("rejected")}
   progress,e:=ledger.collect();if e!=nil||!progress.Acked||progress.Record==nil{return fail("rejected")}
   old.shutdown()
   x.active=nil;x.reservation=nil;x.prior=hostToken()
  }
  if x.reusable&&x.reservation==nil&&q.ReservationID!=""&&receipts.knownReservation(q.ReservationID){return fail("rejected")}
  b,e:=x.statusLocked();if e!=nil{return fail("unavailable")};return "ok",b
 }
 if q.Action=="setup"{
  var v struct{
   SessionID string `json:"sessionId"`
   ReservationID string `json:"reservationId"`
   GameID string `json:"gameId"`
   Mode string `json:"mode"`
   Scoped bool `json:"scoped,omitempty"`
   Classes []struct{Label string `json:"label"`;Capacity int `json:"capacity"`;Roster json.RawMessage `json:"roster,omitempty"`} `json:"classes"`
   DurationMS int `json:"durationMs"`
   Expected *int `json:"expected"`
  }
  if strictDecode(q.Payload,&v)!=nil||!safeSessionID.MatchString(q.ReservationID)||v.ReservationID!=q.ReservationID||q.ReservationID==x.prior||v.SessionID!=x.prior||v.GameID!="air-hockey"||v.Mode!="individual"||v.DurationMS!=90000||len(v.Classes)!=1{return fail("rejected")}
  cls:=v.Classes[0]
  if !validHockeyClassLabel(cls.Label)||cls.Capacity<2||cls.Capacity>x.maxSeats||cls.Capacity%2!=0||v.Expected!=nil&&*v.Expected!=cls.Capacity{return fail("rejected")}
  roster,e:=decodeHockeyRoster(cls.Roster,cls.Capacity);if e!=nil{return fail("rejected")}
  if v.Scoped&&(os.Getenv("HOJA_SCOPED_ADMISSION_CANDIDATE")!="1"||roster==nil){return fail("rejected")}
  if x.active!=nil||x.reusable&&receipts.knownReservation(q.ReservationID){return fail("rejected")}
  return receipts.transact(q,func()(string,json.RawMessage){
   c,e:=newHockeyClassWithRoster(cls.Capacity,x.store.dir,cls.Label,roster,v.Scoped);if e!=nil{return fail("quarantined")}
   if c.id==x.prior||c.id==q.ReservationID{c.shutdown();return fail("quarantined")}
   c.label=cls.Label;c.studentWeb=x.studentWeb
   // No embedded LAN enabling here. Student route tests explicitly opt in.
   c.start();x.active=c;x.reservation=&hockeyReservation{q.ReservationID,x.prior,q.PayloadSHA256}
   return "ok",object(map[string]any{"reservationId":q.ReservationID,"priorSessionId":x.prior,"setupDigest":q.PayloadSHA256,"sessionId":c.id,"hostBoot":x.boot})
  })
 }
 if x.active==nil||x.reservation==nil||x.reservation.ReservationID!=q.ReservationID{return fail("rejected")}
 c:=x.active
 switch q.Action{
 case "scopedSeat":
  var v struct{SessionID string `json:"sessionId"`;ClassID string `json:"classId"`;Number int `json:"number"`;RequestID string `json:"requestId"`}
  if !c.scoped||os.Getenv("HOJA_SCOPED_ADMISSION_CANDIDATE")!="1"||strictDecode(q.Payload,&v)!=nil||v.SessionID!=c.id||v.ClassID!="A"||!safeSessionID.MatchString(v.RequestID){return fail("rejected")}
  c.mu.Lock();defer c.mu.Unlock();d:=c.byNumber[v.Number];if c.fault||d==nil{return fail("rejected")}
  raw:=object(map[string]any{"sessionId":d.session,"classId":"A","number":v.Number,"requestId":v.RequestID});reply,e:=d.h.call("scopedSeat","",raw);if e!=nil||!reply.OK{return fail("rejected")}
  var result map[string]any;if json.Unmarshal(reply.Body,&result)!=nil{return fail("unavailable")};result["classSessionId"]=c.id;return "ok",object(result)
 case "invitations":
  if c.scoped{return fail("rejected")}
  if string(q.Payload)!="{}"{return fail("rejected")}
  c.mu.Lock();defer c.mu.Unlock()
  if c.fault{return fail("unavailable")}
  return "ok",object(map[string]any{"sessionId":c.id,"classes":[]any{map[string]any{"classId":"A","classLabel":c.label,"color":"#3779ca","entryToken":c.entry}}})
 case "prepare":
  var v struct{SessionID string `json:"sessionId"`;DelayMS int `json:"delayMs"`}
  if strictDecode(q.Payload,&v)!=nil||v.SessionID!=c.id||v.DelayMS<500||v.DelayMS>10000{return fail("rejected")}
  return receipts.transact(q,func()(string,json.RawMessage){
   c.mu.Lock();defer c.mu.Unlock()
   _,e:=c.prepare(v.DelayMS)
   if e!=nil{if c.fault{return fail("quarantined")};return fail("rejected")}
   return "ok",object(map[string]any{"sessionId":c.id,"round":1,"started":true})
  })
 }
 return fail("rejected")
}
// Student surface for isolated tests: no admin routes, bearer credentials or
// forwarding. Actual private-interface Host validation remains a release gate.
func(x *hockeyClassControl) studentHandler()http.Handler{
 return http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  if r.Header.Get("Authorization")!=""||r.Header.Get("Forwarded")!=""||r.Header.Get("X-Forwarded-Host")!=""||r.Header.Get("X-Forwarded-Proto")!=""||r.Header.Get("Sec-Fetch-Site")=="cross-site"||r.Header.Get("Origin")!=""&&!sameOrigin(r){http.Error(w,"forbidden",403);return}
  if !studentRoute(r.Method,r.URL.Path){http.NotFound(w,r);return}
  x.mu.Lock();c:=x.active;if x.stopped{c=nil};x.mu.Unlock()
  if c==nil{http.Error(w,"class not reserved",503);return};c.handler().ServeHTTP(w,r)
 })
}

package main

import (
 "crypto/subtle"
 "encoding/json"
 "errors"
 "fmt"
 "io"
 "io/fs"
 "net"
 "net/http"
 "os"
 "sort"
 "strings"
 "sync"
 "time"
 "github.com/gorilla/websocket"
)

// Explicit loopback candidate. One class invitation, fixed adjacent-number pairs,
// one independent host per pair. No P5 discovery, external LAN, renderer or cloud.
type hockeyDuel struct {
 h *matchHost
 session, entry string
 numbers [2]int
}
type hockeyClass struct {
 mu sync.Mutex
 id,entry,admin,label string
 duels []*hockeyDuel
 byNumber map[int]*hockeyDuel
 bySession map[string]*hockeyDuel
 sockets chan struct{}
 started, fault, retired bool
 linked bool
 scoped bool
 studentWeb bool
 ledger *hockeyClassLedger
}
func newHockeyClass(n int,dir string)(*hockeyClass,error){return newHockeyClassWithRoster(n,dir,"1반",nil)}
func newHockeyClassWithRoster(n int,dir,label string,roster []hockeyRosterSeat,scopedMode ...bool)(*hockeyClass,error){
 if n<2||n>22||n%2!=0||dir==""{return nil,errors.New("pilot needs 2–22 even seats and result directory")}
 c:=&hockeyClass{id:hostToken(),entry:hostToken(),admin:hostToken(),label:label,linked:roster!=nil,scoped:len(scopedMode)==1&&scopedMode[0],byNumber:map[int]*hockeyDuel{},bySession:map[string]*hockeyDuel{},sockets:make(chan struct{},n*3+10)}
 store,e:=openGameResultStore(dir,"air-hockey");if e!=nil{return nil,e}
 for i:=0;i<n;i+=2{
  nums:=[]int{i+1,i+2}
  var pair []hockeyRosterSeat;if roster!=nil{if len(roster)!=n{return nil,errors.New("invalid linked class capacity")};pair=roster[i:i+2];nums=[]int{pair[0].Number,pair[1].Number}}
  h,e:=newMatchHostWithRoster(2,90000,"air-hockey",nums,1234+i,label,pair,c.scoped);if e!=nil{return nil,e};h.store=store
  op:="invitations";if c.scoped{op="teacherStatus"};reply,e:=h.call(op,"",json.RawMessage(`{}`));if e!=nil||!reply.OK{return nil,errors.New("duel invitation")}
  var inv struct{SessionID string;Classes []struct{EntryToken string}}
  if json.Unmarshal(reply.Body,&inv)!=nil||!safeSessionID.MatchString(inv.SessionID)||(!c.scoped&&(len(inv.Classes)!=1||!safeSessionID.MatchString(inv.Classes[0].EntryToken)))||c.bySession[inv.SessionID]!=nil{return nil,errors.New("duel identity")}
  entry:="";if !c.scoped{entry=inv.Classes[0].EntryToken};d:=&hockeyDuel{h:h,session:inv.SessionID,entry:entry,numbers:[2]int{nums[0],nums[1]}};c.duels=append(c.duels,d);c.bySession[d.session]=d;for _,n:=range d.numbers{c.byNumber[n]=d}
 }
 return c,nil
}
func(c *hockeyClass) start(){for i,d:=range c.duels{go d.h.loopHockey(i)}}
func(c *hockeyClass) shutdown(){c.mu.Lock();defer c.mu.Unlock();if c.retired{return};c.retired=true;for _,d:=range c.duels{d.h.shutdown()}}
func(c *hockeyClass) ws(w http.ResponseWriter,r *http.Request){
 c.mu.Lock();retired:=c.retired;c.mu.Unlock();if retired{http.Error(w,"unavailable",503);return}
 if !sameOrigin(r){http.Error(w,"origin",403);return}
 select{case c.sockets<-struct{}{}:defer func(){<-c.sockets}();default:http.Error(w,"unavailable",503);return}
 up:=websocket.Upgrader{CheckOrigin:sameOrigin};conn,e:=up.Upgrade(w,r,nil);if e!=nil{return};defer conn.Close()
 conn.SetReadLimit(4096);conn.SetReadDeadline(time.Now().Add(5*time.Second))
 kind,raw,e:=conn.ReadMessage();if e!=nil||kind!=websocket.TextMessage{return}
 var hello struct{Type,SessionID,PlayerToken string;Version int}
 if json.Unmarshal(raw,&hello)!=nil||hello.Type!="hello"||hello.Version!=1||!safeSessionID.MatchString(hello.PlayerToken)||c.bySession[hello.SessionID]==nil{conn.SetWriteDeadline(time.Now().Add(time.Second));conn.WriteJSON(map[string]string{"type":"fatal"});return}
 // Normal host validates the token and session together and fences replaced sockets.
 c.bySession[hello.SessionID].h.servePeer(conn,raw)
}
func replyClass(w http.ResponseWriter,r hostReply,e error){if e!=nil{jsonReply(w,503,map[string]string{"error":"duel unavailable"});return};if !r.OK{jsonReply(w,400,map[string]string{"error":r.Error});return};jsonReply(w,200,r.Body)}
func(c *hockeyClass) prepare(delay int)(any,error){
 if c.started||c.fault||delay<500||delay>10000{return nil,errors.New("invalid start")}
 // Lock in stable order for admission preflight; no cross-match lock in gameplay.
 for _,d:=range c.duels{d.h.mu.Lock()};defer func(){for i:=len(c.duels)-1;i>=0;i--{c.duels[i].h.mu.Unlock()}}()
 manifest:=hockeyClassManifest{Schema:1,ClassSessionID:c.id,Duels:[]hockeyClassBinding{}}
 for _,d:=range c.duels{
  q,e:=d.h.callLocked("teacherStatus","",nil);if e!=nil||!q.OK{return nil,errors.New("duel unavailable")}
  var status struct{Phase string;StartAt *float64;Connected int;Roster []struct{ID string;Number int}}
  if json.Unmarshal(q.Body,&status)!=nil||status.Phase!="waiting"||status.StartAt!=nil||status.Connected!=2||len(status.Roster)!=2{return nil,errors.New("all planned students must be connected")}
  binding:=hockeyClassBinding{SessionID:d.session,Numbers:d.numbers};for _,p:=range status.Roster{if !safeSessionID.MatchString(p.ID){return nil,errors.New("invalid seat identity")};if p.Number==d.numbers[0]{binding.PlayerIDs[0]=p.ID}else if p.Number==d.numbers[1]{binding.PlayerIDs[1]=p.ID}else{return nil,errors.New("invalid seat number")}};manifest.Duels=append(manifest.Duels,binding)
 }
 ledger,e:=createHockeyClassLedger(c.duels[0].h.store,manifest);if e!=nil{c.fault=true;return nil,errors.New("durable class binding failed")};c.ledger=ledger
 // One start request. If a programming/storage fault occurs, expose fault instead
 // of issuing another start or claiming that all games started.
 for _,d:=range c.duels{
  b,_:=json.Marshal(map[string]any{"sessionId":d.session,"delayMs":delay});q,e:=d.h.callLocked("prepare","",b);if e!=nil||!q.OK{c.fault=true;return nil,errors.New("partial start fault; stop pilot")}
 }
 c.started=true;return map[string]any{"classSessionId":c.id,"matches":len(c.duels),"started":true},nil
}
func(c *hockeyClass) handler()http.Handler{
 web,_:=fs.Sub(webFiles,"web");files:=http.FileServer(http.FS(web))
 return http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  w.Header().Set("Cache-Control","no-store");w.Header().Set("Referrer-Policy","no-referrer");w.Header().Set("X-Content-Type-Options","nosniff")
  if r.URL.Path=="/match"&&r.Method=="GET"{c.ws(w,r);return}
  if r.URL.Path=="/api/config"&&r.Method=="GET"{jsonReply(w,200,map[string]any{"gameId":"air-hockey","classPilot":true});return}
  if r.Method=="GET"&&c.studentWeb&&!strings.HasPrefix(r.URL.Path,"/api/"){
   // Explicit embedded-only paths; never expose development proxy, source tree, or teacher assets.
   path:=strings.TrimPrefix(r.URL.Path,"/")
   if path==""||path=="index.html"{path="multiplayer/hockey-student/index.html"}
   allowed:=strings.HasPrefix(path,"multiplayer/hockey-student/")||strings.HasPrefix(path,"multiplayer/platform/")||path=="multiplayer/advanced/art-client.mjs"||path=="multiplayer/advanced/bubble-match.css"||path=="multiplayer/realtime-probe/match.css"||path=="shared/audio-config.mjs"||strings.HasPrefix(path,"art/images/")||strings.HasPrefix(path,"art/audio/")
   if !allowed||strings.Contains(path,"..")||strings.Contains(path,"\\"){http.NotFound(w,r);return}
   info,e:=fs.Stat(web,path);if e!=nil||info.IsDir(){http.NotFound(w,r);return}
   w.Header().Set("Content-Security-Policy","default-src 'self'; script-src 'self'; img-src 'self' data:; media-src 'self'; connect-src 'self' ws:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'")
   if path=="multiplayer/hockey-student/index.html"{b,e:=fs.ReadFile(web,path);if e!=nil{http.NotFound(w,r);return};w.Header().Set("Content-Type","text/html; charset=utf-8");w.Write(b);return}
   if strings.HasSuffix(path,".mjs"){w.Header().Set("Content-Type","text/javascript; charset=utf-8")};files.ServeHTTP(w,r);return
  }
  if r.Method!="POST"{http.Error(w,"class pilot: renderer not qualified",503);return}
  if r.Header.Get("Origin")!=""&&!sameOrigin(r){jsonReply(w,403,map[string]string{"error":"origin"});return}
  if strings.HasPrefix(r.URL.Path,"/api/admin/")&&subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")),[]byte("Bearer "+c.admin))!=1{jsonReply(w,403,map[string]string{"error":"forbidden"});return}
  raw,e:=io.ReadAll(http.MaxBytesReader(w,r.Body,4096));var obj map[string]json.RawMessage;if e!=nil||json.Unmarshal(raw,&obj)!=nil||obj==nil{jsonReply(w,400,map[string]string{"error":"invalid request"});return}
  var req struct{EntryToken,SessionID,PlayerToken,Name string;Number,DelayMs int}
  if json.Unmarshal(raw,&req)!=nil{jsonReply(w,400,map[string]string{"error":"invalid request"});return}
  c.mu.Lock();defer c.mu.Unlock()
  if c.retired{http.Error(w,"unavailable",503);return}
  bad:=func(s string){jsonReply(w,400,map[string]string{"error":s})}
  switch r.URL.Path{
  case "/api/admin/invitations":
   if c.scoped{bad("shared invitation disabled");return}
   jsonReply(w,200,map[string]any{"sessionId":c.id,"classes":[]any{map[string]any{"classId":"A","classLabel":c.label,"color":"#3779ca","entryToken":c.entry}}})
  case "/api/invitation":
   if c.scoped{bad("shared invitation disabled");return}
   if req.EntryToken!=c.entry{bad("invalid invitation");return}
   numbers:=[]json.RawMessage{}
   for _,d:=range c.duels{b,_:=json.Marshal(map[string]string{"entryToken":d.entry});q,e:=d.h.call("invitation","",b);var v struct{Numbers []json.RawMessage};if e!=nil||!q.OK||json.Unmarshal(q.Body,&v)!=nil{bad("duel unavailable");return};numbers=append(numbers,v.Numbers...)}
   jsonReply(w,200,map[string]any{"sessionId":c.id,"classId":"A","classLabel":c.label,"color":"#3779ca","closed":c.started||c.fault,"linked":c.linked,"numbers":numbers})
  case "/api/join":
   if c.scoped{bad("shared invitation disabled");return}
   d:=c.byNumber[req.Number];if c.started||c.fault||req.EntryToken!=c.entry||d==nil{bad("invalid invitation or seat");return}
   b,_:=json.Marshal(map[string]any{"entryToken":d.entry,"number":req.Number,"name":req.Name});q,e:=d.h.call("join","",b);replyClass(w,q,e)
  case "/api/self","/api/correct":
   d:=c.bySession[req.SessionID];if d==nil{bad("invalid session");return}
   op:="self";if r.URL.Path=="/api/correct"{if c.scoped||c.started||c.fault||c.byNumber[req.Number]!=d{bad("pilot correction limited to assigned pair");return};op="correct"}
   q,e:=d.h.call(op,"",raw);replyClass(w,q,e)
  case "/api/admin/prepare":
   v,e:=c.prepare(req.DelayMs);if e!=nil{bad(e.Error());return};jsonReply(w,200,v)
  case "/api/admin/teacher-status":
   rows:=[]any{}
   for _,d:=range c.duels{q,e:=d.h.call("teacherStatus","",nil);if e!=nil||!q.OK{rows=append(rows,map[string]any{"sessionId":d.session,"numbers":d.numbers,"fault":true});continue};rows=append(rows,map[string]any{"sessionId":d.session,"numbers":d.numbers,"status":q.Body})}
   jsonReply(w,200,map[string]any{"classSessionId":c.id,"started":c.started,"fault":c.fault,"matches":rows})
  case "/api/admin/class-result":
   if c.ledger==nil{bad("class has not started");return};v,e:=c.ledger.collect();if e!=nil{jsonReply(w,503,map[string]string{"error":"class result unavailable"});return};jsonReply(w,200,v)
  case "/api/admin/class-result/ack":
   var a struct{ResultID,Digest string};if c.ledger==nil||strictDecode(raw,&a)!=nil||c.ledger.ack(a.ResultID,a.Digest)!=nil{bad("class result acknowledgement rejected");return};jsonReply(w,200,map[string]bool{"accepted":true})
  case "/api/admin/results":
   // Distinct session IDs use the same durable directory. Atomic writes and
   // per-result digest validation preserve identity; do not expose other classes.
   rows,e:=c.duels[0].h.store.list();if e!=nil{jsonReply(w,503,map[string]string{"error":"results unavailable"});return}
   current:=[]resultDelivery{};for _,row:=range rows{if c.bySession[row.SessionID]!=nil{current=append(current,row)}};sort.Slice(current,func(i,j int)bool{return current[i].ResultID<current[j].ResultID});jsonReply(w,200,map[string]any{"results":current})
  case "/api/admin/results/ack":
   var a struct{ResultID,Digest string};if json.Unmarshal(raw,&a)!=nil||!safeResultID.MatchString(a.ResultID)||c.bySession[strings.Split(a.ResultID,"-")[0]]==nil{bad("invalid result");return}
   if e:=c.duels[0].h.store.ack(a.ResultID,a.Digest);e!=nil{bad("ack rejected");return};jsonReply(w,200,map[string]bool{"accepted":true})
  default:jsonReply(w,404,map[string]string{"error":"not found"})
  }
 })
}
func serveHockeyClass(){
 if os.Getenv("HOJA_HOCKEY_CLASS_LOOPBACK")!="1"||os.Getenv("HOJA_CONTROL_CONFIG")!=""||os.Getenv("HOJA_POOL_CONFIG")!=""||os.Getenv("HOJA_STUDENT_BIND")!=""{must(errors.New("class hockey loopback candidate only"))}
 c,e:=newHockeyClass(envInt("HOJA_HOST_SEATS",20),os.Getenv("HOJA_RESULT_DIR"));must(e);c.studentWeb=os.Getenv("HOJA_HOCKEY_EMBEDDED_STUDENT_CANDIDATE")=="1";c.start();defer c.shutdown()
 ln,e:=net.Listen("tcp","127.0.0.1:0");must(e);defer ln.Close()
 fmt.Printf("GO_HOCKEY_CLASS_READY %s %s\n",ln.Addr().String(),c.admin)
 srv:=&http.Server{Handler:c.handler(),ReadHeaderTimeout:5*time.Second,IdleTimeout:30*time.Second,MaxHeaderBytes:16384};must(srv.Serve(ln))
}

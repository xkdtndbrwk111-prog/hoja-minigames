package main

import (
 "crypto/rand"
 "crypto/sha256"
 "crypto/subtle"
 "embed"
 "encoding/hex"
 "encoding/json"
 "errors"
 "fmt"
 "io"
 "io/fs"
 "net"
 "net/http"
 "os"
 "strings"
 "sync"
 "sync/atomic"
 "syscall"
 "strconv"
 "time"
 "unicode"
 "github.com/dop251/goja"
 "github.com/gorilla/websocket"
 "github.com/rivo/uniseg"
)

//go:embed host.bundle.js
var hostBundle []byte
//go:embed web
var webFiles embed.FS

type hostFrame struct { Key string `json:"key"`; Message string `json:"message"` }
type hostReply struct { OK bool `json:"ok"`; Error string `json:"error"`; Body json.RawMessage `json:"body"`; Frames []hostFrame `json:"frames"`; Close []string `json:"close"`; Completed []completedRound `json:"completed"`; Revoked []string `json:"revoked"`; LagMS float64 `json:"lagMs"`; IdleSafe bool `json:"idleSafe"`; FinishedSafe bool `json:"finishedSafe"` }
type outbound struct { kind int; data []byte; close bool }
type hostPeer struct { socket *websocket.Conn; queue chan outbound; done chan struct{}; once sync.Once }
func(p *hostPeer) stop(){p.once.Do(func(){close(p.done);p.socket.Close()})}
type matchHost struct { gameID string; profile hostProfile; mu sync.Mutex; vm *goja.Runtime; dispatch goja.Callable; peers map[string]*hostPeer; start time.Time; admin string; boot string; pool *poolDiscovery; fault bool; stop chan struct{}; capacity int; store *resultStore; sentFrames atomic.Uint64; sentBytes atomic.Uint64; slow atomic.Uint64; maxLag float64; hockeyClock duelClockStats; idleTrial bool; idleSafe bool; finishedTrial bool; finishedSafe bool; lastFinalPush time.Time }
func hostToken()string{b:=make([]byte,24);if _,err:=rand.Read(b);err!=nil{panic(err)};return hex.EncodeToString(b)}
func newMatchHost(n,duration int)(*matchHost,error){return newMatchHostForGame(n,duration,"puzzle-bubble")}
func newMatchHostForGame(n,duration int,gameID string)(*matchHost,error){return newMatchHostWithNumbers(n,duration,gameID,nil,1234)}
func newMatchHostWithNumbers(n,duration int,gameID string,duelNumbers []int,seed int)(*matchHost,error){return newMatchHostWithRoster(n,duration,gameID,duelNumbers,seed,"",nil)}
func newMatchHostWithRoster(n,duration int,gameID string,duelNumbers []int,seed int,label string,roster []hockeyRosterSeat)(*matchHost,error){
 if duelNumbers!=nil&&(gameID!="air-hockey"||n!=2||len(duelNumbers)!=2||duelNumbers[0]<1||duelNumbers[1]>150||duelNumbers[0]>=duelNumbers[1]){return nil,errors.New("invalid duel numbers")}
 if gameID!="puzzle-bubble"&&!validExtraGame(gameID,n){return nil,errors.New("unsupported extra game or capacity")}
 if n<2||n>150||duration<10000||duration>300000{return nil,errors.New("invalid settings")}
 vm:=goja.New();if err:=vm.Set("hojaToken",hostToken);err!=nil{return nil,err};if err:=vm.Set("hojaNicknameCheck",func(s string)bool{if s==""{return false};for _,r:=range s{if r!=' '&&!unicode.IsLetter(r)&&!unicode.IsMark(r)&&!unicode.IsNumber(r){return false}};return uniseg.GraphemeClusterCount(s)<=5});err!=nil{return nil,err}
 program,err:=compiledHostProgram();if err!=nil{return nil,err};if _,err=vm.RunProgram(program);err!=nil{return nil,err};create,ok:=goja.AssertFunction(vm.Get("hojaCreateRoom"));if !ok{return nil,errors.New("missing host factory")}
 groups:=2;if n>60{groups=(n+29)/30};if gameID!="puzzle-bubble"{groups=1};colors:=[]string{"#3779ca","#c94b4b","#278965","#a37420","#8553ae"};classes:=[]map[string]any{};for i:=0;i<groups;i++{count:=n/groups;if i<n%groups{count++};numbers:=make([]int,count);for j:=range numbers{numbers[j]=j+1};if duelNumbers!=nil{numbers=append([]int(nil),duelNumbers...)};classes=append(classes,map[string]any{"id":string(rune('A'+i)),"label":fmt.Sprintf("%d반",i+1),"color":colors[i],"numbers":numbers})}
 if label!=""&&gameID=="air-hockey"{classes[0]["label"]=label};if roster!=nil{if gameID!="air-hockey"||len(roster)!=2{return nil,errors.New("invalid linked duel")};classes[0]["roster"]=roster}
 boot:=hostToken(); raw,err:=json.Marshal(map[string]any{"hostBoot":boot,"gameId":gameID,"extraRosterTrial":extraRosterTrial,"classes":classes,"capacity":n,"options":map[string]any{"mode":"class","stage":"fast","seed":seed,"durationMs":duration}});if err!=nil{return nil,err};v,err:=create(goja.Undefined(),vm.ToValue(string(raw)));if err!=nil{return nil,err};d,ok:=goja.AssertFunction(v);if !ok{return nil,errors.New("missing dispatch")}
 profile,err:=profileFor(gameID,0);if err!=nil{return nil,err};return &matchHost{gameID:gameID,profile:profile,vm:vm,dispatch:d,peers:map[string]*hostPeer{},start:time.Now(),admin:hostToken(),boot:boot,stop:make(chan struct{}),capacity:n,idleTrial:extraRosterTrial&&os.Getenv("HOJA_IDLE_ENGINE_TRIAL")=="1"&&gameID!="air-hockey",finishedTrial:extraRosterTrial&&os.Getenv("HOJA_FINISHED_HOST_TRIAL")=="1"&&gameID!="air-hockey"},nil
}
func(h *matchHost) closePeer(key string,code int,reason string){if p:=h.peers[key];p!=nil{delete(h.peers,key);select{case p.queue<-outbound{kind:websocket.CloseMessage,data:websocket.FormatCloseMessage(code,reason),close:true}:default:p.stop()}}}
func(h *matchHost) callLocked(op,key string,message json.RawMessage)(hostReply,error){
 if h.fault{return hostReply{},errors.New("match fault")}
 c:=map[string]any{"op":op,"key":key,"now":float64(time.Since(h.start))/float64(time.Millisecond)};if message!=nil{c["message"]=message};if op=="setup"{c["setupDigest"]=fmt.Sprintf("%x",sha256.Sum256(message))};raw,err:=json.Marshal(c);if err!=nil{return hostReply{},err}
 v,err:=h.dispatch(goja.Undefined(),h.vm.ToValue(string(raw)));if err!=nil{return hostReply{},err};var reply hostReply;if err=json.Unmarshal([]byte(v.String()),&reply);err!=nil{return hostReply{},err}
 if reply.LagMS>h.maxLag{h.maxLag=reply.LagMS};for _,c:=range reply.Completed{if h.store==nil{return hostReply{},errors.New("result store not configured")};if err=h.store.save(c);err!=nil{return hostReply{},err}}
 for _,k:=range reply.Revoked{h.closePeer(k,4003,"seat revoked")};for _,k:=range reply.Close{h.closePeer(k,4001,"replaced")}
 for _,f:=range reply.Frames{if p:=h.peers[f.Key];p!=nil{select{case p.queue<-outbound{kind:websocket.TextMessage,data:[]byte(f.Message)}:default:h.slow.Add(1);p.stop();delete(h.peers,f.Key); // reader cleanup removes JS peer
 }}}
 // Only record the bridge decision after completed outcomes are durable and frames handled.
 h.idleSafe=reply.IdleSafe
 // A newly completed durable round must get its first normal final broadcast immediately.
 if !reply.FinishedSafe||!h.finishedSafe{h.lastFinalPush=time.Time{}}
 h.finishedSafe=reply.FinishedSafe
 if op=="broadcast"&&h.finishedSafe{h.lastFinalPush=time.Now()}
 return reply,nil
}
func(h *matchHost) call(op,key string,m json.RawMessage)(hostReply,error){h.mu.Lock();defer h.mu.Unlock();return h.dispatchLocked(op,key,m)}
func(h *matchHost) dispatchLocked(op,key string,m json.RawMessage)(hostReply,error){r,e:=h.callLocked(op,key,m);if e!=nil&&!h.fault{h.fault=true;for k:=range h.peers{h.closePeer(k,1011,"match fault")};fmt.Fprintln(os.Stderr,"MATCH_FAULT",e)};return r,e}
// Keep the original timer cadence for active games. Only periodic VM work may be skipped;
// authenticated control/student calls always execute, and the state decision shares the mutex.
func(h *matchHost) periodic(op string)bool{
 h.mu.Lock();defer h.mu.Unlock()
 ran,_:=h.periodicLocked(op);return ran
}
func(h *matchHost) periodicLocked(op string)(bool,error){
 if !h.fault{
  if h.idleTrial&&h.idleSafe&&len(h.peers)==0{return false,nil}
  // Bound, durably recorded finished round only. Keep sockets open and a
  // 1 Hz authoritative heartbeat; immediate hello/ack/control are unchanged.
  if h.finishedTrial&&h.finishedSafe{
   if op=="tick"{return false,nil}
   if op=="broadcast"&&!h.lastFinalPush.IsZero()&&time.Since(h.lastFinalPush)<time.Second{return false,nil}
  }
 }
 _,err:=h.dispatchLocked(op,"",nil);return true,err
}
// The isolated hockey timer retains its original deadlines and error handling.
// Only the explicitly enabled enrolled class uses the terminal gate.
func(h *matchHost) hockeyPeriodic(op string)error{
 h.mu.Lock();defer h.mu.Unlock()
 if !h.finishedTrial{_,err:=h.dispatchLocked(op,"",nil);return err}
 _,err:=h.periodicLocked(op);return err
}
func(h *matchHost) loop(){if h.profile.isolatedDuels{h.loopHockey(0);return};tick:=time.NewTicker(4*time.Millisecond);push:=time.NewTicker(time.Second/time.Duration(h.profile.snapshotHz));defer tick.Stop();defer push.Stop();for{select{case <-h.stop:return;case <-tick.C:h.periodic("tick");case <-push.C:h.periodic("broadcast")}}}
func(h *matchHost) shutdown(){close(h.stop);h.mu.Lock();defer h.mu.Unlock();for _,p:=range h.peers{p.stop()}}
func sameOrigin(r *http.Request)bool{return r.Header.Get("Origin")=="http://"+r.Host}
func(h *matchHost) ws(w http.ResponseWriter,r *http.Request){
 if !sameOrigin(r){http.Error(w,"origin",403);return}
 h.mu.Lock();if len(h.peers)>=h.capacity+20||h.fault{h.mu.Unlock();http.Error(w,"unavailable",503);return};h.mu.Unlock()
 up:=websocket.Upgrader{CheckOrigin:sameOrigin};conn,e:=up.Upgrade(w,r,nil);if e!=nil{return};h.servePeer(conn,nil)
}
// The class router may already have read the authenticated hello to select a duel.
func(h *matchHost) servePeer(conn *websocket.Conn,first []byte){
 key:=hostToken();p:=&hostPeer{socket:conn,queue:make(chan outbound,8),done:make(chan struct{})};h.mu.Lock();select{case <-h.stop:h.mu.Unlock();p.stop();return;default:};if len(h.peers)>=h.capacity+20||h.fault{h.mu.Unlock();p.stop();return};h.peers[key]=p;h.mu.Unlock()
 defer func(){p.stop();h.mu.Lock();delete(h.peers,key);h.mu.Unlock();h.call("disconnect",key,nil)}()
 go func(){ping:=time.NewTicker(10*time.Second);defer ping.Stop();defer p.stop();for{select{case <-p.done:return;case o:=<-p.queue:conn.SetWriteDeadline(time.Now().Add(2*time.Second));if conn.WriteMessage(o.kind,o.data)!=nil||o.close{return};if o.kind==websocket.TextMessage{h.sentFrames.Add(1);h.sentBytes.Add(uint64(len(o.data)))};case <-ping.C:conn.SetWriteDeadline(time.Now().Add(2*time.Second));if conn.WriteMessage(websocket.PingMessage,nil)!=nil{return}}}}()
 conn.SetReadLimit(4096);conn.SetReadDeadline(time.Now().Add(5*time.Second));conn.SetPongHandler(func(string)error{return conn.SetReadDeadline(time.Now().Add(25*time.Second))})
 authenticated:=false;count:=0;window:=time.Now()
 for {var kind int;var data []byte;var e error;if first!=nil{kind=websocket.TextMessage;data=first;first=nil}else{kind,data,e=conn.ReadMessage();if e!=nil{return}};if time.Since(window)>=time.Second{window=time.Now();count=0};count++;if kind!=websocket.TextMessage||count>h.profile.maxMessagesPerSecond{return}
  var object map[string]json.RawMessage;if json.Unmarshal(data,&object)!=nil||object==nil{return}
  op:="message";if !authenticated{op="hello"}
  reply,e:=h.call(op,key,data);if e!=nil{return};if !reply.OK{if !authenticated{select{case p.queue<-outbound{kind:websocket.TextMessage,data:[]byte(`{"type":"fatal"}`)}:default:return};select{case p.queue<-outbound{kind:websocket.CloseMessage,data:websocket.FormatCloseMessage(1008,"unauthorized"),close:true}:default:return};select{case <-p.done:case <-time.After(2*time.Second):};return};return}
  if !authenticated{authenticated=true;conn.SetReadDeadline(time.Now().Add(25*time.Second))}
 }
}
func jsonReply(w http.ResponseWriter,status int,v any){w.Header().Set("Content-Type","application/json; charset=utf-8");w.WriteHeader(status);json.NewEncoder(w).Encode(v)}
func(h *matchHost) handler()http.Handler{
 web,_:=fs.Sub(webFiles,"web");files:=http.FileServer(http.FS(web))
 return http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  w.Header().Set("Cache-Control","no-store");w.Header().Set("X-Content-Type-Options","nosniff");w.Header().Set("Referrer-Policy","no-referrer");w.Header().Set("Content-Security-Policy","default-src 'self'; connect-src 'self' ws:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
  if r.URL.Path=="/match"&&r.Method=="GET"{h.ws(w,r);return}
  if r.URL.Path=="/api/config"&&r.Method=="GET"&&h.gameID!="puzzle-bubble"{jsonReply(w,200,map[string]string{"gameId":h.gameID});return}
  if h.gameID=="air-hockey"&&r.Method=="GET"&&(r.URL.Path=="/"||r.URL.Path=="/index.html"){http.Error(w,"Hockey candidate: student renderer not qualified",503);return}
  if h.gameID!="puzzle-bubble"&&r.Method=="GET"&&(r.URL.Path=="/"||r.URL.Path=="/index.html"){raw,e:=fs.ReadFile(web,"multiplayer/classroom-probe/native.html");if e!=nil{http.NotFound(w,r);return};w.Header().Set("Content-Type","text/html; charset=utf-8");w.Write(raw);return}
  if r.Method=="GET"&&!strings.HasPrefix(r.URL.Path,"/api/"){name:=strings.TrimPrefix(r.URL.Path,"/");if name==""{name="index.html"};info,e:=fs.Stat(web,name);if e!=nil||info.IsDir(){http.NotFound(w,r);return};if strings.HasSuffix(name,".mjs"){w.Header().Set("Content-Type","text/javascript; charset=utf-8")};files.ServeHTTP(w,r);return}
  if r.Method!="POST"{jsonReply(w,404,map[string]string{"error":"not found"});return};if r.Header.Get("Origin")!=""&&!sameOrigin(r){jsonReply(w,403,map[string]string{"error":"origin"});return}
  ops:=map[string]string{"/api/admin/invitations":"invitations","/api/admin/status":"status","/api/admin/teacher-status":"teacherStatus","/api/admin/setup":"setup","/api/admin/release":"release","/api/self":"self","/api/correct":"correct","/api/admin/prepare":"prepare","/api/admin/metrics":"metrics","/api/admin/results":"results","/api/admin/results/ack":"resultAck","/api/invitation":"invitation","/api/join":"join"};op,ok:=ops[r.URL.Path];if !ok{jsonReply(w,404,map[string]string{"error":"not found"});return}
  if strings.HasPrefix(r.URL.Path,"/api/admin/")&&subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")),[]byte("Bearer "+h.admin))!=1{jsonReply(w,403,map[string]string{"error":"forbidden"});return}
  limit:=int64(4096);if op=="setup"{limit=65536};r.Body=http.MaxBytesReader(w,r.Body,limit);raw,e:=io.ReadAll(r.Body);var object map[string]json.RawMessage;if e!=nil||json.Unmarshal(raw,&object)!=nil||object==nil{jsonReply(w,400,map[string]string{"error":"invalid request"});return}
  if op=="metrics"||op=="results"||op=="resultAck"{h.nativeAdmin(w,op,raw);return}
  if op=="setup"&&h.pool!=nil{var q struct{ReservationID string `json:"reservationId"`};if json.Unmarshal(raw,&q)!=nil||!safeSessionID.MatchString(q.ReservationID){jsonReply(w,400,map[string]string{"error":"pool reservation required"});return}}
  reply,e:=h.call(op,"",raw);if e!=nil{jsonReply(w,503,map[string]string{"error":"match fault"});return};if !reply.OK{jsonReply(w,400,map[string]string{"error":reply.Error});return};jsonReply(w,200,reply.Body)
 })
}
func(h *matchHost) nativeAdmin(w http.ResponseWriter,op string,raw []byte){
 h.mu.Lock();defer h.mu.Unlock()
 if op=="metrics"{var u syscall.Rusage;syscall.Getrusage(syscall.RUSAGE_SELF,&u);cpu:=float64(u.Utime.Sec+u.Stime.Sec)*1000+float64(u.Utime.Usec+u.Stime.Usec)/1000;metrics:=map[string]any{"cpuMs":cpu,"elapsedMs":millis(time.Since(h.start)),"rssMiB":rssMiB(),"frames":h.sentFrames.Load(),"bytes":h.sentBytes.Load(),"slow":h.slow.Load(),"maxLagMs":h.maxLag,"fault":h.fault};if h.profile.isolatedDuels{metrics["hockeyClock"]=h.hockeyClock.snapshot()};jsonReply(w,200,metrics);return}
 if h.store==nil{jsonReply(w,503,map[string]string{"error":"result store not configured"});return}
 if op=="results"{rows,e:=h.store.list();if e!=nil{jsonReply(w,503,map[string]string{"error":"result store unavailable"});return};jsonReply(w,200,map[string]any{"results":rows});return}
 var a struct{ResultID string `json:"resultId"`;Digest string `json:"digest"`};if json.Unmarshal(raw,&a)!=nil{jsonReply(w,400,map[string]string{"error":"invalid acknowledgement"});return}
 if e:=h.store.ack(a.ResultID,a.Digest);e!=nil{jsonReply(w,400,map[string]string{"error":"acknowledgement rejected"});return};jsonReply(w,200,map[string]bool{"accepted":true})
}
func envInt(name string,fallback int)int{if x:=os.Getenv(name);x!=""{v,e:=strconv.Atoi(x);must(e);return v};return fallback}
func serveHost(){
 gameID:=os.Getenv("HOJA_HOST_GAME");if gameID==""{gameID="puzzle-bubble"}
 if gameID=="air-hockey"&&(os.Getenv("HOJA_HOCKEY_LOOPBACK_CANDIDATE")!="1"||os.Getenv("HOJA_CONTROL_CONFIG")!=""||os.Getenv("HOJA_POOL_CONFIG")!=""||os.Getenv("HOJA_STUDENT_BIND")!=""){must(errors.New("hockey loopback candidate only"))}
 if gameID!="puzzle-bubble"&&(os.Getenv("HOJA_CONTROL_CONFIG")!=""||os.Getenv("HOJA_POOL_CONFIG")!=""||os.Getenv("HOJA_STUDENT_BIND")!=""){
  if !validExtraGame(gameID,envInt("HOJA_HOST_SEATS",30))||os.Getenv("HOJA_EXTRA_POOL_CANDIDATE")!="1"||os.Getenv("HOJA_CONTROL_CONFIG")==""||os.Getenv("HOJA_POOL_CONFIG")==""||os.Getenv("HOJA_STUDENT_BIND")==""{must(errors.New("extra games require explicit qualified candidate configuration"))}
 }
 if gameID!="puzzle-bubble"&&os.Getenv("HOJA_RESULT_DIR")==""{must(errors.New("extra game requires dedicated result directory"))}
 h,e:=newMatchHostForGame(envInt("HOJA_HOST_SEATS",30),envInt("HOJA_HOST_DURATION_MS",30000),gameID);must(e);defer h.shutdown()
 dir:=os.Getenv("HOJA_RESULT_DIR");if dir==""&&os.Getenv("HOJA_CONTROL_CONFIG")!=""{must(errors.New("control requires persistent result directory"))};if dir==""{dir,e=os.MkdirTemp("","hoja-results-");must(e)}
 h.store,e=openGameResultStore(dir,gameID);must(e);fmt.Fprintln(os.Stderr,"GO_HOST_RESULT_DIR",dir)
 ln,e:=net.Listen("tcp","127.0.0.1:0");must(e);defer ln.Close()
 student,e:=openStudentListener(os.Getenv("HOJA_STUDENT_BIND"));must(e);if student!=nil{defer student.Close()}
 h.pool,e=openPoolDiscovery(os.Getenv("HOJA_POOL_CONFIG"),h.boot,student);must(e)
 if file:=os.Getenv("HOJA_CONTROL_CONFIG");file!=""{
  control,err:=openControl(h,file);must(err);defer control.close();control.start(ln)
 }
 go h.loop()
 if student!=nil{
  ss:=&http.Server{Handler:h.studentHandler(student.Addr().String()),ReadHeaderTimeout:5*time.Second,ReadTimeout:10*time.Second,IdleTimeout:30*time.Second,MaxHeaderBytes:16384}
  defer ss.Close();go func(){if err:=ss.Serve(student);err!=nil&&err!=http.ErrServerClosed{fmt.Fprintln(os.Stderr,"GO_STUDENT_LISTENER_FAILED");ln.Close()}}()
  fmt.Printf("GO_STUDENT_READY %s\n",student.Addr().String())
 }
 if os.Getenv("HOJA_CONTROL_CONFIG")!=""{fmt.Printf("GO_HOST_READY %s control\n",ln.Addr().String())}else{fmt.Printf("GO_HOST_READY %s %s\n",ln.Addr().String(),h.admin)}
 srv:=&http.Server{Handler:h.handler(),ReadHeaderTimeout:5*time.Second,IdleTimeout:30*time.Second,MaxHeaderBytes:16384};must(srv.Serve(ln))
}



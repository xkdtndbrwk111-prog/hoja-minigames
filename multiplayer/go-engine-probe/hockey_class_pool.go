package main

import(
 "encoding/json"
 "errors"
 "fmt"
 "net"
 "net/http"
 "os"
 "sort"
 "strings"
 "time"
)

// Explicit private-network integration candidate, NOT a public release.
// Normal serve and the existing loopback class path are unchanged.
func serveHockeyClassPool(){
 if os.Getenv("HOJA_HOCKEY_CLASS_POOL_CANDIDATE")!="1"||os.Getenv("HOJA_HOCKEY_CLASS_LOOPBACK")!=""||os.Getenv("HOJA_CONTROL_CONFIG")==""||os.Getenv("HOJA_POOL_CONFIG")==""||os.Getenv("HOJA_STUDENT_BIND")==""||os.Getenv("HOJA_RESULT_DIR")==""{must(errors.New("explicit enrolled hockey class candidate configuration required"))}
 x,e:=newHockeyClassControl(hostToken(),envInt("HOJA_HOST_SEATS",20),os.Getenv("HOJA_RESULT_DIR"));must(e);defer x.close()
 x.studentWeb=os.Getenv("HOJA_HOCKEY_EMBEDDED_STUDENT_CANDIDATE")=="1"
 x.reusable=os.Getenv("HOJA_REUSABLE_HOST_CANDIDATE")=="1"
 student,e:=openStudentListener(os.Getenv("HOJA_STUDENT_BIND"));must(e);defer student.Close()
 pool,e:=openPoolDiscovery(os.Getenv("HOJA_POOL_CONFIG"),x.boot,student);must(e)
 // The existing control service only needs the host identity, pool and
 // result store. Class dispatch does not use a single-room JS runtime.
 identity:=&matchHost{boot:x.boot,pool:pool,store:x.store,gameID:"air-hockey",capacity:x.maxSeats}
 control,e:=openControl(identity,os.Getenv("HOJA_CONTROL_CONFIG"));must(e);defer control.close();control.class=x
 health,e:=net.Listen("tcp","127.0.0.1:0");must(e);defer health.Close()
 control.start(health)
 ss:=&http.Server{Handler:x.enrolledStudentHandler(pool,student.Addr().String()),ReadHeaderTimeout:5*time.Second,ReadTimeout:10*time.Second,IdleTimeout:30*time.Second,MaxHeaderBytes:16384}
 defer ss.Close()
 go func(){if e:=ss.Serve(student);e!=nil&&e!=http.ErrServerClosed{health.Close()}}()
 fmt.Printf("GO_STUDENT_READY %s\n",student.Addr().String())
 fmt.Printf("GO_HOST_READY %s control\n",health.Addr().String())
 // No loopback admin bypass. Control mutations only on authenticated TLS.
 srv:=&http.Server{Handler:http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){http.NotFound(w,r)}),ReadHeaderTimeout:5*time.Second,IdleTimeout:10*time.Second,MaxHeaderBytes:8192}
 must(srv.Serve(health))
}
func(x *hockeyClassControl) enrolledStudentHandler(pool *poolDiscovery,host string)http.Handler{
 inner:=x.studentHandler()
 return http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  w.Header().Set("Cache-Control","no-store");w.Header().Set("X-Content-Type-Options","nosniff");w.Header().Set("Referrer-Policy","no-referrer")
  if r.Host!=host||r.Header.Get("Authorization")!=""||r.Header.Get("Sec-Fetch-Site")=="cross-site"||r.Header.Get("Origin")!=""&&!sameOrigin(r){http.Error(w,"forbidden",403);return}
  for k:=range r.Header{n:=strings.ToLower(k);if n=="forwarded"||strings.HasPrefix(n,"x-forwarded-")||strings.HasPrefix(n,"proxy-")||n=="x-real-ip"||n=="via"{http.Error(w,"forbidden",403);return}}
  switch r.URL.Path{
  case "/pool/v1/hello","/pool/v1/prove":pool.serve(w,r);return
  case "/pool/v1/display":serveAuthenticatedPoolDisplay(pool,x.classDisplay,w,r);return
  }
  inner.ServeHTTP(w,r)
 })
}
type hockeyDisplayStudent struct{
 Number int `json:"number"`
 Status string `json:"status"`
 Score int `json:"score"`
 Connected bool `json:"connected"`
}
type hockeyDisplayMatch struct{
 Slot int `json:"slot"`
 State string `json:"state"`
 RemainingMS *int `json:"remainingMs"`
 Students []hockeyDisplayStudent `json:"students"`
}
func(x *hockeyClassControl) classDisplay()(json.RawMessage,error){
 x.mu.Lock();defer x.mu.Unlock()
 if x.stopped||x.active==nil||x.reservation==nil{return nil,errPoolDisplay}
 c:=x.active;c.mu.Lock();defer c.mu.Unlock();if c.fault{return nil,errPoolDisplay}
 phase:="waiting";finished:=0;var remaining *int
 matches:=[]hockeyDisplayMatch{};rows:=[]hockeyDisplayStudent{};connected,totalScore:=0,0
 for i,d:=range c.duels{
  r,e:=d.h.call("teacherStatus","",nil);if e!=nil||!r.OK{return nil,errPoolDisplay}
  var s struct{Phase string;StartAt *float64;Roster []struct{ID string;Number int;Connected bool};Scoreboard *struct{State string;RemainingMS *int;Players []struct{ID string;Score int};Final json.RawMessage}}
  if json.Unmarshal(r.Body,&s)!=nil||len(s.Roster)>2{return nil,errPoolDisplay}
  match:=hockeyDisplayMatch{Slot:i+1,State:"waiting",Students:[]hockeyDisplayStudent{}}
  scores:=map[string]int{}
  switch s.Phase{
  case "waiting":if s.StartAt!=nil{match.State="countdown"}
  case "playing","finished":
   phase="playing";if s.Scoreboard==nil||s.Scoreboard.RemainingMS==nil||len(s.Scoreboard.Players)!=2{return nil,errPoolDisplay}
   match.State=s.Scoreboard.State;match.RemainingMS=s.Scoreboard.RemainingMS
   if s.Phase=="finished"{match.State="finished";finished++}
   if remaining==nil||*match.RemainingMS>*remaining{v:=*match.RemainingMS;remaining=&v}
   for _,p:=range s.Scoreboard.Players{if p.Score<0||p.Score>5{return nil,errPoolDisplay};scores[p.ID]=p.Score}
  default:return nil,errPoolDisplay
  }
  for _,p:=range s.Roster{
   if p.Number!=d.numbers[0]&&p.Number!=d.numbers[1]{return nil,errPoolDisplay}
   score:=0;if s.Phase!="waiting"{var ok bool;score,ok=scores[p.ID];if !ok{return nil,errPoolDisplay}}
   status:="waiting";if s.Phase=="playing"{status="playing"};if s.Phase=="finished"{status="finished"}
   row:=hockeyDisplayStudent{p.Number,status,score,p.Connected}
   match.Students=append(match.Students,row);rows=append(rows,row);totalScore+=score;if p.Connected{connected++}
  }
  sort.Slice(match.Students,func(i,j int)bool{return match.Students[i].Number<match.Students[j].Number})
  matches=append(matches,match)
 }
 if finished==len(c.duels){phase="finished"}
 sort.Slice(rows,func(i,j int)bool{return rows[i].Number<rows[j].Number})
 return object(map[string]any{"schema":2,"gameId":"air-hockey","reservationId":x.reservation.ReservationID,"sessionId":c.id,"hostBoot":x.boot,"round":1,"phase":phase,"remainingMs":remaining,"classes":[]any{map[string]any{"slot":1,"capacity":len(c.duels)*2,"joined":len(rows),"connected":connected,"alive":0,"support":0,"out":0,"score":totalScore,"students":rows}},"hockeyMatches":matches}),nil
}

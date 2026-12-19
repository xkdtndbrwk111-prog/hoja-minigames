package coordinator

// Isolated integration: real candidate registration, HTTPS API, policy and
// TTCoins adapter; test-owned finalization, never a production outcome verifier.
import (
 "encoding/json"
 "io"
 "net/http"
 "net/http/httptest"
 "os"
 "os/exec"
 "path/filepath"
 "strings"
 "sync"
 "testing"
 "time"
 api "hoja.local/game-center-student-auth-candidate/phoneapi"
)
func TestMultiSoloSession(t *testing.T){
 root:=os.Getenv("HOJA_SOLO_FRONT"); html:=os.Getenv("HOJA_SOLO_HTML")
 games:=[]string{"stairs","shop","bubble","hockey","dance"}
 if root==""||html==""{t.Fatal("missing frontend")}
 for _,scenario:=range []struct{name string;fee int;lost bool}{{"paid",3,false},{"zero",0,false},{"lost-charge",3,true}}{
 t.Run(scenario.name,func(t *testing.T){
  f:=setup(t,scenario.fee);f.w.lostCharge=scenario.lost
  f.v.Sequence++;f.v.ValidUntil=31000;f.v.WarningAt=150000;f.v.StopAt=180000;f.v.Quotes=nil;for _,game:=range games{f.v.Quotes=append(f.v.Quotes,api.Quote{GameID:game,Mode:"solo",Coins:scenario.fee})}
  if e:=f.pol.Publish(f.v,true);e!=nil{t.Fatal(e)}
  origin:=time.Now()
  var mu sync.Mutex
  var starts,ends,settlementReads int
  allowed:=map[string]bool{"solo-runtime.mjs":true,"launch-driver.mjs":true,"launch-contract.mjs":true,"phone-client.mjs":true,"phone-launch-bridge.mjs":true,"phone-https-transport.mjs":true,"scoped-game-map.mjs":true,"center-browser-journal.mjs":true,"unified-dom-https-lab.mjs":true,"center-owner.mjs":true,"center-dom.mjs":true,"game-registry.mjs":true,"phone-lobby.mjs":true,"phone-lobby-review.css":true,"engine-link/center-v05.css":true}
  h:=http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
   w.Header().Set("Cache-Control","no-store")
   if r.Method=="GET"&&r.URL.Path=="/lab"{
    http.SetCookie(w,&http.Cookie{Name:"labSession",Value:f.token,Path:"/candidate/v1/",Secure:true,HttpOnly:true,SameSite:http.SameSiteStrictMode})
    w.Header().Set("Content-Type","text/html; charset=utf-8");http.ServeFile(w,r,filepath.Join(root,"unified-dom-https-lab.html"));return
   }
   if r.Method=="GET"{for _,game:=range games{if r.URL.Path=="/original-"+game+".html"{w.Header().Set("Content-Type","text/html; charset=utf-8");http.ServeFile(w,r,filepath.Join(html,game+".html"));return}}}
   n:=strings.TrimPrefix(r.URL.Path,"/")
   if r.Method=="GET"&&allowed[n]{if strings.HasSuffix(n,".css"){w.Header().Set("Content-Type","text/css")}else{w.Header().Set("Content-Type","text/javascript")};http.ServeFile(w,r,filepath.Join(root,n));return}
   if !strings.HasPrefix(r.URL.Path,"/candidate/v1/")||r.Method!="POST"{http.NotFound(w,r);return}
   cookie,e:=r.Cookie("labSession")
   if e!=nil||r.Header.Get("Origin")!="https://"+r.Host{http.Error(w,"unauthorized",403);return}
   r.Header.Set("X-Fixture-Session",cookie.Value)
   mu.Lock();defer mu.Unlock()
   f.now=1000+time.Since(origin).Milliseconds()
   // Renew the same semantic policy under its existing 30-second lease limit.
   if f.now>=f.v.ValidUntil-10000{f.v.Sequence++;f.v.IssuedAt=f.now;f.v.ValidUntil=f.now+30000;if e:=f.pol.Publish(f.v,true);e!=nil{t.Error(e);http.Error(w,"fixture renewal failed",503);return}}
   if r.URL.Path=="/candidate/v1/requestStart"{starts++}
   if r.URL.Path=="/candidate/v1/reportEnd"{ends++}
   if r.URL.Path=="/candidate/v1/getSettlement"{settlementReads++}
   // The pinned solo API predates bootstrap. Adapt only this test route
   // to the actual registered auth service; never fabricate a principal.
   if r.URL.Path=="/candidate/v1/bootstrap"{
    var q struct{Version int `json:"version"`}
    d:=json.NewDecoder(http.MaxBytesReader(w,r.Body,4096));d.DisallowUnknownFields()
    if !strings.HasPrefix(r.Header.Get("Content-Type"),"application/json")||d.Decode(&q)!=nil||q.Version!=1||d.Decode(new(any))!=io.EOF{http.Error(w,"bad bootstrap",400);return}
    _,self,e:=f.auth.Authenticate(cookie.Value);if e!=nil{http.Error(w,"unregistered",401);return}
    w.Header().Set("Content-Type","application/json")
    if e=json.NewEncoder(w).Encode(map[string]any{"version":1,"registration":"registered","serverNowMs":f.now,"self":api.Self{Number:self.Number,DisplayName:self.Name}});e!=nil{t.Error("bootstrap encode",e)}
    return
   }
   // Simulate lost sixth reply only after the real authenticated handler
   // commits it; keep the resulting exact server attempt for recovery.
   if scenario.lost && r.URL.Path=="/candidate/v1/requestStart" && starts==6{
    rec:=httptest.NewRecorder();f.h.ServeHTTP(rec,r)
    if rec.Code!=200{t.Errorf("sixth start did not commit: %d",rec.Code)}
    http.Error(w,"fixture lost reply",503);return
   }
   f.h.ServeHTTP(w,r)
   // Deterministic laboratory outcome only after actual start and end hint.
   // Production must not promote a browser hint to authoritative evidence.
   if r.URL.Path=="/candidate/v1/reportEnd"{
    for _,rec:=range f.s.data.Records{
    if rec.Started&&rec.State!="terminal"&&rec.EndHint=="normal"{
     v,e:=f.s.Finalize(p,rec.Intent.AttemptID,rec.Intent.MatchID,"normal",true)
     if e!=nil||v.Receipt==nil{t.Error("fixture finalization failed")}
    }}
   }
  })
  server:=httptest.NewTLSServer(h);defer server.Close()
  cmd:=exec.Command("node",filepath.Join(root,"unified-dom-https-browser.test.mjs"),server.URL,scenario.name)
  out,e:=cmd.CombinedOutput();if e!=nil{t.Fatalf("browser: %v\n%s",e,out)};t.Log(string(out))
  server.Close();mu.Lock();defer mu.Unlock()
  if starts!=6||ends!=6||f.w.charges!=6||len(f.s.data.Records)!=6||settlementReads<5{t.Fatalf("unexpected lifecycle counts starts=%d ends=%d charges=%d reads=%d",starts,ends,f.w.charges,settlementReads)}
  seen:=map[string]bool{};pending:=0
  for _,rec:=range f.s.data.Records{
   if rec.State!="terminal"{
    pending++
    if rec.Intent.GameID!="stairs"||rec.Started==scenario.lost||rec.EndHint!="unconfirmed"||rec.Outcome!=""||rec.Receipt!=nil{t.Fatal("reloaded attempt lost pending evidence")}
    f.reopen(t);v,e:=f.s.Settlement(p,rec.Intent.AttemptID)
    if e!=nil||v.State!="pending"||v.Receipt!=nil{t.Fatal("pending attempt changed after reopen")}
    continue
   }
   if !rec.Started||rec.Receipt==nil||rec.Receipt.Status!="settled"||seen[rec.Intent.GameID]{t.Fatal("missing exact terminal evidence")}
   seen[rec.Intent.GameID]=true
   old:=rec.Receipt.ReceiptID;f.reopen(t);v,e:=f.s.Settlement(p,rec.Intent.AttemptID)
   if e!=nil||v.Receipt==nil||v.Receipt.ReceiptID!=old{t.Fatal("durable settlement lost")}
  }
  if pending!=1||len(seen)!=5{t.Fatal("wrong terminal/pending record count")}
  f.balance(t,40-6*scenario.fee)
 })
 }
}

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
 api "hoja.local/game-center-student-auth-candidate/phoneapi"
)
func TestUnifiedDOMHTTPS(t *testing.T){
 root:=os.Getenv("HOJA_SOLO_FRONT"); html:=os.Getenv("HOJA_SOLO_HTML")
 game:=os.Getenv("HOJA_SOLO_GAME")
 if !map[string]bool{"stairs":true,"shop":true,"bubble":true,"hockey":true,"dance":true}[game]{t.Fatal("invalid game")}
 if root==""||html==""{t.Fatal("missing frontend")}
 for _,scenario:=range []struct{name string;fee int;lost bool}{{"paid",3,false},{"zero",0,false},{"lost-charge",3,true}}{
 t.Run(scenario.name,func(t *testing.T){
  f:=setup(t,scenario.fee);f.w.lostCharge=scenario.lost
  f.v.Sequence++;f.v.Quotes=[]api.Quote{{GameID:game,Mode:"solo",Coins:scenario.fee}}
  if e:=f.pol.Publish(f.v,true);e!=nil{t.Fatal(e)}
  var mu sync.Mutex
  var starts,ends int
  allowed:=map[string]bool{"solo-runtime.mjs":true,"launch-driver.mjs":true,"launch-contract.mjs":true,"phone-client.mjs":true,"phone-launch-bridge.mjs":true,"phone-https-transport.mjs":true,"scoped-game-map.mjs":true,"solo-browser-journal.mjs":true,"unified-dom-https-lab.mjs":true,"center-owner.mjs":true,"center-dom.mjs":true,"game-registry.mjs":true,"phone-lobby.mjs":true,"phone-lobby-review.css":true,"engine-link/center-v05.css":true}
  h:=http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
   w.Header().Set("Cache-Control","no-store")
   if r.Method=="GET"&&r.URL.Path=="/lab"{
    http.SetCookie(w,&http.Cookie{Name:"labSession",Value:f.token,Path:"/candidate/v1/",Secure:true,HttpOnly:true,SameSite:http.SameSiteStrictMode})
    w.Header().Set("Content-Type","text/html; charset=utf-8");http.ServeFile(w,r,filepath.Join(root,"unified-dom-https-lab.html"));return
   }
   if r.Method=="GET"&&r.URL.Path=="/original.html"{w.Header().Set("Content-Type","text/html; charset=utf-8");http.ServeFile(w,r,html);return}
   n:=strings.TrimPrefix(r.URL.Path,"/")
   if r.Method=="GET"&&allowed[n]{if strings.HasSuffix(n,".css"){w.Header().Set("Content-Type","text/css")}else{w.Header().Set("Content-Type","text/javascript")};http.ServeFile(w,r,filepath.Join(root,n));return}
   if !strings.HasPrefix(r.URL.Path,"/candidate/v1/")||r.Method!="POST"{http.NotFound(w,r);return}
   cookie,e:=r.Cookie("labSession")
   if e!=nil||r.Header.Get("Origin")!="https://"+r.Host{http.Error(w,"unauthorized",403);return}
   r.Header.Set("X-Fixture-Session",cookie.Value)
   mu.Lock();defer mu.Unlock()
   if r.URL.Path=="/candidate/v1/requestStart"{starts++}
   if r.URL.Path=="/candidate/v1/reportEnd"{ends++}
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
   f.h.ServeHTTP(w,r)
   // Deterministic laboratory outcome only after actual start and end hint.
   // Production must not promote a browser hint to authoritative evidence.
   if r.URL.Path=="/candidate/v1/reportEnd"&&len(f.s.data.Records)==1{
    rec:=f.s.data.Records[0]
    if rec.Started&&((game=="stairs"&&rec.EndHint=="normal")||(game!="stairs"&&rec.EndHint=="time-limit")){
     v,e:=f.s.Finalize(p,rec.Intent.AttemptID,rec.Intent.MatchID,"normal",true)
     if e!=nil||v.Receipt==nil{t.Error("fixture finalization failed")}
    }
   }
  })
  server:=httptest.NewTLSServer(h);defer server.Close()
  cmd:=exec.Command("node",filepath.Join(root,"unified-dom-https-browser.test.mjs"),server.URL,scenario.name,game)
  out,e:=cmd.CombinedOutput();if e!=nil{t.Fatalf("browser: %v\n%s",e,out)};t.Log(string(out))
  server.Close();mu.Lock();defer mu.Unlock()
  if starts!=1||ends!=1||f.w.charges!=1||len(f.s.data.Records)!=1{t.Fatalf("unexpected lifecycle counts %d %d %d",starts,ends,f.w.charges)}
  rec:=f.s.data.Records[0];if !rec.Started||rec.State!="terminal"||rec.Receipt==nil||rec.Receipt.Status!="settled"||rec.Intent.GameID!=game{t.Fatal("missing exact terminal evidence")}
  f.balance(t,40-scenario.fee)
  old:=rec.Receipt.ReceiptID;f.reopen(t);v,e:=f.s.Settlement(p,rec.Intent.AttemptID)
  if e!=nil||v.Receipt==nil||v.Receipt.ReceiptID!=old{t.Fatal("durable settlement lost")}
  f.balance(t,40-scenario.fee)
 })
 }
}

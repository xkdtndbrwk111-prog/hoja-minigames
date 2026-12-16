// Test-only adapter, copied into an ephemeral checkout of the pinned backend.
// Actual auth methods and actual phoneapi handler; registration HTTP glue is fixture-only.
package phoneapi
import (
 "encoding/json"
 "net/http"
 "net/http/httptest"
 "os"
 "os/exec"
 "path/filepath"
 "strings"
 "testing"
 "sync"
 "time"
 auth "hoja.local/game-center-student-auth-candidate"
)
func TestFrontendRoomInterop(t *testing.T){
 script:=os.Getenv("HOJA_FRONT_INTEROP");if script==""{t.Fatal("missing script")}
 now:=func()time.Time{return time.UnixMilli(1000)}
 a,e:=auth.Open(filepath.Join(t.TempDir(),"auth.json"),true,now);if e!=nil{t.Fatal(e)}
 qr:=map[string]string{};tokens:=map[string]string{};var mu sync.Mutex
 for _,school:=range []string{"school1","school2"}{
  teacher:=auth.Teacher{Scope:auth.Scope{School:school,Class:"class1"},Verified:true}
  if e=a.SetRoster(teacher,strings.Repeat("a",64),[]auth.Student{{ID:"s1",Name:"가상학생",Number:7},{ID:"s2",Name:"가상학생",Number:12}});e!=nil{t.Fatal(e)}
  qr[school],e=a.OpenRegistration(teacher,time.Minute);if e!=nil{t.Fatal(e)}
 }
 handler:=New(func(r *http.Request)(auth.Principal,Self,error){p,x,e:=a.Authenticate(tokens[r.Header.Get("X-Fixture-Browser")]);return p,Self{x.Number,x.Name},e},&fixtureAuthority{},now)
 h:=http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  mu.Lock();defer mu.Unlock()
  c:=r.Header.Get("X-Fixture-Browser");if c!="a"&&c!="b"&&c!="z"{w.WriteHeader(403);return}
  op:=strings.TrimPrefix(r.URL.Path,"/candidate/v1/")
  if op!="bootstrap"&&op!="registrationList"&&op!="registrationConfirm"{handler.ServeHTTP(w,r);return}
  if r.Method!="POST"{w.WriteHeader(405);return}
  keys:=[]string{};if op=="registrationList"{keys=[]string{"requestId","registrationCapability"}};if op=="registrationConfirm"{keys=[]string{"requestId","selectionId","rosterRevision","confirmed"}}
  q,err:=decode(w,r,keys,keys);if err!=nil{w.WriteHeader(400);return}
  switch op {
  case "bootstrap":
   _,x,err:=a.Authenticate(tokens[c]);var me any;state:="unregistered";if err==nil{me=Self{x.Number,x.Name};state="registered"}
   write(w,200,map[string]any{"version":1,"registration":state,"serverNowMs":now().UnixMilli(),"self":me})
  case "registrationList":
   _,_,err:=a.Authenticate(tokens[c]);if err==nil{write(w,200,map[string]any{"version":1,"state":"denied","reason":"ALREADY_REGISTERED"});return}
   school:="school1";if c=="z"{school="school2"}
   if str(q,"registrationCapability")!="fixture-"+school{w.WriteHeader(403);return}
   token,rev,choices,err:=a.Begin(qr[school]);if err!=nil{w.WriteHeader(409);return};tokens[c]=token
   rows:=[]map[string]any{};for _,x:=range choices{rows=append(rows,map[string]any{"selectionId":x.SelectionID,"number":x.Number,"displayName":x.Name})}
   write(w,200,map[string]any{"version":1,"state":"ready","rosterRevision":rev,"choices":rows})
  case "registrationConfirm":
   confirmed,ok:=boolean(q,"confirmed");if !ok{w.WriteHeader(400);return}
   x,err:=a.Confirm(tokens[c],str(q,"selectionId"),str(q,"rosterRevision"),confirmed);if err!=nil{write(w,200,map[string]any{"version":1,"state":"denied","reason":"INVALID_SELECTION"});return}
   write(w,200,map[string]any{"version":1,"state":"registered","self":Self{x.Number,x.Name}})
  }
 })
 server:=httptest.NewServer(h);defer server.Close()
 cmd:=exec.Command("node",script,"rooms",server.URL)
 cmd.Env=os.Environ();out,e:=cmd.CombinedOutput();if e!=nil{t.Fatalf("frontend test: %v\n%s",e,out)};t.Log(string(out))
 server.Close();mu.Lock();defer mu.Unlock()
 // Ensure actual registration bindings, not just fixture JSON, existed.
 for _,c:=range []string{"a","b","z"}{if _,_,e:=a.Authenticate(tokens[c]);e!=nil{t.Fatal("binding not established",c)}}
 _=json.Valid // retain no extra dependency
}

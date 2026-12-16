// Test-only interoperability driver, copied into pinned coordinator package in CI.
package coordinator
import (
 "net/http"
 "net/http/httptest"
 "os"
 "os/exec"
 "testing"
 "sync"
)
func TestFrontendSoloInterop(t *testing.T){
 script:=os.Getenv("HOJA_FRONT_INTEROP");if script==""{t.Fatal("missing script")}
 for _,lost:=range []bool{false,true}{
  name:="normal";if lost{name="lost-charge"}
  t.Run(name,func(t *testing.T){
   f:=setup(t,3);f.w.lostCharge=lost
   // Predetermined trusted synthetic outcome, never derived from student reason.
   // Actual game-host evidence and admission are not part of this test.
   var finalized bool;var mu sync.Mutex
   h:=http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
    mu.Lock();defer mu.Unlock()
    r.Header.Set("X-Fixture-Session",f.token)
    f.h.ServeHTTP(w,r)
    if r.URL.Path=="/candidate/v1/reportEnd"&&!finalized{
     finalized=true
     if len(f.s.data.Records)!=1{t.Error("unexpected attempt count");return}
     rec:=f.s.data.Records[0]
     v,e:=f.s.Finalize(p,rec.Intent.AttemptID,rec.Intent.MatchID,"normal",true)
     if e!=nil||v.Receipt==nil{t.Error("trusted fixture finalization failed")}
    }
   })
   server:=httptest.NewServer(h);defer server.Close()
   cmd:=exec.Command("node",script,"solo",server.URL);cmd.Env=append(os.Environ(),"HOJA_LOST_CHARGE="+name)
   out,e:=cmd.CombinedOutput();if e!=nil{t.Fatalf("frontend test: %v\n%s",e,out)};t.Log(string(out))
   server.Close();mu.Lock();defer mu.Unlock()
   if !finalized||f.w.charges!=1{t.Fatal("not finalized or duplicate charge",f.w.charges)}
   f.balance(t,37)
  })
 }
}

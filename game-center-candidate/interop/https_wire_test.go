package main

import (
 "net/http"
 "net/http/httptest"
 "os"
 "os/exec"
 "path/filepath"
 "strings"
 "sync/atomic"
 "sync"
 "testing"
 "time"
 auth "hoja.local/game-center-student-auth-candidate"
)

// Isolated loopback TLS harness: real Go endpoint and browser cookie header,
// no Playwright API interception and no forged student HTTP request headers.
// The test-only enrollment GET exists only in this test, not in the product.
func TestFrontendActualHTTPSWire(t *testing.T){
 root:=os.Getenv("HOJA_WIRE_FRONTEND");if root==""{t.Fatal("explicit frontend source root required")}
 m:=&Main{};s,_,tokens:=registeredAdmissionFixture(t,m,"fixture-room","bubble",7,12)
 a:=&unifiedFixtureAuthority{}
 srv:=httptest.NewUnstartedServer(nil)
 origin:="https://"+srv.Listener.Addr().String()
 h,e:=newStudentPhoneEndpoint(s,a,fixtureAdmissionAuthority{map[auth.Principal]admissionGrant{}},m,origin,time.Now);if e!=nil{t.Fatal(e)}
 var deniedCalls atomic.Int32;var authorityMu sync.Mutex
 files:=map[string][]byte{}
 for _,n:=range []string{"phone-client.mjs","scoped-game-map.mjs","phone-https-transport.mjs"}{raw,e:=os.ReadFile(filepath.Join(root,n));if e!=nil{t.Fatal(e)};files[n]=raw}
 srv.Config.Handler=http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  w.Header().Set("Cache-Control","no-store");w.Header().Set("Referrer-Policy","no-referrer")
  if strings.HasPrefix(r.URL.Path,"/candidate/v1/"){authorityMu.Lock();defer authorityMu.Unlock();h.ServeHTTP(w,r);return}
  if r.Method=="GET"{
   switch r.URL.Path{
   case "/__test/a","/__test/b","/__test/anonymous":
    if r.URL.Path!="/__test/anonymous"{i:=0;if r.URL.Path=="/__test/b"{i=1};http.SetCookie(w,&http.Cookie{Name:"__Host-hoja-student",Value:tokens[i],Path:"/",Secure:true,HttpOnly:true,SameSite:http.SameSiteStrictMode})}
    w.Header().Set("Content-Type","text/html; charset=utf-8");_,_=w.Write([]byte(`<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><script type="module">import {createPhoneClient} from '/phone-client.mjs';import {createSameOriginPhoneTransport} from '/phone-https-transport.mjs';window.wire=createSameOriginPhoneTransport();window.phone=createPhoneClient({transport:window.wire,extraScopedGames:true});</script>`));return
   }
   if raw,ok:=files[strings.TrimPrefix(r.URL.Path,"/")];ok{w.Header().Set("Content-Type","text/javascript");_,_=w.Write(raw);return}
  }
  if r.Method=="POST"&&r.URL.Path=="/__test/revoke"{if e:=s.Revoke(auth.Teacher{Scope:auth.Scope{School:"school1",Class:"class1"},Verified:true},"s1");e!=nil{w.WriteHeader(500);return};w.WriteHeader(204);return}
  deniedCalls.Add(1);http.NotFound(w,r)
 })
 srv.StartTLS();defer srv.Close()
 foreign:=httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){w.Header().Set("Content-Type","text/html");_,_=w.Write([]byte("<!doctype html>foreign test origin"))}));defer foreign.Close()
 cmd:=exec.Command("node",filepath.Join(root,"interop","https-wire-browser.mjs"),srv.URL,foreign.URL)
 out,e:=cmd.CombinedOutput();if e!=nil{t.Fatal(e,string(out))};t.Log(string(out))
 authorityMu.Lock();defer authorityMu.Unlock()
 if a.calls!=2||deniedCalls.Load()!=0{t.Fatal("unauthorized request reached authority or unexpected endpoint",a.calls,deniedCalls.Load())}
}

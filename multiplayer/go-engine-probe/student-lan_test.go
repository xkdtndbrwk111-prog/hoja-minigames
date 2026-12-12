package main
import("encoding/json";"net/http";"net/http/httptest";"strings";"testing")
func TestStudentBindGuard(t *testing.T){
 if ln,e:=openStudentListener("");ln!=nil||e!=nil{t.Fatal("default must remain off")}
 for _,s:=range []string{"0.0.0.0:28862","127.0.0.1:28862","8.8.8.8:28862","[::]:28862","localhost:28862","192.168.1.2:0","192.168.1.2:80","192.168.1.2:99999","192.168.1.2:028862","192.168.1.2"}{if ln,e:=openStudentListener(s);e==nil{if ln!=nil{ln.Close()};t.Fatalf("invalid bind accepted: %s",s)}}
}
func TestStudentRouteIsolation(t *testing.T){
 h,e:=newMatchHost(2,30000);if e!=nil{t.Fatal(e)};defer h.shutdown()
 host:="192.168.1.2:28862";handler:=h.studentHandler(host)
 request:=func(method,p,body,origin,authorization,hostValue string,other map[string]string)*httptest.ResponseRecorder{
  r:=httptest.NewRequest(method,"http://"+host+p,strings.NewReader(body));r.Host=hostValue
  if origin!=""{r.Header.Set("Origin",origin)};if authorization!=""{r.Header.Set("Authorization",authorization)};for k,v:=range other{r.Header.Set(k,v)}
  w:=httptest.NewRecorder();handler.ServeHTTP(w,r);return w
 }
 for _,p:=range []string{"/teacher.html","/teacher.mjs","/teacher.css","/teacher-transport.mjs","/api/admin/setup","/api/admin/results","/api/admin/teacher-status","/multiplayer/../teacher.html","/art/%2e%2e/teacher.html","/multiplayer/%2e%2e%2fteacher.html"}{
  for _,method:=range []string{"GET","POST"}{if w:=request(method,p,"{}","","",host,nil);w.Code!=404{t.Fatalf("LAN route %s %s code %d",method,p,w.Code)}}
 }
 if w:=request("POST","/api/admin/status","{}","","Bearer "+h.admin,host,nil);w.Code!=403{t.Fatalf("admin token accepted %d",w.Code)}
 for _,p:=range []string{"/","/multiplayer/realtime-probe/match-player.mjs","/multiplayer/platform/field-diagnostics.mjs"}{if w:=request("GET",p,"","","",host,nil);w.Code!=200{t.Fatalf("student static %s %d",p,w.Code)}}
 for _,q:=range []struct{host,origin string;headers map[string]string}{{"evil.invalid","",nil},{host,"http://evil.invalid",nil},{host,"",map[string]string{"X-Forwarded-Host":"evil.invalid"}},{host,"",map[string]string{"Sec-Fetch-Site":"cross-site"}}}{if w:=request("GET","/","",""+q.origin,"",q.host,q.headers);w.Code!=403{t.Fatal("origin/host restriction failed")}}
 inv,e:=h.call("invitations","",nil);if e!=nil||!inv.OK{t.Fatal("invitation fixture")};var r struct{Classes []struct{EntryToken string}};if json.Unmarshal(inv.Body,&r)!=nil||len(r.Classes)==0{t.Fatal("invitation decode")}
 raw,_:=json.Marshal(map[string]any{"entryToken":r.Classes[0].EntryToken,"number":1,"name":"시험"})
 if w:=request("POST","/api/join",string(raw),"http://"+host,"",host,nil);w.Code!=200{t.Fatalf("student join failed %d %s",w.Code,w.Body.String())}
 // Private teacher handler remains independent and authenticated.
 rq:=httptest.NewRequest("POST","http://127.0.0.1/api/admin/status",strings.NewReader("{}"));rq.Header.Set("Authorization","Bearer "+h.admin);w:=httptest.NewRecorder();h.handler().ServeHTTP(w,rq);if w.Code!=http.StatusOK{t.Fatal("local admin unavailable")}
}

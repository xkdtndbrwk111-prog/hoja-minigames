package main
import (
 "encoding/json"
 "net/http"
 "net/http/httptest"
 "os"
 "os/exec"
 "strings"
 "testing"
 "time"
 auth "hoja.local/game-center-student-auth-candidate"
)
func TestFrontendPreparationInterop(t *testing.T){
 m,_,_,_,room:=setupPreparationControl(t,func(q controlRequest)testControlReply{
  if q.Action!="scopedSeat"{return testControlReply{"rejected",json.RawMessage(`{}`),false}}
  var v struct{Number int}
  if json.Unmarshal(q.Payload,&v)!=nil{return testControlReply{"rejected",json.RawMessage(`{}`),false}}
  id:="a";if v.Number==25{id="b"}
  raw,_:=json.Marshal(map[string]any{"id":strings.Repeat(id,48),"sessionId":strings.Repeat("5",48),"playerToken":strings.Repeat(id,48),"number":v.Number,"name":"가상","classId":"A"})
  return testControlReply{"ok",raw,false}
 })
 if e:=m.prepareStudentAdmission(room,4,"policy1",m.now().Add(time.Minute).UnixMilli(),true);e!=nil{t.Fatal(e)}
 s,_,tokens:=registeredAdmissionFixture(t,m,room,boundGame,3,25)
 a:=preparationAuthority{m,func(auth.Principal,Room)bool{return true}}
 h,e:=newStudentPhoneEndpoint(s,&unifiedFixtureAuthority{},a,m,admissionOrigin,time.Now);if e!=nil{t.Fatal(e)}
 // Loopback test transport only: translate test identities into protected
 // server-side session cookies. Real endpoint checks still execute.
 srv:=httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  if r.Method!="POST"{w.WriteHeader(405);return}
  var token string
  switch r.Header.Get("X-Fixture-Browser"){case "a":token=tokens[0];case "b":token=tokens[1];default:w.WriteHeader(403);return}
  if r.URL.Path!="/candidate/v1/getContext"&&r.URL.Path!="/candidate/v1/getAdmissionPreparation"&&r.URL.Path!="/candidate/v1/admission"{w.WriteHeader(403);return}
  q:=httptest.NewRequest("POST",admissionOrigin+r.URL.Path,r.Body);q.Header.Set("Origin",admissionOrigin);q.Header.Set("Content-Type","application/json");q.AddCookie(&http.Cookie{Name:"__Host-hoja-student",Value:token})
  h.ServeHTTP(w,q)
 }));defer srv.Close()
 c:=exec.Command("node",os.Getenv("HOJA_PREPARATION_INTEROP"),srv.URL);out,e:=c.CombinedOutput()
 if e!=nil{t.Fatal(e,string(out))};t.Log(string(out))
 if m.data.Rooms[room].StudentGate.Payment!=nil||m.data.Rooms[room].StudentGate.ChargeIntent!=nil||m.data.Rooms[room].Active{t.Fatal("lookup mutated charge or start")}
}

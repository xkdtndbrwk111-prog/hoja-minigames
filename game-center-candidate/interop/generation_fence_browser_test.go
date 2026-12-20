package main

import (
 "context"
 "net/http"
 "net/http/httptest"
 "os"
 "os/exec"
 "sync/atomic"
 "testing"
 "time"
 auth "hoja.local/game-center-student-auth-candidate"
 api "hoja.local/game-center-student-auth-candidate/phoneapi"
)

type browserFenceAuthority struct{api.Authority; calls atomic.Int64}
func(a *browserFenceAuthority)Context(p auth.Principal)(api.Context,error){
 a.calls.Add(1);b:=40;w:=time.Now().Add(time.Minute).UnixMilli();stop:=w+30000
 return api.Context{CoinBalance:&b,Available:true,PolicyRevision:"fixture",WarningAt:&w,StopAt:&stop,Quotes:[]api.Quote{{GameID:"bubble",Mode:"friends",Coins:2}}},nil
}
func TestStudentGenerationFenceChromium(t *testing.T){
 runner,path:=os.Getenv("HOJA_FENCE_BROWSER"),os.Getenv("HOJA_FENCE_TRANSPORT")
 if runner==""||path==""{t.Skip("browser fixture paths not provided")}
 module,e:=os.ReadFile(path);if e!=nil{t.Fatal(e)}
 m:=&Main{};s,_,tokens:=registeredAdmissionFixture(t,m,"fixture-room","bubble",7,12)
 a:=&browserFenceAuthority{}
 page:=`<!doctype html><meta charset="utf-8"><script type="module">
 import {createGenerationFencedPhoneTransport} from '/fixture/wire.mjs';
 const wire=createGenerationFencedPhoneTransport();
 window.fenceTest={scope:()=>wire('getRecoveryScope',{version:1}),context:()=>wire('getContext',{version:1}),createRoom:()=>wire('createRoom',{version:1,requestId:'stale-doc',gameId:'bubble',capacity:2})};
 </script>`
 var h http.Handler;ready:=make(chan struct{});var rotated atomic.Int64
 cookie:=func(w http.ResponseWriter,token string){http.SetCookie(w,&http.Cookie{Name:"__Host-hoja-student",Value:token,Path:"/",Secure:true,HttpOnly:true,SameSite:http.SameSiteStrictMode})}
 srv:=httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  <-ready
  switch r.URL.Path{
  case "/fixture/wire.mjs":w.Header().Set("Content-Type","text/javascript");_,_=w.Write(module)
  case "/fixture/seat":cookie(w,tokens[0]);w.Header().Set("Content-Type","text/html; charset=utf-8");_,_=w.Write([]byte(page))
  case "/fixture/doc":w.Header().Set("Content-Type","text/html; charset=utf-8");_,_=w.Write([]byte(page))
  case "/fixture/rotate":
   if r.Method!="POST"||!rotated.CompareAndSwap(0,1){w.WriteHeader(400);return}
   teacher:=auth.Teacher{Scope:auth.Scope{School:"school1",Class:"class1"},Verified:true}
   if e:=s.Revoke(teacher,"s1");e!=nil{w.WriteHeader(500);return}
   qr,e:=s.OpenRegistration(teacher,time.Minute);if e!=nil{w.WriteHeader(500);return}
   newToken,revision,choices,e:=s.Begin(qr);if e!=nil{w.WriteHeader(500);return}
   var pick string;for _,c:=range choices{if c.Number==7{pick=c.SelectionID}}
   if _,e=s.Confirm(newToken,pick,revision,true);e!=nil{w.WriteHeader(500);return}
   cookie(w,newToken);w.WriteHeader(204)
  default:h.ServeHTTP(w,r)
  }
 }));defer srv.Close()
 h,_,e=newFencedStudentPhoneEndpointParts(s,a,fixtureAdmissionAuthority{map[auth.Principal]admissionGrant{}},m,srv.URL,time.Now)
 close(ready);if e!=nil{t.Fatal(e)}
 ctx,cancel:=context.WithTimeout(context.Background(),90*time.Second);defer cancel()
 cmd:=exec.CommandContext(ctx,"node",runner,srv.URL);out,e:=cmd.CombinedOutput();if e!=nil{t.Fatal(e,string(out))};t.Log(string(out))
 if rotated.Load()!=1||a.calls.Load()!=2{t.Fatal("unexpected registration/context calls",rotated.Load(),a.calls.Load())}
}

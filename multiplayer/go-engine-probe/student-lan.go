package main

import (
 "errors"
 "net"
 "net/http"
 "net/netip"
 "path"
 "strconv"
 "strings"
)

// Explicit private-interface listener, off by default. Never bind the admin API to LAN.
// Candidate-only cleartext HTTP/WS for a trusted, isolated classroom test network.
func openStudentListener(bind string) (net.Listener,error) {
 if bind=="" {return nil,nil}
 host,port,err:=net.SplitHostPort(bind)
 if err!=nil{return nil,errors.New("invalid student bind")}
 ip,err:=netip.ParseAddr(host)
 n,e:=strconv.Atoi(port)
 if err!=nil||!ip.Is4()||!ip.IsPrivate()||e!=nil||n<1024||n>65535||strconv.Itoa(n)!=port{return nil,errors.New("student bind requires exact RFC1918 IPv4 and port 1024-65535")}
 // net.Listen rejects addresses not assigned to this device; never fall back to wildcard.
 return net.Listen("tcp4",net.JoinHostPort(ip.String(),port))
}

func studentRoute(method,p string)bool{
 if p==""||p[0]!='/'||p!=path.Clean(p)||strings.Contains(p,"\\"){return false}
 if method=="POST"{switch p{case "/api/invitation","/api/join","/api/self","/api/correct":return true};return false}
 if method!="GET"{return false}
 switch p{case "/","/index.html","/match","/api/config","/src/shared/bubble-rules.mjs","/shared/audio-config.mjs":return true}
 // These directories are copied from the explicit client asset list by pack-web.mjs.
 // Existing embedded fs rejects unknown files and directory indexes.
 return strings.HasPrefix(p,"/multiplayer/")||strings.HasPrefix(p,"/art/")
}

func(h *matchHost) studentHandler(host string)http.Handler {
 inner:=h.handler()
 return http.HandlerFunc(func(rw http.ResponseWriter,r *http.Request){
  // Diagnostic only: record the outcome of each student request (pool display polling excluded).
  w:=&diagWriter{ResponseWriter:rw}
  if !strings.HasPrefix(r.URL.Path,"/pool/"){defer func(){class:=diagPathClass(r.URL.Path);if class!="asset"||w.status!=200&&w.status!=304{diag("http %s %s status=%d from=%s",r.Method,class,w.status,diagPrefix(r.RemoteAddr))}}()}
  // Do not accept arbitrary Host, forwarded headers, cross-origin requests, or admin credentials.
  w.Header().Set("Cache-Control","no-store");w.Header().Set("X-Content-Type-Options","nosniff");w.Header().Set("Referrer-Policy","no-referrer")
  if r.Host!=host||r.Header.Get("Authorization")!=""||r.Header.Get("Forwarded")!=""||r.Header.Get("X-Forwarded-Host")!=""||r.Header.Get("X-Forwarded-Proto")!=""||r.Header.Get("Sec-Fetch-Site")=="cross-site"||(r.Header.Get("Origin")!=""&&!sameOrigin(r)){http.Error(w,"forbidden",403);return}
  if h.pool!=nil&&r.URL.Path=="/pool/v1/display"{h.servePoolDisplay(w,r);return}
  if h.pool!=nil&&(r.URL.Path=="/pool/v1/hello"||r.URL.Path=="/pool/v1/prove"){h.pool.serve(w,r);return}
  if !studentRoute(r.Method,r.URL.Path){http.NotFound(w,r);return}
  inner.ServeHTTP(w,r)
 })
}

package main
import("errors";"crypto/hmac";"crypto/sha256";"encoding/hex";"encoding/json";"io";"net/http";"time")
// Separate read-only protocol, purpose-separated MAC, no teacher credentials or pupil identifiers.
// Cleartext aggregate payload is intentionally non-confidential; dedicated TLS display listener lives on P5.
var errPoolDisplay=errors.New("display unavailable")
type displayRequest struct{ID string `json:"id"`;Boot string `json:"boot"`;Nonce string `json:"nonce"`;ExpiresAt int64 `json:"expiresAt"`;MAC string `json:"mac"`}
func displayMAC(key []byte,items ...any)[]byte{raw,_:=json.Marshal(items);mac:=hmac.New(sha256.New,key);mac.Write(raw);return mac.Sum(nil)}
func(h *matchHost) servePoolDisplay(w http.ResponseWriter,r *http.Request){
 serveAuthenticatedPoolDisplay(h.pool,func()(json.RawMessage,error){r,e:=h.call("poolDisplay","",nil);if e!=nil||!r.OK{return nil,errPoolDisplay};return r.Body,nil},w,r)
}
func serveAuthenticatedPoolDisplay(p *poolDiscovery,read func()(json.RawMessage,error),w http.ResponseWriter,r *http.Request){
 if r.Method!="POST"||r.Header.Get("Origin")!=""||r.URL.RawQuery!=""{http.Error(w,"forbidden",403);return}
 var q displayRequest;d:=json.NewDecoder(http.MaxBytesReader(w,r.Body,2048));d.DisallowUnknownFields()
 if d.Decode(&q)!=nil||d.Decode(new(any))!=io.EOF||q.ID!=p.ident.ID||q.Boot!=p.ident.Boot||!safeSessionID.MatchString(q.Nonce){http.Error(w,"forbidden",403);return}
 proof,e:=hex.DecodeString(q.MAC);if e!=nil||!hmac.Equal(proof,displayMAC(p.key,"hoja-display-request-v1",q.ID,q.Boot,q.Nonce,q.ExpiresAt)){http.Error(w,"forbidden",403);return}
 p.mu.Lock();now:=time.Now();if now.Sub(p.window)>=time.Second{p.window=now;p.requests=0};p.requests++
 for nonce,end:=range p.seen{if end<=now.UnixMilli(){delete(p.seen,nonce)}}
 if p.requests>16||len(p.seen)>=256||q.ExpiresAt<=now.UnixMilli()||q.ExpiresAt>now.UnixMilli()+10000||p.seen[q.Nonce]!=0{p.mu.Unlock();http.Error(w,"stale or limited",409);return}
 p.seen[q.Nonce]=q.ExpiresAt;p.mu.Unlock()
 payload,e:=read();if e!=nil||len(payload)==0||len(payload)>32768{http.Error(w,"display unavailable",503);return}
 sum:=sha256.Sum256(payload);sig:=displayMAC(p.key,"hoja-display-response-v1",q.ID,q.Boot,q.Nonce,q.ExpiresAt,hex.EncodeToString(sum[:]))
 jsonReply(w,200,map[string]string{"payload":string(payload),"mac":hex.EncodeToString(sig)})
}

package main
import(
 "crypto/hmac"
 "crypto/sha256"
 "encoding/base64"
 "encoding/hex"
 "encoding/json"
 "errors"
 "io"
 "net"
 "net/http"
 "os"
 "regexp"
 "strconv"
 "sync"
 "time"
)
type poolEndpoint struct{IP string `json:"ip"`;Port int `json:"port"`}
type poolIdentity struct{ID string `json:"id"`;Boot string `json:"boot"`;Build string `json:"build"`;Network string `json:"network"`;Endpoint poolEndpoint `json:"endpoint"`}
type poolChallenge struct{poolIdentity;Nonce string `json:"nonce"`;ExpiresAt int64 `json:"expiresAt"`}
type poolDiscovery struct{ident poolIdentity;key []byte;mu sync.Mutex;seen map[string]int64;window time.Time;requests int}
var poolID=regexp.MustCompile("^[a-zA-Z0-9_-]{1,80}$")
func openPoolDiscovery(file,boot string,ln net.Listener)(*poolDiscovery,error){
 if file==""{return nil,nil};if ln==nil{return nil,errors.New("pool requires private student listener")}
 b,e:=os.ReadFile(file);if e!=nil||len(b)>4096{return nil,errors.New("pool config unavailable")}
 var c struct{ID string `json:"id"`;Network string `json:"network"`;Secret string `json:"secret"`}
 if json.Unmarshal(b,&c)!=nil||!poolID.MatchString(c.ID)||!poolID.MatchString(c.Network)||!safeSessionID.MatchString(boot){return nil,errors.New("invalid pool config")}
 key,e:=base64.StdEncoding.DecodeString(c.Secret);if e!=nil||len(key)!=32{return nil,errors.New("invalid pool key")}
 ip,p,e:=net.SplitHostPort(ln.Addr().String());if e!=nil{return nil,e};port,e:=strconv.Atoi(p);if e!=nil{return nil,e}
 build:=sha256.Sum256(hostBundle);return &poolDiscovery{ident:poolIdentity{c.ID,boot,hex.EncodeToString(build[:]),c.Network,poolEndpoint{ip,port}},key:key,seen:map[string]int64{}},nil
}
func(p *poolDiscovery)serve(w http.ResponseWriter,r *http.Request){
 // The surrounding student handler already verifies Host and rejects forwarding/cross-site.
 if r.Header.Get("Origin")!=""{http.Error(w,"forbidden",403);return}
 p.mu.Lock();defer p.mu.Unlock();now:=time.Now()
 if now.Sub(p.window)>=time.Second{p.window=now;p.requests=0};p.requests++
 if p.requests>16{http.Error(w,"rate limited",429);return}
 for nonce,end:=range p.seen{if end<=now.UnixMilli(){delete(p.seen,nonce)}}
 if r.Method=="GET"&&r.URL.Path=="/pool/v1/hello"{jsonReply(w,200,p.ident);return}
 if r.Method!="POST"||r.URL.Path!="/pool/v1/prove"{http.NotFound(w,r);return}
 var c poolChallenge
 dec:=json.NewDecoder(http.MaxBytesReader(w,r.Body,4096));dec.DisallowUnknownFields()
 if dec.Decode(&c)!=nil||dec.Decode(new(any))!=io.EOF||c.poolIdentity!=p.ident||!safeSessionID.MatchString(c.Nonce)||c.ExpiresAt<=now.UnixMilli()||c.ExpiresAt>now.UnixMilli()+10000||len(p.seen)>=256{http.Error(w,"invalid challenge",400);return}
 if _,ok:=p.seen[c.Nonce];ok{http.Error(w,"replayed",409);return}
 p.seen[c.Nonce]=c.ExpiresAt
 v:=p.ident
 raw,_:=json.Marshal([]any{"hoja-pool-discovery-v1",v.ID,c.Nonce,c.ExpiresAt,v.Endpoint.IP,v.Endpoint.Port,v.Boot,v.Build,v.Network})
 mac:=hmac.New(sha256.New,p.key);mac.Write(raw)
 jsonReply(w,200,map[string]string{"id":v.ID,"proof":hex.EncodeToString(mac.Sum(nil))})
}

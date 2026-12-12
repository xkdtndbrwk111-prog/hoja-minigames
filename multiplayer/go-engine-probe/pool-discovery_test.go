package main
import("bytes";"crypto/hmac";"crypto/sha256";"encoding/hex";"encoding/json";"net/http/httptest";"strings";"testing";"time")
func TestPoolProofAndReplay(t *testing.T){
 key:=bytes.Repeat([]byte{7},32);id:=poolIdentity{"s25",strings.Repeat("b",48),"build","test",poolEndpoint{"192.168.1.2",28862}};p:=&poolDiscovery{ident:id,key:key,seen:map[string]int64{}}
 c:=poolChallenge{id,strings.Repeat("c",48),time.Now().Add(5*time.Second).UnixMilli()};raw,_:=json.Marshal(c)
 req:=func(method,path string,data []byte)*httptest.ResponseRecorder{r:=httptest.NewRequest(method,"http://192.168.1.2:28862"+path,bytes.NewReader(data));w:=httptest.NewRecorder();p.serve(w,r);return w}
 if w:=req("GET","/pool/v1/hello",nil);w.Code!=200{t.Fatal("hello")}
 w:=req("POST","/pool/v1/prove",raw);if w.Code!=200{t.Fatalf("proof %d %s",w.Code,w.Body.String())}
 var got map[string]string;json.Unmarshal(w.Body.Bytes(),&got);msg,_:=json.Marshal([]any{"hoja-pool-discovery-v1",id.ID,c.Nonce,c.ExpiresAt,id.Endpoint.IP,id.Endpoint.Port,id.Boot,id.Build,id.Network});m:=hmac.New(sha256.New,key);m.Write(msg);if got["proof"]!=hex.EncodeToString(m.Sum(nil)){t.Fatal("P2 proof mismatch")}
 if w=req("POST","/pool/v1/prove",raw);w.Code!=409{t.Fatal("replay accepted")}
 c.Nonce=strings.Repeat("d",48);c.ExpiresAt=time.Now().Add(-time.Second).UnixMilli();raw,_=json.Marshal(c);if w=req("POST","/pool/v1/prove",raw);w.Code!=400{t.Fatal("expired accepted")}
}
func TestReservationSetupReceipt(t *testing.T){
 h,e:=newMatchHost(3,30000);if e!=nil{t.Fatal(e)};defer h.shutdown()
 status:=func()map[string]any{r,e:=h.call("teacherStatus","",nil);if e!=nil||!r.OK{t.Fatal("status",e)};var s map[string]any;json.Unmarshal(r.Body,&s);return s}
 prior:=status()["sessionId"].(string);id:=strings.Repeat("a",48)
 raw,_:=json.Marshal(map[string]any{"reservationId":id,"sessionId":prior,"mode":"individual","classes":[]map[string]any{{"label":"시험","capacity":2}},"durationMs":10000,"expected":2})
 a,e:=h.call("setup","",raw);if e!=nil||!a.OK{t.Fatal("setup",e,a.Error)}
 b,e:=h.call("setup","",raw);if e!=nil||!b.OK||!bytes.Equal(a.Body,b.Body){t.Fatal("retry created different receipt")}
 var receipt map[string]any;json.Unmarshal(a.Body,&receipt);if receipt["sessionId"]==prior||receipt["hostBoot"]!=h.boot||receipt["reservationId"]!=id{t.Fatal("receipt")}
 d:=sha256.Sum256(raw);if receipt["setupDigest"]!=hex.EncodeToString(d[:]){t.Fatal("digest")}
 s:=status();r:=s["reservation"].(map[string]any);if r["setupDigest"]!=receipt["setupDigest"]||s["sessionId"]!=receipt["sessionId"]{t.Fatal("status reconciliation")}
 changed:=append([]byte(" "),raw...);v,e:=h.call("setup","",changed);if e!=nil||v.OK{t.Fatal("changed raw request accepted")}
}

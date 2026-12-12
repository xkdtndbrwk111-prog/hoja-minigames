package main
import("bytes";"encoding/hex";"encoding/json";"net/http/httptest";"strings";"testing";"time";"crypto/sha256";"crypto/hmac")
func TestPoolDisplayIsolation(t *testing.T){
 h,e:=newMatchHost(3,30000);if e!=nil{t.Fatal(e)};defer h.shutdown()
 key:=bytes.Repeat([]byte{7},32);h.pool=&poolDiscovery{ident:poolIdentity{ID:"game",Boot:h.boot},key:key,seen:map[string]int64{}}
 status,_:=h.call("teacherStatus","",nil);var s map[string]any;json.Unmarshal(status.Body,&s)
 raw,_:=json.Marshal(map[string]any{"reservationId":strings.Repeat("a",48),"sessionId":s["sessionId"],"mode":"individual","classes":[]map[string]any{{"label":"private-class","capacity":2,"roster":[]map[string]any{{"number":1,"name":"가상가"},{"number":2,"name":"가상나"}}}},"durationMs":30000,"expected":2})
 v,e:=h.call("setup","",raw);if e!=nil||!v.OK{t.Fatal("setup")}
 q:=displayRequest{ID:"game",Boot:h.boot,Nonce:strings.Repeat("c",48),ExpiresAt:time.Now().Add(5*time.Second).UnixMilli(),MAC:"bad"}
 req:=func(q displayRequest)*httptest.ResponseRecorder{b,_:=json.Marshal(q);r:=httptest.NewRequest("POST","http://192.168.1.2:28862/pool/v1/display",bytes.NewReader(b));w:=httptest.NewRecorder();h.servePoolDisplay(w,r);return w}
 if w:=req(q);w.Code!=403{t.Fatal("bad signature")}
 q.MAC=hex.EncodeToString(displayMAC(key,"hoja-display-request-v1",q.ID,q.Boot,q.Nonce,q.ExpiresAt))
 w:=req(q);if w.Code!=200{t.Fatalf("display %d %s",w.Code,w.Body.String())};var out map[string]string;json.Unmarshal(w.Body.Bytes(),&out);if strings.Contains(out["payload"],"private-class")||strings.Contains(out["payload"],"가상")||strings.Contains(out["payload"],"playerToken"){t.Fatal("private data")}
 sum:=sha256.Sum256([]byte(out["payload"]));mac,_:=hex.DecodeString(out["mac"]);if !hmac.Equal(mac,displayMAC(key,"hoja-display-response-v1",q.ID,q.Boot,q.Nonce,q.ExpiresAt,hex.EncodeToString(sum[:]))){t.Fatal("response auth")}
 if w=req(q);w.Code!=409{t.Fatal("replay accepted")}
}

package main
import("bytes";"encoding/json";"net/http";"net/http/httptest";"testing")
func TestHockeyLinkedRosterCandidate(t *testing.T){
 rows,e:=decodeHockeyRoster(json.RawMessage(`[{"number":25,"name":"가상학생"},{"number":3,"name":"가상학생"}]`),2);if e!=nil||rows[0].Number!=3{t.Fatal("roster",e)}
 for _,raw:=range []string{`null`,`[]`,`[{"number":3,"name":"A"},{"number":3,"name":"B"}]`,`[{"number":3,"name":"A"},{"number":25,"name":""}]`}{if _,e=decodeHockeyRoster(json.RawMessage(raw),2);e==nil{t.Fatal("accepted invalid roster")}}
 c,e:=newHockeyClassWithRoster(2,t.TempDir(),"5학년 4반",rows);if e!=nil{t.Fatal(e)};defer c.shutdown()
 srv:=httptest.NewServer(c.handler());defer srv.Close()
 post:=func(path string,body any,want int)json.RawMessage{b,_:=json.Marshal(body);r,e:=http.Post(srv.URL+path,"application/json",bytes.NewReader(b));if e!=nil{t.Fatal(e)};defer r.Body.Close();if r.StatusCode!=want{t.Fatalf("%s: status %d",path,r.StatusCode)};var out json.RawMessage;if json.NewDecoder(r.Body).Decode(&out)!=nil{t.Fatal("bad response")};return out}
 var inv struct{Linked bool;ClassLabel string;Numbers []hockeyRosterSeat}
 if json.Unmarshal(post("/api/invitation",map[string]any{"entryToken":c.entry},200),&inv)!=nil||!inv.Linked||inv.ClassLabel!="5학년 4반"||len(inv.Numbers)!=2||inv.Numbers[0]!=rows[0]||inv.Numbers[1]!=rows[1]{t.Fatal("linked invitation invalid")}
 post("/api/join",map[string]any{"entryToken":c.entry,"number":1,"name":"위조"},400)
 for _,p:=range rows{var got struct{Number int;Name,ClassLabel,Color,ID,PlayerToken,SessionID string};if json.Unmarshal(post("/api/join",map[string]any{"entryToken":c.entry,"number":p.Number,"name":"위조"},200),&got)!=nil||got.Number!=p.Number||got.Name!=p.Name||got.ClassLabel!=inv.ClassLabel||got.Color!="#3779ca"{t.Fatal("wrong identity")};var self struct{Name string;Number int;Linked bool};if json.Unmarshal(post("/api/self",map[string]any{"sessionId":got.SessionID,"playerToken":got.PlayerToken},200),&self)!=nil||self.Name!=p.Name||self.Number!=p.Number||!self.Linked{t.Fatal("reconnect identity")}}
 post("/api/join",map[string]any{"entryToken":c.entry,"number":3,"name":"중복"},400)
 m:=hockeyClassManifest{Schema:1,ClassSessionID:c.id,Duels:[]hockeyClassBinding{{SessionID:c.duels[0].session,Numbers:[2]int{3,25},PlayerIDs:[2]string{hostToken(),hostToken()}}}};if !validHockeyManifest(m){t.Fatal("sparse ledger rejected")};m.Duels[0].Numbers=[2]int{25,3};if validHockeyManifest(m){t.Fatal("invalid binding accepted")}
}

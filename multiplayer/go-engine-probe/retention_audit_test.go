package main
import("testing";"os";"encoding/json";"strings";"path/filepath";"bytes")
func TestHostRetentionAuditReadOnly(t *testing.T){
 rd,cd:=t.TempDir(),t.TempDir();for _,d:=range []string{rd,cd}{if e:=os.Chmod(d,0700);e!=nil{t.Fatal(e)}};s,e:=openResultStore(rd);if e!=nil{t.Fatal(e)}
 if e=s.save(completedRound{strings.Repeat("a",48),json.RawMessage(`{"round":1,"reason":"time","winner":null,"rows":[{"name":"SYNTHETIC-PRIVATE"},{"name":"OTHER"}]}`)});e!=nil{t.Fatal(e)}
 rows,e:=s.list();if e!=nil||len(rows)!=1{t.Fatal("fixture")}
 r:=rows[0];before,e:=os.ReadFile(filepath.Join(rd,r.ResultID+".json"));if e!=nil{t.Fatal(e)}
 c,e:=openControlReceipts(cd);if e!=nil{t.Fatal(e)}
 c.records[strings.Repeat("b",48)]=controlReceipt{Schema:1,CommandID:strings.Repeat("b",48),Action:"setup",ReservationID:strings.Repeat("c",48),PayloadSHA256:strings.Repeat("d",64),HostBoot:strings.Repeat("e",48),Status:"pending"}
 if e=c.persist();e!=nil{t.Fatal(e)}
 v,e:=inspectHostRetention("puzzle-bubble",rd,cd);if e!=nil||v.LocalReviewReady||v.DeletionAuthorized||v.Unacknowledged!=1||v.PendingCommands!=1{t.Fatal(v,e)}
 if e=s.ack(r.ResultID,r.Digest);e!=nil{t.Fatal(e)}
 x:=c.records[strings.Repeat("b",48)];x.Status="ok";x.Payload=json.RawMessage(`{} `);c.records[x.CommandID]=x;if e=c.persist();e!=nil{t.Fatal(e)}
 v,e=inspectHostRetention("puzzle-bubble",rd,cd);if e!=nil||!v.LocalReviewReady||v.DeletionAuthorized{t.Fatal(v,e)}
 b,_:=json.Marshal(v);if bytes.Contains(b,[]byte("SYNTHETIC-PRIVATE"))||bytes.Contains(b,[]byte(r.ResultID)){t.Fatal("private data leak")}
 after,_:=os.ReadFile(filepath.Join(rd,r.ResultID+".json"));if !bytes.Equal(before,after){t.Fatal("audit changed result")}
 if e=os.WriteFile(filepath.Join(rd,"unexpected"),[]byte("x"),0600);e!=nil{t.Fatal(e)}
 v,e=inspectHostRetention("puzzle-bubble",rd,cd);if e!=nil||v.LocalReviewReady||v.UnknownFiles!=1{t.Fatal(v,e)}
}
func TestHostRetentionIncompleteHockeyNoWrite(t *testing.T){
 rd,cd:=t.TempDir(),t.TempDir();for _,d:=range []string{rd,cd}{if e:=os.Chmod(d,0700);e!=nil{t.Fatal(e)}};s,e:=openGameResultStore(rd,"air-hockey");if e!=nil{t.Fatal(e)}
 id:=strings.Repeat("a",48);m:=hockeyClassManifest{Schema:1,ClassSessionID:id,Duels:[]hockeyClassBinding{{strings.Repeat("b",48),[2]int{1,2},[2]string{strings.Repeat("c",48),strings.Repeat("d",48)}}}}
 l,e:=createHockeyClassLedger(s,m);if e!=nil{t.Fatal(e)}
 v,e:=inspectHostRetention("air-hockey",rd,cd);if e!=nil||v.LocalReviewReady||v.IncompleteClasses!=1{t.Fatal(v,e)}
 if _,e=os.Stat(filepath.Join(rd,l.name("result")));!os.IsNotExist(e){t.Fatal("audit created aggregate")}
 d:=m.Duels[0]
 rows:=[]any{}
 for i:=0;i<2;i++{score,outcome:=0,"loss";if i==0{score,outcome=5,"win"};rows=append(rows,map[string]any{"id":d.PlayerIDs[i],"classId":"A","number":d.Numbers[i],"side":i,"character":"HOJA","score":score,"outcome":outcome,"smash":0,"special":0})}
 raw,_:=json.Marshal(map[string]any{"schema":2,"gameId":"air-hockey","round":1,"mode":"duel","reason":"score-5","decision":"final","stage":"basic","profile":map[string]int{"w":1440,"h":760},"winnerId":d.PlayerIDs[0],"durationTicks":500,"bestRally":2,"pauses":0,"rewards":map[string]bool{"hallOfFame":false,"coins":false},"rows":rows})
 if e=s.save(completedRound{d.SessionID,raw});e!=nil{t.Fatal(e)}
 v,e=inspectHostRetention("air-hockey",rd,cd);if e!=nil||v.LocalReviewReady||v.IncompleteClasses!=1{t.Fatal(v,e)}
 if _,e=os.Stat(filepath.Join(rd,l.name("result")));!os.IsNotExist(e){t.Fatal("audit must not materialize completed aggregate")}
 pr,e:=l.collect();if e!=nil||pr.Record==nil{t.Fatal("normal collect",e)}
 v,e=inspectHostRetention("air-hockey",rd,cd);if e!=nil||v.UnacknowledgedClasses!=1||v.LocalReviewReady{t.Fatal(v,e)}
 if e=l.ack(pr.Record.ResultID,pr.Record.Digest);e!=nil{t.Fatal(e)}
 c,e:=openControlReceipts(cd);if e!=nil{t.Fatal(e)};if e=c.persist();e!=nil{t.Fatal(e)}
 v,e=inspectHostRetention("air-hockey",rd,cd);if e!=nil||!v.LocalReviewReady||v.DeletionAuthorized{t.Fatal(v,e)}
 if e=os.Remove(filepath.Join(rd,d.SessionID+"-1.ack"));e!=nil{t.Fatal(e)}
 v,e=inspectHostRetention("air-hockey",rd,cd);if e!=nil||v.LocalReviewReady||v.InvalidRecords!=1{t.Fatal("class ack without constituent ack",v,e)}
}

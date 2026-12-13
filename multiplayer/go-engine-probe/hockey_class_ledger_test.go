package main
import("encoding/json";"fmt";"testing";"os";"path/filepath")
func TestHockeyClassDurableAggregate(t *testing.T){
 s,e:=openGameResultStore(t.TempDir(),"air-hockey");if e!=nil{t.Fatal(e)}
 id:=func(n int)string{return fmt.Sprintf("%048x",n)}
 manifest:=hockeyClassManifest{Schema:1,ClassSessionID:id(1),Duels:[]hockeyClassBinding{{id(2),[2]int{1,2},[2]string{id(10),id(11)}},{id(3),[2]int{3,4},[2]string{id(12),id(13)}}}}
 l,e:=createHockeyClassLedger(s,manifest);if e!=nil{t.Fatal(e)}
 save:=func(d hockeyClassBinding,pending bool){
  winner:=any(d.PlayerIDs[0]);decision,reason,outcomes:="final","score-5",[]string{"win","loss"};if pending{winner=nil;decision,reason,outcomes="pending","disconnect-timeout",[]string{"undecided","undecided"}}
  rows:=[]any{};for i:=0;i<2;i++{score:=0;if i==0&&!pending{score=5};rows=append(rows,map[string]any{"id":d.PlayerIDs[i],"classId":"A","number":d.Numbers[i],"side":i,"character":"HOJA","score":score,"outcome":outcomes[i],"smash":0,"special":0})}
  raw,_:=json.Marshal(map[string]any{"schema":2,"gameId":"air-hockey","round":1,"mode":"duel","reason":reason,"decision":decision,"stage":"basic","profile":map[string]int{"w":1440,"h":760},"winnerId":winner,"durationTicks":500,"bestRally":2,"pauses":0,"rewards":map[string]bool{"hallOfFame":false,"coins":false},"rows":rows})
  if e:=s.save(completedRound{d.SessionID,raw});e!=nil{t.Fatal(e)}
 }
 save(manifest.Duels[0],false)
 p,e:=l.collect();if e!=nil||p.Completed!=1||p.Record!=nil||len(p.Missing)!=1||p.Missing[0]!=2{t.Fatal(p,e)}
 if l.ack(id(1)+"-1","bad")==nil{t.Fatal("incomplete class acknowledged")}
 l,e=openHockeyClassLedger(s,id(1));if e!=nil{t.Fatal(e)}
 save(manifest.Duels[1],true)
 p,e=l.collect();if e!=nil||p.Record==nil||p.Completed!=2||p.Acked{t.Fatal(p,e)}
 var v hockeyClassOutcome;if json.Unmarshal(p.Record.Result,&v)!=nil||len(v.Rows)!=4||len(v.Matches)!=2||v.Matches[0].SessionID!=id(2){t.Fatal("wrong class aggregate")}
 digest:=p.Record.Digest
 if l.ack(p.Record.ResultID,"bad")==nil{t.Fatal("wrong digest accepted")}
 if e=l.ack(p.Record.ResultID,digest);e!=nil{t.Fatal(e)}
 l,e=openHockeyClassLedger(s,id(1));if e!=nil{t.Fatal(e)}
 p,e=l.collect();if e!=nil||!p.Acked||p.Record.Digest!=digest{t.Fatal(p,e)}
 records,e:=s.list();if e!=nil||len(records)!=2||!records[0].Acked||!records[1].Acked{t.Fatal(records,e)}
 // Corrupt immutable aggregate: fail closed instead of silently overwriting.
 if e=os.WriteFile(filepath.Join(s.dir,l.name("result")),[]byte("{}"),0600);e!=nil{t.Fatal(e)}
 if _,e=l.collect();e==nil{t.Fatal("tampered aggregate accepted")}
}

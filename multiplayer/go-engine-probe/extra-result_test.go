package main
import("encoding/json";"strings";"testing")
func TestExtraResultValidationAndStorage(t *testing.T){
 const valid=`{"schema":2,"gameId":"fish-bread","round":1,"mode":"coop","reason":"cooperative-complete","rows":[{"id":"x","classId":"A","number":1},{"id":"y","classId":"A","number":2}],"metrics":{"earned":100,"served":1,"lost":0,"combo":1}}`
 dir:=t.TempDir();s,e:=openGameResultStore(dir,"fish-bread");if e!=nil{t.Fatal(e)};c:=completedRound{strings.Repeat("a",48),json.RawMessage(valid)};if e=s.save(c);e!=nil{t.Fatal(e)};if e=s.save(c);e!=nil{t.Fatal(e)};rs,e:=s.list();if e!=nil||len(rs)!=1||rs[0].GameID!="fish-bread"{t.Fatal("wrong outcome",e)};if e=s.ack(rs[0].ResultID,rs[0].Digest);e!=nil{t.Fatal(e)}
 r,e:=openGameResultStore(dir,"fish-bread");if e!=nil{t.Fatal(e)};rr,e:=r.list();if e!=nil||len(rr)!=1||!rr[0].Acked{t.Fatal("no durable ACK")}
 for _,bad:=range []string{strings.Replace(valid,`"number":2`,`"number":1`,1),strings.Replace(valid,`"number":2`,`"number":2,"score":100`,1),strings.Replace(valid,`"earned":100`,`"earned":-1`,1),strings.Replace(valid,`"earned":100`,`"earned":null`,1),strings.Replace(valid,`"gameId":"fish-bread"`,`"gameId":"dance"`,1)}{if validateExtraResult("fish-bread",json.RawMessage(bad))==nil{t.Fatal("accepted invalid cooperative outcome")}}
}

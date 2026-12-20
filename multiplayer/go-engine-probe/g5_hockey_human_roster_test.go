package main

import (
 "encoding/json"
 "testing"
)

// The signed class setup's linked roster must remain human-only until an explicit
// bot identity and result contract is added. A missing human cannot be padded with
// an invented student record. These are the current supported boundaries.
func TestG5HockeyHumanRosterBoundary(t *testing.T) {
 var roster []hockeyRosterSeat
 for i:=1;i<=22;i++ { roster=append(roster,hockeyRosterSeat{Number:2*i-1,Name:"T"}) }
 raw21,_:=json.Marshal(roster[:21])
 if _,err:=decodeHockeyRoster(raw21,22);err==nil {t.Fatal("accepted 21 records for 22-seat human class")}
 // An explicit bot flag is not currently part of the linked student schema.
 rawBot,_:=json.Marshal([]map[string]any{{"number":1,"name":"T"},{"number":3,"name":"Bot","bot":true}})
 if _,err:=decodeHockeyRoster(rawBot,2);err==nil {t.Fatal("accepted unknown bot field in human roster")}
 raw22,_:=json.Marshal(roster)
 linked,err:=decodeHockeyRoster(raw22,22)
 if err!=nil {t.Fatal(err)}
 c,err:=newHockeyClassWithRoster(22,t.TempDir(),"1반",linked,true)
 if err!=nil {t.Fatal(err)}
 defer c.shutdown()
 if len(c.duels)!=11||len(c.byNumber)!=22||len(c.bySession)!=11 {t.Fatal("wrong 22-human class topology")}
 for i,d:=range c.duels {
  first,second:=4*i+1,4*i+3
  if d.numbers!=[2]int{first,second}||c.byNumber[first]!=d||c.byNumber[second]!=d {t.Fatal("incorrect linked human pair")}
 }
}

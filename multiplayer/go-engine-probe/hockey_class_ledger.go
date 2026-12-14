package main

import (
 "bytes"
 "encoding/json"
 "errors"
 "io/fs"
 "os"
 "path/filepath"
)

// Immutable class membership, recorded BEFORE any duel starts.
// Never persist join grants, student credentials or names here.
type hockeyClassBinding struct {
 SessionID string `json:"sessionId"`
 Numbers [2]int `json:"numbers"`
 PlayerIDs [2]string `json:"playerIds"`
}
type hockeyClassManifest struct {
 Schema int `json:"schema"`
 ClassSessionID string `json:"classSessionId"`
 Duels []hockeyClassBinding `json:"duels"`
}
type hockeyClassLedger struct{store *resultStore;manifest hockeyClassManifest}
type hockeyClassOutcome struct{
 Schema int `json:"schema"`
 GameID string `json:"gameId"`
 Round int `json:"round"`
 Mode string `json:"mode"`
 Reason string `json:"reason"`
 Rows []json.RawMessage `json:"rows"`
 Matches []resultRecord `json:"matches"`
}
type hockeyClassProgress struct{
 ClassSessionID string `json:"classSessionId"`
 Expected int `json:"expectedMatches"`
 Completed int `json:"completedMatches"`
 Missing []int `json:"missingSlots"`
 Record *resultRecord `json:"record,omitempty"`
 Acked bool `json:"acked"`
}
func validHockeyManifest(m hockeyClassManifest)bool{
 if m.Schema!=1||!safeSessionID.MatchString(m.ClassSessionID)||len(m.Duels)<1||len(m.Duels)>11{return false}
 sessions,ids:=map[string]bool{m.ClassSessionID:true},map[string]bool{}
 last:=0
 for _,d:=range m.Duels{
  if !safeSessionID.MatchString(d.SessionID)||sessions[d.SessionID]||d.Numbers[0]<=last||d.Numbers[1]<=d.Numbers[0]||d.Numbers[1]>150{return false};sessions[d.SessionID]=true;last=d.Numbers[1]
  for _,id:=range d.PlayerIDs{if !safeSessionID.MatchString(id)||ids[id]{return false};ids[id]=true}
 };return true
}
func createHockeyClassLedger(s *resultStore,m hockeyClassManifest)(*hockeyClassLedger,error){
 if s==nil||s.gameID!="air-hockey"||!validHockeyManifest(m){return nil,errors.New("invalid class manifest")}
 l:=&hockeyClassLedger{s,m};b,e:=json.Marshal(m);if e!=nil{return nil,e}
 old,e:=os.ReadFile(filepath.Join(s.dir,l.name("binding")));if e==nil{if !bytes.Equal(old,b){return nil,errors.New("class binding conflict")};return l,nil};if !errors.Is(e,fs.ErrNotExist){return nil,e}
 if e=atomicFile(s.dir,l.name("binding"),b);e!=nil{return nil,e};return l,nil
}
func openHockeyClassLedger(s *resultStore,id string)(*hockeyClassLedger,error){
 if s==nil||s.gameID!="air-hockey"||!safeSessionID.MatchString(id){return nil,errors.New("invalid class identity")}
 b,e:=os.ReadFile(filepath.Join(s.dir,id+".class-binding.json"));if e!=nil{return nil,e}
 var m hockeyClassManifest;if len(b)>16384||strictDecode(b,&m)!=nil||m.ClassSessionID!=id||!validHockeyManifest(m){return nil,errors.New("invalid durable class binding")}
 return &hockeyClassLedger{s,m},nil
}
func(l *hockeyClassLedger)name(kind string)string{return l.manifest.ClassSessionID+".class-"+kind+".json"}
func(l *hockeyClassLedger)collect()(hockeyClassProgress,error){
 return l.collectMode(true)
}
// Offline review must never create a missing aggregate.
func(l *hockeyClassLedger)collectMode(write bool)(hockeyClassProgress,error){
 p:=hockeyClassProgress{ClassSessionID:l.manifest.ClassSessionID,Expected:len(l.manifest.Duels),Missing:[]int{}}
 outcome:=hockeyClassOutcome{Schema:3,GameID:"air-hockey",Round:1,Mode:"class-duels",Reason:"class-complete",Rows:[]json.RawMessage{},Matches:[]resultRecord{}}
 rules:=""
 for i,d:=range l.manifest.Duels{
  rec,e:=l.store.read(d.SessionID+"-1")
  if errors.Is(e,fs.ErrNotExist){p.Missing=append(p.Missing,i+1);continue}
  if e!=nil{return p,e}
  if rules==""{rules=rec.RulesBuild};if rec.RulesBuild!=rules{return p,errors.New("mixed rules build")}
  var rows struct{Rows []json.RawMessage};if json.Unmarshal(rec.Result,&rows)!=nil||len(rows.Rows)!=2{return p,errors.New("invalid duel rows")}
  for j,r:=range rows.Rows{var seat struct{ID string;Number,Side int};if json.Unmarshal(r,&seat)!=nil||seat.ID!=d.PlayerIDs[j]||seat.Number!=d.Numbers[j]||seat.Side!=j{return p,errors.New("duel result does not match durable class membership")};outcome.Rows=append(outcome.Rows,r)}
  p.Completed++;outcome.Matches=append(outcome.Matches,rec)
 }
 if p.Completed!=p.Expected{return p,nil}
 raw,e:=json.Marshal(outcome);if e!=nil{return p,e};digest,e:=digestResult(raw);if e!=nil{return p,e}
 record:=resultRecord{Schema:1,ResultID:l.manifest.ClassSessionID+"-1",SessionID:l.manifest.ClassSessionID,GameID:"air-hockey",Round:1,RulesBuild:rules,Digest:digest,Result:raw}
 b,e:=json.Marshal(record);if e!=nil{return p,e}
 old,e:=os.ReadFile(filepath.Join(l.store.dir,l.name("result")));if e==nil{if !bytes.Equal(old,b){return p,errors.New("class result conflict")}}else if errors.Is(e,fs.ErrNotExist){if !write{return p,nil};if e=atomicFile(l.store.dir,l.name("result"),b);e!=nil{return p,e}}else{return p,e}
 p.Record=&record
 ack,e:=os.ReadFile(filepath.Join(l.store.dir,l.name("ack")));if e==nil{if string(ack)!=digest{return p,errors.New("class acknowledgement conflict")};p.Acked=true}else if !errors.Is(e,fs.ErrNotExist){return p,e}
 return p,nil
}
func(l *hockeyClassLedger)ack(id,digest string)error{
 p,e:=l.collect();if e!=nil{return e};if p.Record==nil||p.Record.ResultID!=id||p.Record.Digest!=digest{return errors.New("class result incomplete or mismatched")}
 if p.Acked{return nil}
 // First ACK every immutable constituent, then publish durable class ACK.
 // Retrying after interruption is safe because individual ACKs are idempotent.
 for _,d:=range l.manifest.Duels{r,e:=l.store.read(d.SessionID+"-1");if e!=nil{return e};if e=l.store.ack(r.ResultID,r.Digest);e!=nil{return e}}
 return atomicFile(l.store.dir,l.name("ack"),[]byte(digest))
}
// Local recovery/readback only; never restarts unfinished matches or invents outcomes.
func recoverHockeyClass(){
 if os.Getenv("HOJA_HOCKEY_CLASS_LOOPBACK")!="1"||os.Getenv("HOJA_CONTROL_CONFIG")!=""||os.Getenv("HOJA_POOL_CONFIG")!=""||os.Getenv("HOJA_STUDENT_BIND")!=""{must(errors.New("class recovery candidate only"))}
 s,e:=openGameResultStore(os.Getenv("HOJA_RESULT_DIR"),"air-hockey");must(e)
 l,e:=openHockeyClassLedger(s,os.Getenv("HOJA_HOCKEY_CLASS_SESSION"));must(e)
 p,e:=l.collect();must(e);must(json.NewEncoder(os.Stdout).Encode(p))
}

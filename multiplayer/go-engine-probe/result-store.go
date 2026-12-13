package main

import (
 "crypto/sha256"
 "encoding/hex"
 "encoding/json"
 "errors"
 "fmt"
 "io/fs"
 "os"
 "path/filepath"
 "regexp"
 "sort"
 "strconv"
)
type completedRound struct{SessionID string `json:"sessionId"`;Result json.RawMessage `json:"result"`}
type resultRecord struct{Schema int `json:"schema"`;ResultID string `json:"resultId"`;SessionID string `json:"sessionId"`;GameID string `json:"gameId"`;Round int `json:"round"`;RulesBuild string `json:"rulesBuild"`;Digest string `json:"digest"`;Result json.RawMessage `json:"result"`}
type resultDelivery struct{resultRecord;Acked bool `json:"acked"`}
type resultStore struct{dir string;gameID string}
var safeResultID=regexp.MustCompile(`^[a-f0-9]{48}-[1-9][0-9]{0,2}$`)
var safeSessionID=regexp.MustCompile(`^[a-f0-9]{48}$`)
func openResultStore(dir string)(*resultStore,error){return openGameResultStore(dir,"puzzle-bubble")}
func openGameResultStore(dir,gameID string)(*resultStore,error){
 if gameID!="puzzle-bubble"&&gameID!="infinite-stairs"&&gameID!="fish-bread"&&gameID!="dance"&&gameID!="air-hockey"{return nil,errors.New("unsupported result game")};if dir==""{return nil,errors.New("missing result directory")};if e:=os.MkdirAll(dir,0700);e!=nil{return nil,e};if e:=syncDir(dir);e!=nil{return nil,e};return &resultStore{dir,gameID},nil}
func syncDir(dir string)error{d,e:=os.Open(dir);if e!=nil{return e};defer d.Close();return d.Sync()}
func atomicFile(dir,name string,b []byte)error{
 f,e:=os.CreateTemp(dir,".pending-");if e!=nil{return e};tmp:=f.Name();defer os.Remove(tmp)
 if _,e=f.Write(b);e!=nil{f.Close();return e};if e=f.Sync();e!=nil{f.Close();return e};if e=f.Close();e!=nil{return e}
 if e=os.Rename(tmp,filepath.Join(dir,name));e!=nil{return e};return syncDir(dir)
}
func digestResult(raw json.RawMessage)(string,error){b,e:=json.Marshal(raw);if e!=nil{return "",e};return fmt.Sprintf("%x",sha256.Sum256(b)),nil}
func (s *resultStore) read(id string)(resultRecord,error){
 if !safeResultID.MatchString(id){return resultRecord{},errors.New("invalid result id")};b,e:=os.ReadFile(filepath.Join(s.dir,id+".json"));if e!=nil{return resultRecord{},e};var r resultRecord;if e=json.Unmarshal(b,&r);e!=nil{return r,e};d,e:=digestResult(r.Result);if e!=nil||d!=r.Digest||r.ResultID!=id||r.Schema!=1||r.GameID!=s.gameID||!safeSessionID.MatchString(r.SessionID)||id!=r.SessionID+"-"+strconv.Itoa(r.Round){return r,errors.New("corrupt result record")};if s.gameID!="puzzle-bubble"{if e=validateExtraResult(s.gameID,r.Result);e!=nil{return r,e}};return r,nil
}
func(s *resultStore) save(c completedRound)error{
 var v struct{Round int `json:"round"`;Reason string `json:"reason"`;Rows []json.RawMessage `json:"rows"`};if e:=json.Unmarshal(c.Result,&v);e!=nil{return e};if !safeSessionID.MatchString(c.SessionID)||v.Round<1||v.Round>100||v.Reason==""||len(v.Rows)<2||len(v.Rows)>150{return errors.New("invalid completed result")}
 id:=c.SessionID+"-"+strconv.Itoa(v.Round);d,e:=digestResult(c.Result);if e!=nil{return e}
 if s.gameID!="puzzle-bubble"{if e=validateExtraResult(s.gameID,c.Result);e!=nil{return e}}
 r:=resultRecord{1,id,c.SessionID,s.gameID,v.Round,fmt.Sprintf("%x",sha256.Sum256(hostBundle)),d,c.Result}
 old,e:=s.read(id);if e==nil{if old.Digest!=r.Digest||old.RulesBuild!=r.RulesBuild{return errors.New("result conflict")};return nil};if !errors.Is(e,fs.ErrNotExist){return e}
 b,e:=json.Marshal(r);if e!=nil{return e};return atomicFile(s.dir,id+".json",b)
}
func(s *resultStore) ack(id,digest string)error{
 r,e:=s.read(id);if e!=nil{return e};if digest!=r.Digest{return errors.New("digest mismatch")};b,e:=hex.DecodeString(digest);if e!=nil||len(b)!=32{return errors.New("invalid digest")}
 path:=filepath.Join(s.dir,id+".ack");old,e:=os.ReadFile(path);if e==nil{if string(old)!=digest{return errors.New("ack conflict")};return nil};if !errors.Is(e,fs.ErrNotExist){return e};return atomicFile(s.dir,id+".ack",[]byte(digest))
}
func(s *resultStore) list()([]resultDelivery,error){
 entries,e:=os.ReadDir(s.dir);if e!=nil{return nil,e};out:=[]resultDelivery{}
 for _,x:=range entries{if x.IsDir()||filepath.Ext(x.Name())!=".json"{continue};id:=x.Name()[:len(x.Name())-5];if !safeResultID.MatchString(id){continue};r,e:=s.read(id);if e!=nil{return nil,e};b,e:=os.ReadFile(filepath.Join(s.dir,id+".ack"));acked:=e==nil;if acked&&string(b)!=r.Digest{return nil,errors.New("corrupt ack")};if e!=nil&&!errors.Is(e,fs.ErrNotExist){return nil,e};out=append(out,resultDelivery{r,acked})}
 sort.Slice(out,func(i,j int)bool{return out[i].ResultID<out[j].ResultID});return out,nil
}

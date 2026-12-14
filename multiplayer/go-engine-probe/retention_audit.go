package main
import("encoding/json";"os";"path/filepath";"strings";"errors";"bytes";"io")

type hostRetentionAudit struct{
 Game string `json:"game"`
 Results int `json:"results"`
 Unacknowledged int `json:"unacknowledged"`
 ClassBindings int `json:"classBindings"`
 IncompleteClasses int `json:"incompleteClasses"`
 UnacknowledgedClasses int `json:"unacknowledgedClasses"`
 PendingCommands int `json:"pendingCommands"`
 Receipts int `json:"receipts"`
 UnknownFiles int `json:"unknownFiles"`
 InvalidRecords int `json:"invalidRecords"`
 LocalReviewReady bool `json:"localReviewReady"`
 DeletionAuthorized bool `json:"deletionAuthorized"`
}
func auditEntries(dir string)(map[string]bool,error){
 // Accept only existing canonical private directories; do not mkdir, sync,
 // recover, or follow symlinks. Run only with both game hosts stopped.
 abs,e:=filepath.Abs(dir);if e!=nil||dir==""{return nil,errors.New("invalid audit directory")}
 real,e:=filepath.EvalSymlinks(abs);if e!=nil||real!=abs{return nil,errors.New("invalid audit directory")}
 info,e:=os.Lstat(abs);if e!=nil||!info.IsDir()||info.Mode().Perm()&0077!=0{return nil,errors.New("unsafe audit directory")}
 files,e:=os.ReadDir(abs);if e!=nil||len(files)>40000{return nil,errors.New("audit unavailable")}
 names:=map[string]bool{}
 for _,f:=range files{
  i,e:=f.Info();if e!=nil||!i.Mode().IsRegular()||i.Mode().Perm()&0077!=0||i.Size()>4*1024*1024{return nil,errors.New("unsafe audit file")}
  names[f.Name()]=true
 }
 return names,nil
}
func inspectHostRetention(game,resultDir,receiptDir string)(hostRetentionAudit,error){
 v:=hostRetentionAudit{Game:game}
 if game!="puzzle-bubble"&&game!="air-hockey"{return v,errors.New("unsupported audit game")}
 rd,e:=filepath.Abs(resultDir);if e!=nil{return v,e};cd,e:=filepath.Abs(receiptDir);if e!=nil||rd==cd{return v,errors.New("invalid audit directories")}
 names,e:=auditEntries(resultDir);if e!=nil{return v,e};receipts,e:=auditEntries(receiptDir);if e!=nil{return v,e}
 s:=&resultStore{resultDir,game}
 rows,e:=s.list();if e!=nil{v.InvalidRecords++;return v,nil}
 known:=map[string]bool{};byID:=map[string]resultDelivery{}
 for _,r:=range rows{v.Results++;if !r.Acked{v.Unacknowledged++};byID[r.ResultID]=r;known[r.ResultID+".json"]=true;if r.Acked{known[r.ResultID+".ack"]=true}}
 duelOwner:=map[string]bool{}
 if game=="air-hockey"{
  for n:=range names{
   if !strings.HasSuffix(n,".class-binding.json"){continue}
   id:=strings.TrimSuffix(n,".class-binding.json")
   l,e:=openHockeyClassLedger(s,id);if e!=nil{v.InvalidRecords++;continue}
   v.ClassBindings++;known[n]=true
   for _,d:=range l.manifest.Duels{if duelOwner[d.SessionID]{v.InvalidRecords++};duelOwner[d.SessionID]=true}
   pr,e:=l.collectMode(false);if e!=nil{v.InvalidRecords++;continue}
   if pr.Record==nil{v.IncompleteClasses++;continue}
   known[l.name("result")]=true
   if pr.Acked{
    known[l.name("ack")]=true
    for _,d:=range l.manifest.Duels{if r,ok:=byID[d.SessionID+"-1"];!ok||!r.Acked{v.InvalidRecords++}}
   }else{v.UnacknowledgedClasses++}
  }
  // This release supports class duels only; unmatched historical records
  // need review, even if individually acknowledged.
  for _,r:=range rows{if !duelOwner[r.SessionID]{v.InvalidRecords++}}
 }
 for n:=range names{if !known[n]{v.UnknownFiles++}}
 for n:=range receipts{if n!="control-receipts.json"{v.UnknownFiles++}}
 if receipts["control-receipts.json"]{
  raw,e:=os.ReadFile(filepath.Join(receiptDir,"control-receipts.json"));if e!=nil{return v,e}
  var f controlReceiptFile;d:=json.NewDecoder(bytes.NewReader(raw));d.DisallowUnknownFields()
  if d.Decode(&f)!=nil||d.Decode(new(any))!=io.EOF||f.Schema!=1||f.Records==nil||f.Digest!=receiptDigest(f.Records){v.InvalidRecords++}else{
   seen:=map[string]bool{}
   for _,r:=range f.Records{if !validReceipt(r)||seen[r.CommandID]{v.InvalidRecords++;continue};seen[r.CommandID]=true;v.Receipts++;if r.Status=="pending"{v.PendingCommands++}}
  }
 }else if v.Results>0||v.ClassBindings>0{v.InvalidRecords++}
 v.LocalReviewReady=v.Unacknowledged==0&&v.IncompleteClasses==0&&v.UnacknowledgedClasses==0&&v.PendingCommands==0&&v.UnknownFiles==0&&v.InvalidRecords==0
 return v,nil
}
func hostRetentionReview(){
 if len(os.Args)!=5||os.Getenv("HOJA_OFFLINE_RETENTION_REVIEW")!="1"{must(errors.New("offline audit requires explicit stopped-host review"))}
 v,e:=inspectHostRetention(os.Args[2],os.Args[3],os.Args[4]);if e!=nil{must(errors.New("offline retention audit unavailable"))}
 must(json.NewEncoder(os.Stdout).Encode(v))
}

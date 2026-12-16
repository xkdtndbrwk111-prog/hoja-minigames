package main

import (
 "context"
 "net/http/httptest"
 "crypto/ecdsa"
 "crypto/elliptic"
 "crypto/rand"
 "crypto/sha256"
 "crypto/x509"
 "crypto/x509/pkix"
 "encoding/base64"
 "encoding/hex"
 "encoding/json"
 "encoding/pem"
 "fmt"
 "io"
 "math/big"
 "net"
 "net/http"
 "net/netip"
 "os"
 "os/exec"
 "path/filepath"
 "strings"
 "sync"
 "reflect"
 "strconv"
 "testing"
 "time"
 auth "hoja.local/game-center-student-auth-candidate"
 api "hoja.local/game-center-student-auth-candidate/phoneapi"
 "hoja.local/game-center-student-auth-candidate/policy"
)

// Isolated full actual-host browser test: no synthetic host result or grant.
func TestFrontendExtraActual(t *testing.T){
 game:=os.Getenv("HOJA_EXTRA_GAME");mode:=os.Getenv("HOJA_EXTRA_MODE")
 if game==""||mode==""{t.Fatal("explicit extra game/mode required")}
 fee:=0;teacher:=mode=="teacher";switch mode{case "paid":fee=3;case "zero","teacher":default:t.Fatal("unknown mode")}
 t.Run(game+"/"+mode,func(t *testing.T){fullScopedBrowserMode(t,false,fee,false,teacher)})
}
func fullScopedBrowserMode(t *testing.T,hockey bool,fee int,fault,teacher bool){
 const scoped=true
 bin:=os.Getenv("HOJA_REAL_GAME");if bin==""{t.Skip("explicit real host binary required")}
 addresses,e:=net.InterfaceAddrs();if e!=nil{t.Fatal(e)}
 ip:="";for _,a:=range addresses{p,e:=netip.ParsePrefix(a.String());if e==nil&&p.Addr().Is4()&&p.Addr().IsPrivate(){ip=p.Addr().String();break}}
 if ip==""{t.Fatal("private runner IPv4 required")}
 port:=func()string{l,e:=net.Listen("tcp4",net.JoinHostPort(ip,"0"));if e!=nil{t.Fatal(e)};defer l.Close();return l.Addr().String()}
 student,control:=port(),port();for student==control{control=port()}
 dir:=t.TempDir();state:=filepath.Join(dir,"p5.json");resultDir:=filepath.Join(dir,"results")
 write:=func(p string,v any){b,e:=json.Marshal(v);if e!=nil{t.Fatal(e)};if e=os.WriteFile(p,b,0600);e!=nil{t.Fatal(e)}}
 k,e:=ecdsa.GenerateKey(elliptic.P256(),rand.Reader);if e!=nil{t.Fatal(e)}
 now:=time.Now();tmpl:=&x509.Certificate{SerialNumber:big.NewInt(1),Subject:pkix.Name{CommonName:"isolated CI"},NotBefore:now.Add(-time.Minute),NotAfter:now.Add(time.Hour),IPAddresses:[]net.IP{net.ParseIP(ip)},KeyUsage:x509.KeyUsageDigitalSignature,ExtKeyUsage:[]x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}}
 der,e:=x509.CreateCertificate(rand.Reader,tmpl,tmpl,&k.PublicKey,k);if e!=nil{t.Fatal(e)}
 kb,e:=x509.MarshalPKCS8PrivateKey(k);if e!=nil{t.Fatal(e)}
 certPath,keyPath:=filepath.Join(dir,"cert.pem"),filepath.Join(dir,"key.pem")
 if e=os.WriteFile(certPath,pem.EncodeToMemory(&pem.Block{Type:"CERTIFICATE",Bytes:der}),0600);e!=nil{t.Fatal(e)}
 if e=os.WriteFile(keyPath,pem.EncodeToMemory(&pem.Block{Type:"PRIVATE KEY",Bytes:kb}),0600);e!=nil{t.Fatal(e)}
 key:=make([]byte,32);secret:=make([]byte,32);if _,e=rand.Read(key);e!=nil{t.Fatal(e)};if _,e=rand.Read(secret);e!=nil{t.Fatal(e)}
 poolPath,controlPath:=filepath.Join(dir,"pool.json"),filepath.Join(dir,"control.json")
 poolSecret,controlSecret:=base64.StdEncoding.EncodeToString(secret),base64.StdEncoding.EncodeToString(key)
 write(poolPath,map[string]any{"id":"s1","network":"isolated","secret":poolSecret})
 write(controlPath,map[string]any{"bind":control,"cert":certPath,"key":keyPath,"controlSecret":controlSecret,"receiptDir":filepath.Join(dir,"receipts")})
 seats,e:=strconv.Atoi(os.Getenv("HOJA_EXTRA_SEATS"));if e!=nil||seats!=4&&seats!=22{t.Fatal("explicit 4 or 22 seats required")}
 game,mode,duration,delay:=boundGame,"serve",10000,0
 hockeyFlag:=""
 switch os.Getenv("HOJA_EXTRA_GAME"){case "stairs":game,duration=stairsGame,40000;case "shop":game,duration=fishGame,120000;case "dance":game,duration=danceGame,63000;default:t.Fatal("unknown extra game")}
 if hockey||fault||teacher||seats==4&&game!=fishGame||seats==22&&game!=stairsGame{t.Fatal("scaled paid/zero qualification game/capacity")}
 cmd:=exec.Command(bin,mode)
 cmd.Env=append(os.Environ(),"HOJA_STUDENT_BIND="+student,"HOJA_POOL_CONFIG="+poolPath,"HOJA_CONTROL_CONFIG="+controlPath,"HOJA_RESULT_DIR="+resultDir,fmt.Sprintf("HOJA_HOST_SEATS=%d",seats),"HOJA_HOST_GAME="+game,"HOJA_HOCKEY_CLASS_POOL_CANDIDATE="+hockeyFlag,"HOJA_HOCKEY_EMBEDDED_STUDENT_CANDIDATE="+hockeyFlag,"HOJA_EXTRA_POOL_CANDIDATE=1","HOJA_EXTRA_SCOPED_CANDIDATE=1",fmt.Sprintf("HOJA_HOST_DURATION_MS=%d",duration),"HOJA_REUSABLE_HOST_CANDIDATE=0")
 if scoped{cmd.Env=append(cmd.Env,"HOJA_SCOPED_ADMISSION_CANDIDATE=1")}
 cmd.Stdout=io.Discard;cmd.Stderr=io.Discard
 if e=cmd.Start();e!=nil{t.Fatal(e)};defer func(){_ = cmd.Process.Kill();_ = cmd.Wait()}()
 pin:=sha256.Sum256(der);zero:=0
 cfg:=Config{AdminToken:strings.Repeat("A",32),Servers:map[string]Enrollment{"s1":{Secret:poolSecret,Network:"isolated",Capacity:seats,Qualified:true,Games:map[string]int{game:seats},ExternalUsed:&zero,ControlEndpoint:control,ControlSecret:controlSecret,ControlPin:hex.EncodeToString(pin[:])}}}
 m,e:=openMain(state,cfg);if e!=nil{t.Fatal(e)}
 deadline:=time.Now().Add(25*time.Second)
 for{e=m.discover("s1",student);if e==nil{break};if time.Now().After(deadline){t.Fatal("host discovery",e)};time.Sleep(100*time.Millisecond)}
 room:=strings.Repeat("3",48);firstRoom:=room;secondRoom:=strings.Repeat("7",48)
 rearmed:=false;secondCharges,secondEnds:=0,0
 teacherTerminalRestores,teacherFaultRestores:=0,0
 if !teacher{if e=m.reserveStudent(Room{ID:room,Server:"s1",Game:game,Seats:seats},"match1",true);e!=nil{t.Fatal(e)}}
 setup:=json.RawMessage(fmt.Sprintf(`{"mode":"individual","classes":[{"label":"가상","capacity":2}],"durationMs":%d,"expected":2}`,duration))
 nowMs:=m.now().UnixMilli()
 plan:=studentStartPlan{Fee:fee,DelayMS:delay,WarningAt:nowMs+180000,StopAt:nowMs+210000,StartBy:nowMs+100000}
 numbers:=make([]int,seats);ids:=make([]string,seats);rosterStudents:=make([]auth.Student,seats)
 for i:=0;i<seats;i++{numbers[i]=3+2*i;ids[i]=fmt.Sprintf("s%d",i+1);rosterStudents[i]=auth.Student{ID:ids[i],Number:numbers[i],Name:"가상"}}
 s,e:=auth.Open(filepath.Join(dir,"registered.json"),true,time.Now);if e!=nil{t.Fatal(e)}
 teacherIdentity:=auth.Teacher{Scope:auth.Scope{School:"school1",Class:"class1"},Verified:true}
 if e=s.SetRoster(teacherIdentity,strings.Repeat("a",64),rosterStudents);e!=nil{t.Fatal(e)}
 qr,e:=s.OpenRegistration(teacherIdentity,time.Minute);if e!=nil{t.Fatal(e)}
 tokens:=make([]string,seats)
 for i,n:=range numbers{
  token,rev,choices,e:=s.Begin(qr);if e!=nil{t.Fatal(e)}
  chosen:="";for _,c:=range choices{if c.Number==n{chosen=c.SelectionID}}
  if chosen==""{t.Fatal("registration choice",n)}
  if _,e=s.Confirm(token,chosen,rev,true);e!=nil{t.Fatal(e)}
  p,self,e:=s.Authenticate(token);if e!=nil||p.StudentID!=ids[i]||self.Number!=n{t.Fatal("registration identity",i,e)}
  tokens[i]=token
 }
 numbersJSON,_:=json.Marshal(numbers)
 registered:=func(p auth.Principal,r Room)bool{
  for _,token:=range tokens{who,self,e:=s.Authenticate(token);if e!=nil||who!=p{continue}
   for _,member:=range lobbyMembers(r){if member.Principal==p&&member.Self.Number==self.Number&&member.Self.DisplayName==self.Name{return true}}
  };return false
 }
 var bridge frozenStudentLobby
 // Synthetic board publishes a lease to the real candidate policy store.
 // No fabricated policy authorization or registration freshness callback.
 ps:=policy.New(func()int64{return m.now().UnixMilli()})
 fence:=policy.Fence{Scope:auth.Scope{School:"school1",Class:"class1"},BoardID:"fixture-board",PhoneBoot:"fixture-phone",Epoch:1}
 if e=ps.Bind(fence,true);e!=nil{t.Fatal(e)}
 rosterRevision:=strings.Repeat("a",64)
 snap:=policy.Snapshot{Fence:fence,RosterRevision:rosterRevision,Available:true,Quotes:[]api.Quote{{GameID:frozenGameID(game),Mode:"friends",Coins:fee}},WarningAt:plan.WarningAt,StopAt:plan.StopAt}
 renew:=func()error{snap.Sequence++;snap.IssuedAt=m.now().UnixMilli();snap.ValidUntil=snap.IssuedAt+25000;return ps.Publish(snap,true)}
 if teacher{snap.Available=false;snap.Reason="LESSON_LOCKED";snap.Quotes=nil;snap.WarningAt=0;snap.StopAt=0}
 if e=renew();e!=nil{t.Fatal(e)}
 teacherOffer:=policy.TeacherOffer{Fence:fence,Sequence:1,OfferID:"teacher-offer1",MatchID:"teacher-match1",GameID:frozenGameID(game),RosterRevision:rosterRevision,Members:ids,IssuedAt:nowMs,ValidUntil:nowMs+25000,StartBy:nowMs+110000,StopAt:nowMs+330000}
 teacherAuth:=studentTeacherInvitationAuthority{studentProjectionAuthority:studentProjectionAuthority{m:m},registration:s,policy:ps}
 if teacher{
  if e=ps.PublishTeacherOffer(teacherOffer,true);e!=nil{t.Fatal(e)}
  if e=teacherAuth.reserveTeacherOffer(Room{ID:room,Server:"s1",Game:game,Seats:seats},fence,teacherOffer.OfferID);e!=nil{t.Fatal(e)}
  a:=m.data.Rooms[room].StudentGate.Admission
  roster:=[]map[string]any{};for _,x:=range a.Members{roster=append(roster,map[string]any{"number":x.Number,"name":x.Name})}
  raw,_:=json.Marshal(map[string]any{"mode":"individual","classes":[]any{map[string]any{"label":"가상","capacity":seats,"roster":roster}},"durationMs":duration,"expected":seats})
  if _,e=m.controlSetup(room,raw);e!=nil{t.Fatal("teacher setup",e)}
  if e=teacherAuth.prepareTeacherOffer(room);e!=nil{t.Fatal("teacher prepare",e,"remaining preparation ms",teacherOffer.StartBy-m.now().UnixMilli())}
 }
 balance:=40
 policyRevision:=ps.Context(auth.Principal{Scope:fence.Scope,StudentID:"s1"},rosterRevision,&balance).PolicyRevision
 gate:=&studentFreshAuthority{registration:s,policy:ps}
 fresh:=func(r Room)bool{_,ok:=gate.permits(r);return ok}
 // Reconstruct the composition, not just the database, for the restart case.
 makeEndpoint:=func() (http.Handler,*api.Server,error){
  authority:=studentProjectionAuthority{m:m,context:func(p auth.Principal)(api.Context,error){
   bal:=40;return ps.Context(p,rosterRevision,&bal),nil
  },consent:func(p auth.Principal,q api.Start)error{return bridge.consent(room,p,q,func(p auth.Principal,r Room)bool{return fresh(r)&&registered(p,r)})}}
  if teacher{
   teacherAuth.studentProjectionAuthority=authority
   return newStudentPhoneEndpointParts(s,teacherAuth,preparationAuthority{m,func(p auth.Principal,r Room)bool{return teacherAuth.teacherFresh(r)&&registered(p,r)}},m,admissionOrigin,time.Now)
  }
  return newStudentPhoneEndpointParts(s,authority,preparationAuthority{m,func(p auth.Principal,r Room)bool{return fresh(r)&&registered(p,r)}},m,admissionOrigin,time.Now)
 }
 h,lobby,e:=makeEndpoint();if e!=nil{t.Fatal(e)}
 bridge=frozenStudentLobby{m,lobby};gate.bridge=bridge
 var endpointMu sync.RWMutex
 restarts,chargeRestarts,terminalRestarts,faultRestarts:=0,0,0,0
 l:=ledgerFixture{t.TempDir()};var init map[string]any
 dispatches,reads,ends:=0,0,0
 board:=func(v ledgerProof)studentBoardCharge{return studentBoardCharge{State:v.State,MatchID:v.MatchID,TxID:v.TxID,ReceiptID:v.ReceiptID,RosterDigest:v.RosterDigest,PolicyRevision:v.PolicyRevision,Participants:v.Participants,Fee:v.Fee}}
 starter:=&studentMatchStarter{m:m,fresh:gate.fresh,charge:func(_ Room,c studentChargeIntent,dispatch bool)(studentBoardCharge,error){
  if dispatch{dispatches++;l.call(t,"init",map[string]any{"n":seats,"fee":fee,"matchId":"match1","gameId":game,"txId":c.TxID,"policyRevision":policyRevision},&init);l.proof(t,"charge",nil);return studentBoardCharge{},errStudentStartPending}
  reads++;return board(l.proof(t,"charge",map[string]any{"readOnly":true})),nil
 }}
 settler:=&studentMatchSettler{m:m,closeLobby:bridge.close,settle:func(_ Room,i studentSettlementIntent)(studentBoardCharge,error){
  ends++;v:=l.proof(t,"settle",map[string]any{"outcome":i.Outcome});if ends==1{return studentBoardCharge{},errStudentSettlementPending};return board(v),nil
 }}
 // The fixture stage driver is processed on the Go test goroutine so failures
 // cannot strand the HTTP worker. It is not a student endpoint.
 type stage struct{op,id string;reply chan string}
 stages:=make(chan stage)
 ctx,cancel:=context.WithTimeout(context.Background(),420*time.Second);defer cancel()
 srv:=httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  if r.Method!="POST"{w.WriteHeader(405);return}
  if r.URL.Path=="/__fixture/stage"{
   if r.Header.Get("X-Fixture-Driver")!="test-only"{w.WriteHeader(403);return}
   var q struct{Op,ID string};if json.NewDecoder(r.Body).Decode(&q)!=nil{w.WriteHeader(400);return}
   st:=stage{q.Op,q.ID,make(chan string,1)}
   select{case stages<-st:case <-ctx.Done():w.WriteHeader(503);return}
   select{case x:=<-st.reply:_=json.NewEncoder(w).Encode(map[string]string{"state":x});case <-ctx.Done():w.WriteHeader(503)};return
  }
  var token string
  i,err:=strconv.Atoi(r.Header.Get("X-Fixture-Browser"));if err!=nil||i<0||i>=seats{w.WriteHeader(403);return};token=tokens[i]
  if !strings.HasPrefix(r.URL.Path,"/candidate/v1/"){w.WriteHeader(404);return}
  q:=httptest.NewRequest("POST",admissionOrigin+r.URL.Path,r.Body);q.Header.Set("Origin",admissionOrigin);q.Header.Set("Content-Type","application/json");q.AddCookie(&http.Cookie{Name:"__Host-hoja-student",Value:token})
  endpointMu.RLock();defer endpointMu.RUnlock();h.ServeHTTP(w,q)
 }));defer func(){cancel();srv.Close()}()
 browserCmd:=exec.CommandContext(ctx,"node",os.Getenv("HOJA_FULL_BROWSER_INTEROP"),srv.URL,"http://"+student,frozenGameID(game),string(numbersJSON),"unused",fmt.Sprint(fee),fmt.Sprint(fault),fmt.Sprint(teacher))
 type result struct{out []byte;err error};done:=make(chan result,1)
 go func(){out,e:=browserCmd.CombinedOutput();done<-result{out,e}}()
 for{
  select{
  case v:=<-done:
   if v.err!=nil{t.Fatal(v.err,string(v.out))};t.Log(string(v.out))
   if teacher{
    r:=m.data.Rooms[room];g:=r.StudentGate
    if !validTeacherAllocation(r)||g.Preparation==nil||r.Active||!r.Complete||r.Quarantined||g.TeacherStart==nil||g.TeacherResult==nil||!studentStartAllowedSnapshot(m,r)||g.ChargeIntent!=nil||g.Payment!=nil||g.SettlementIntent!=nil||g.Settlement!=nil||dispatches!=0||reads!=0||ends!=0||teacherTerminalRestores!=1{t.Fatal("teacher terminal state invalid")}
    if len(g.Preparation.Seats)!=seats{t.Fatal("wrong signed seat count")};for _,x:=range g.Preparation.Seats{if x.SessionID==""{t.Fatal("missing signed admission mapping")}}
    x,ok:=m.data.Results[r.ResultID]
    if !ok||!x.Acked||!validTeacherFreeReceipt(m.data,r,x,*g.TeacherResult)||!m.eligibleLocked("s1"){t.Fatal("teacher host not released")}
    var env struct{RecordJSON string};var rec struct{Result json.RawMessage};var outcome struct{Rows []json.RawMessage}
    if json.Unmarshal(x.Payload,&env)!=nil||json.Unmarshal([]byte(env.RecordJSON),&rec)!=nil||json.Unmarshal(rec.Result,&outcome)!=nil||!exactExtraScopedResultRows(r,outcome.Rows)||len(outcome.Rows)!=seats{t.Fatal("wrong final exact sparse roster")}
    t.Log("REAL_BROWSER_SCALE_PASS",game,seats,"all exact result rows and durable free ACK")
    prepares,acks:=0,0;for _,x:=range m.data.ControlReceipts{if x.Room==room&&x.Status=="ok"{switch x.Action{case "prepare":prepares++;case "resultAck":acks++}}};if prepares!=1||acks!=1{t.Fatal("teacher mutation count",prepares,acks)}
    entries,e:=os.ReadDir(l.dir);if e!=nil||len(entries)!=0{t.Fatal("teacher touched synthetic ledger",e,len(entries))}
    if fault{
     old:=m.data.Rooms[firstRoom];ab:=old.StudentGate.TeacherAbort
     if teacherFaultRestores!=1||!rearmed||room!=secondRoom||ab==nil||!validTeacherAbort(m.data,old,*ab)||old.StudentGate.TeacherRequalification==nil||!rearmedStudentRoom(m.data,old,m.sessions["s1"])||old.StudentGate.TeacherResult!=nil||old.ServerBoot==r.ServerBoot||ab.ReceiptID==g.TeacherResult.ReceiptID{t.Fatal("teacher successor state invalid")}
     t.Log("TEACHER_ACTUAL_FAULT_SUCCESSOR_PASS: original abort retained, exact successor activation and second free match, empty ledger")
    }else if teacherFaultRestores!=0||rearmed{t.Fatal("unexpected teacher fault")}
    t.Log("TEACHER_ACTUAL_FREE_TERMINAL_PASS: signed result, exact free receipt, one prepare/ACK, restored terminal, empty ledger, released host")
    return
   }
   if fault{
    if restarts!=1||chargeRestarts!=1||terminalRestarts!=0||faultRestarts!=1||dispatches!=1||reads!=1||ends!=2{t.Fatal("fault counters",restarts,chargeRestarts,terminalRestarts,faultRestarts,dispatches,reads,ends)}
    debits:=seats;if fee==0{debits=0}
    r:=m.data.Rooms[firstRoom];if !studentAborted(r)||r.StudentGate.Abort.Status!="refunded"||!r.Quarantined||r.StudentGate.Settlement!=nil{t.Fatal("fault terminal invalid")}
    next:=m.data.Rooms[secondRoom]
    if !rearmed||secondCharges!=1||secondEnds!=1||!m.eligibleLocked("s1")||!next.Complete||next.Active||next.Quarantined||next.StudentGate.Settlement==nil||next.StudentGate.Payment==nil||next.StudentGate.Payment.TxID==r.StudentGate.Payment.TxID||next.ServerBoot==r.ServerBoot||next.StudentGate.Settlement.ReceiptID==r.StudentGate.Abort.ReceiptID{t.Fatal("second match terminal invalid",rearmed,secondCharges,secondEnds)}
    if prior:=l.proof(t,"charge",map[string]any{"readOnly":true});prior.State!="refunded"||prior.ReceiptID!=r.StudentGate.Abort.ReceiptID{t.Fatal("old ledger receipt changed",prior)}
    l.balance(t,2,40-fee,40-fee,debits*2,debits)
    t.Logf("SUCCESSOR_SECOND_MATCH_PASS game=%s fee=%d cumulative debits=%d credits=%d",game,fee,debits*2,debits)
    t.Logf("REAL_HOST_FAULT_REFUND_PASS game=%s fee=%d debit=%d credit=%d original host quarantined",game,fee,debits,debits)
    return
   }
   if restarts!=1||chargeRestarts!=1||terminalRestarts!=1{t.Fatal("missing restart",restarts,chargeRestarts,terminalRestarts)}
   if dispatches!=1||reads!=1||ends!=2{t.Fatal("transaction counts",dispatches,reads,ends)}
   debits:=seats;if fee==0{debits=0};l.balance(t,seats,40-fee,40-fee,debits,0)
   raw,err:=os.ReadFile(filepath.Join(l.dir,"intent.json"));var ledgerIntent struct{Q struct{GameID string}}
   if err!=nil||json.Unmarshal(raw,&ledgerIntent)!=nil||ledgerIntent.Q.GameID!=game{t.Fatal("wrong synthetic ledger game identity",err)}
   r:=m.data.Rooms[room];if r.StudentGate.Payment==nil||r.StudentGate.Payment.Fee!=fee||r.StudentGate.Payment.PolicyRevision!=policyRevision||r.StudentGate.Settlement==nil{t.Fatal("missing exact fee payment or settlement")}
   if len(r.StudentGate.Preparation.Seats)!=seats||r.StudentGate.Payment.Participants!=seats||!r.Complete||r.Active||r.Quarantined{t.Fatal("scale payment or final roster")}
   x,ok:=m.data.Results[r.ResultID];var env struct{RecordJSON string};var rec struct{Result json.RawMessage};var outcome struct{Rows []json.RawMessage}
   if !ok||!x.Acked||!studentACKAllowed(m.data,r,x.ID,x.GameDigest)||json.Unmarshal(x.Payload,&env)!=nil||json.Unmarshal([]byte(env.RecordJSON),&rec)!=nil||json.Unmarshal(rec.Result,&outcome)!=nil||!exactExtraScopedResultRows(r,outcome.Rows)||len(outcome.Rows)!=seats{t.Fatal("scaled paid durable outcome")}
   t.Log("REAL_BROWSER_PAID_SCALE_PASS",game,seats,"fee",fee,"debits",debits,"all exact signed rows, settlement and ACK")
   t.Logf("SCOPED_BROWSER_FEE_PASS: game=%s fee=%d debit entries=%d terminal receipt recorded",game,fee,debits)
   if !m.eligibleLocked("s1"){t.Fatal("host not released")}
   return
  case st:=<-stages:
   state:="error"
   switch st.op{
   case "paid-heartbeat":
    if teacher{break};if e=renew();e!=nil{t.Log("scale leisure renew",e);break}
    m.mu.RLock();seen:=m.sessions["s1"].Seen;m.mu.RUnlock();if m.now().UnixMilli()-seen>=5000{if e=m.discover("s1",student);e!=nil{t.Log("scale discover",e);break}}
    state="renewed"
   case "teacher-heartbeat":
    if !teacher{break}
    n:=m.now().UnixMilli();teacherOffer.Sequence++;teacherOffer.IssuedAt=n;teacherOffer.ValidUntil=n+25000
    if teacherOffer.ValidUntil>teacherOffer.StartBy{teacherOffer.ValidUntil=teacherOffer.StartBy}
    if e=ps.PublishTeacherOffer(teacherOffer,true);e!=nil{t.Log("scale offer renew",e);break}
    if e=renew();e!=nil{t.Log("scale policy renew",e);break}
    m.mu.RLock();seen:=m.sessions["s1"].Seen;m.mu.RUnlock()
    if n-seen>=5000{if e=m.discover("s1",student);e!=nil{t.Log("scale discover",e);break}}
    state="renewed"
   case "teacher-start":
    if !teacher{break}
    r,ok:=m.studentStartSnapshot(room);if !ok||r.StudentGate.Teacher==nil||r.Active{break}
    n:=m.now().UnixMilli()
    teacherOffer.Sequence++;teacherOffer.IssuedAt=n;teacherOffer.ValidUntil=n+10000
    if teacherOffer.ValidUntil>teacherOffer.StartBy{teacherOffer.ValidUntil=teacherOffer.StartBy}
    if e=ps.PublishTeacherOffer(teacherOffer,true);e!=nil{t.Log("teacher lease",e);break}
    if e=m.discover("s1",student);e!=nil{t.Log("teacher rediscover",e);break}
    approval:=teacherStartApproval{CommandID:controlDigest([]byte("fixture-teacher-command:"+r.StudentGate.Teacher.OfferDigest))[:48],EvidenceDigest:controlDigest([]byte("fixture-teacher-start:"+r.StudentGate.Teacher.OfferDigest)),OfferDigest:r.StudentGate.Teacher.OfferDigest,HostBoot:r.ServerBoot,HostEpoch:r.ServerEpoch,SessionID:r.Binding.GameSessionID,SetupDigest:r.Binding.SetupDigest,DelayMS:delay,IssuedAt:n,DispatchUntil:n+10000}
    if approval.DispatchUntil>teacherOffer.StartBy{approval.DispatchUntil=teacherOffer.StartBy}
    // Trusted test-only board command; production board transport remains separate.
    state,e=teacherAuth.startTeacherOffer(room,approval,func(v Room,p teacherStartApproval)bool{return v.ID==room&&p==approval});if e!=nil{t.Log("teacher start",e)}
   case "teacher-kill":
    if !teacher||!fault||teacherFaultRestores!=0{break}
    endpointMu.Lock()
    func(){
     defer endpointMu.Unlock()
     before,ok:=m.studentStartSnapshot(room);if !ok||!before.Active||before.Complete||before.StudentGate.TeacherStart==nil{return}
     // Exact isolated test subprocess only, not a production death detector.
     if err:=cmd.Process.Kill();err!=nil{t.Log("teacher kill",err);return}
     if err:=cmd.Wait();err==nil||cmd.ProcessState==nil||cmd.ProcessState.Success(){t.Log("teacher exit unconfirmed",err);return}
     evidence,err:=isolatedNoResultEvidence(resultDir,before,hockey);if err!=nil{t.Log("teacher no-result proof",err);return}
     g:=before.StudentGate
     proof:=teacherAbortProof{EvidenceID:"teacher-fixture-exit",EvidenceDigest:controlDigest([]byte(fmt.Sprintf("%s:%s:%d:%s",before.ServerBoot,g.Teacher.OfferDigest,cmd.ProcessState.Pid(),evidence))),OfferDigest:g.Teacher.OfferDigest,MatchID:g.MatchID,HostBoot:before.ServerBoot,HostEpoch:before.ServerEpoch,SessionID:before.Binding.GameSessionID,SetupDigest:before.Binding.SetupDigest,Outcome:"confirmed-fault"}
     if err=m.confirmTeacherAbort(room,proof,func(r Room,p teacherAbortProof)bool{return reflect.DeepEqual(r,before)&&p==proof});err!=nil{t.Log("teacher abort",err);return}
     saved,ok:=m.studentStartSnapshot(room);if !ok||!teacherAborted(saved){return}
     next,err:=openMain(filepath.Join(dir,"p5.json"),cfg);if err!=nil{t.Log("teacher fault reopen",err);return}
     m=next
     nextHandler,nextLobby,err:=makeEndpoint();if err!=nil{t.Log("teacher fault endpoint",err);return}
     bridge=frozenStudentLobby{m,nextLobby};gate.bridge=bridge
     if err=m.confirmTeacherAbort(room,proof,func(Room,teacherAbortProof)bool{return false});err!=nil{t.Log("teacher abort restore",err);return}
     after,ok:=m.studentStartSnapshot(room);if !ok||!reflect.DeepEqual(saved,after)||m.eligibleLocked("s1"){t.Log("teacher fault state changed");return}
     n:=m.now().UnixMilli();teacherOffer.Sequence++;teacherOffer.IssuedAt=n;teacherOffer.ValidUntil=n+10000;teacherOffer.Closed=true
     if err=ps.PublishTeacherOffer(teacherOffer,true);err!=nil{t.Log("teacher old offer close",err);return}
     if err=renew();err!=nil{t.Log("teacher locked policy renew",err);return}
     h=nextHandler;teacherFaultRestores++;state="not-charged"
     t.Log("TEACHER_ACTUAL_FAULT_RESTORE_PASS: exact process exited, no result proof, abort persisted, P5/API recreated, offer closed")
    }()
   case "teacher-rearm":
    if !teacher||!fault||rearmed||teacherFaultRestores!=1{break}
    endpointMu.Lock()
    func(){
     defer endpointMu.Unlock()
     old,ok:=m.studentStartSnapshot(firstRoom);if !ok||!teacherAborted(old)||cmd.ProcessState==nil||cmd.ProcessState.Success()||m.eligibleLocked("s1"){return}
     nextDir:=filepath.Join(dir,"teacher-replacement-results")
     if err:=os.Mkdir(nextDir,0700);err!=nil{t.Log("teacher replacement result dir",err);return}
     write(controlPath,map[string]any{"bind":control,"cert":certPath,"key":keyPath,"controlSecret":controlSecret,"receiptDir":filepath.Join(dir,"teacher-replacement-receipts")})
     replacement:=exec.Command(bin,mode)
     for _,v:=range cmd.Env{if !strings.HasPrefix(v,"HOJA_RESULT_DIR="){replacement.Env=append(replacement.Env,v)}}
     replacement.Env=append(replacement.Env,"HOJA_RESULT_DIR="+nextDir);replacement.Stdout=io.Discard;replacement.Stderr=io.Discard
     if err:=replacement.Start();err!=nil{t.Log("teacher replacement start",err);return}
     cmd=replacement
     limit:=time.Now().Add(20*time.Second)
     for{err:=m.discover("s1",student);if err==nil{break};if time.Now().After(limit){t.Log("teacher replacement discovery",err);return};time.Sleep(100*time.Millisecond)}
     sess:=m.sessions["s1"]
     if sess.Boot==old.ServerBoot||m.eligibleLocked("s1"){t.Log("teacher unsafe discovery");return}
     refreshed,ok:=m.studentStartSnapshot(firstRoom);if !ok||!reflect.DeepEqual(old.StudentGate,refreshed.StudentGate){t.Log("teacher old evidence changed");return};old=refreshed
     idle:=func()bool{
      out,err:=m.callGameControl("s1",secondRoom,"status",json.RawMessage("{}"),"",sess)
      var v struct{HostBoot,Phase string;Reservation json.RawMessage;Joined,Connected,Round int;StartAt *float64;AdmissionOpen bool}
      entries,readErr:=os.ReadDir(nextDir)
      return readErr==nil&&len(entries)==0&&err==nil&&out.Status=="ok"&&uniqueControlJSON(out.Payload)==nil&&json.Unmarshal(out.Payload,&v)==nil&&v.HostBoot==sess.Boot&&v.Phase=="waiting"&&string(v.Reservation)=="null"&&v.Joined==0&&v.Connected==0&&v.Round==1&&v.StartAt==nil&&v.AdmissionOpen
     }
     ab:=old.StudentGate.TeacherAbort
     p:=studentHostRequalification{EvidenceID:"teacher-fixture-requal",EvidenceDigest:controlDigest([]byte("teacher-replacement:"+sess.Boot+":"+ab.Proof.EvidenceDigest)),AbortEvidenceDigest:ab.Proof.EvidenceDigest,ReceiptID:ab.ReceiptID,RoomID:firstRoom,Server:"s1",MatchID:ab.Proof.MatchID,OldBoot:old.ServerBoot,OldEpoch:old.ServerEpoch,NewBoot:sess.Boot,NewEpoch:sess.Epoch}
     if err:=m.recordTeacherHostRequalification(firstRoom,p,func(r Room,s Session,v studentHostRequalification)bool{return reflect.DeepEqual(r,old)&&s.Boot==sess.Boot&&s.Epoch==sess.Epoch&&v==p&&idle()});err!=nil{t.Log("teacher requal",err);return}
     if m.eligibleLocked("s1"){t.Log("teacher proof alone allowed reservation");return}
     approval:=studentHostActivation{EvidenceID:"teacher-fixture-activate",EvidenceDigest:controlDigest([]byte("teacher-activate:"+p.EvidenceDigest)),RequalificationDigest:p.EvidenceDigest}
     if err:=m.activateTeacherHost(firstRoom,approval,func(r Room,s Session,v studentHostActivation)bool{
      _,offerErr:=ps.TeacherOfferSnapshot(fence,teacherOffer.OfferID)
      return offerErr!=nil&&teacherOffer.Closed&&v==approval&&s.Boot==sess.Boot&&s.Epoch==sess.Epoch&&r.StudentGate.TeacherRequalification!=nil&&idle()
     });err!=nil{t.Log("teacher activation",err);return}
     if !m.eligibleLocked("s1"){return}
     n:=m.now().UnixMilli()
     teacherOffer=policy.TeacherOffer{Fence:fence,Sequence:teacherOffer.Sequence+1,OfferID:"teacher-offer2",MatchID:"teacher-match2",GameID:frozenGameID(game),RosterRevision:rosterRevision,Members:[]string{"s1","s2"},IssuedAt:n,ValidUntil:n+25000,StartBy:n+60000,StopAt:n+180000}
     if err:=ps.PublishTeacherOffer(teacherOffer,true);err!=nil{t.Log("second teacher offer",err);return}
     if err:=teacherAuth.reserveTeacherOffer(Room{ID:secondRoom,Server:"s1",Game:game,Seats:seats},fence,teacherOffer.OfferID);err!=nil{t.Log("second teacher reserve",err);return}
     room=secondRoom
     a:=m.data.Rooms[room].StudentGate.Admission
     roster:=[]map[string]any{};for _,x:=range a.Members{roster=append(roster,map[string]any{"number":x.Number,"name":x.Name})}
     raw,_:=json.Marshal(map[string]any{"mode":"individual","classes":[]any{map[string]any{"label":"가상","capacity":2,"roster":roster}},"durationMs":duration,"expected":2})
     if _,err:=m.controlSetup(room,raw);err!=nil{t.Log("second teacher setup",err);return}
     if err:=teacherAuth.prepareTeacherOffer(room);err!=nil{t.Log("second teacher prepare",err);return}
     if err:=renew();err!=nil{t.Log("second teacher policy",err);return}
     rearmed=true;state="rearmed"
     t.Log("TEACHER_ACTUAL_SUCCESSOR_ACTIVATION_PASS: real replacement process, verified empty result store and signed idle state")
    }()
   case "teacher-finish":
    if roomState,ok:=m.studentStartSnapshot(room);ok{diagnoseExtraResult(t,m,roomState)}
    if !teacher{break}
    m.mu.RLock();seen:=m.sessions["s1"].Seen;m.mu.RUnlock()
    if m.now().UnixMilli()-seen>=5000{if e=m.discover("s1",student);e!=nil{t.Log("teacher finish discovery",e);break}}
    m.recoverServerResults("s1")
    r,ok:=m.studentStartSnapshot(room);if !ok{break}
    state="pending"
    if r.Complete&&!r.Active&&!r.Quarantined&&r.StudentGate.TeacherResult!=nil{
     m.mu.RLock();x:=m.data.Results[r.ResultID];allowed:=studentACKAllowed(m.data,r,x.ID,x.GameDigest);m.mu.RUnlock()
     if x.Acked&&allowed{state="free"}
    }
   case "teacher-terminal-restart":
    if !teacher||teacherTerminalRestores!=0{break}
    endpointMu.Lock()
    func(){
     defer endpointMu.Unlock()
     before,ok:=m.studentStartSnapshot(room);if !ok||!before.Complete||before.Active||before.Quarantined||before.StudentGate.TeacherResult==nil{return}
     next,err:=openMain(filepath.Join(dir,"p5.json"),cfg);if err!=nil{t.Log("teacher terminal reopen",err);return}
     if err=next.discover("s1",student);err!=nil{t.Log("teacher terminal rediscover",err);return}
     m=next
     nextHandler,nextLobby,err:=makeEndpoint();if err!=nil{t.Log("teacher terminal endpoint",err);return}
     bridge=frozenStudentLobby{m,nextLobby};gate.bridge=bridge
     m.recoverServerResults("s1")
     after,ok:=m.studentStartSnapshot(room);if !ok||!reflect.DeepEqual(before,after)||!m.eligibleLocked("s1"){t.Log("teacher terminal changed");return}
     // Test-owned board closes the original offer, without unlocking leisure.
     n:=m.now().UnixMilli();teacherOffer.Sequence++;teacherOffer.IssuedAt=n;teacherOffer.ValidUntil=n+10000;teacherOffer.Closed=true
     if err=ps.PublishTeacherOffer(teacherOffer,true);err!=nil{t.Log("teacher close",err);return}
     if err=renew();err!=nil{t.Log("teacher leisure renewal",err);return}
     h=nextHandler;teacherTerminalRestores++;state="restored"
    }()
   case "freeze":
    if e=renew();e!=nil{t.Log("policy renew",e);break}
    if e=gate.assign(room,st.id,2*seats);e!=nil{t.Log("assign",e);break}
    // The host roster is generated from the frozen authenticated allocation,
    // not from browser data or a test-supplied attempt ID.
    a:=m.data.Rooms[room].StudentGate.Admission
    if _,e=m.controlSetup(room,setup);e==nil{t.Fatal("unlinked setup accepted")}
    roster:=[]map[string]any{};for _,x:=range a.Members{roster=append(roster,map[string]any{"number":x.Number,"name":x.Name})}
    raw,_:=json.Marshal(map[string]any{"mode":"individual","classes":[]any{map[string]any{"label":"가상","capacity":seats,"roster":roster}},"durationMs":duration,"expected":seats})
    if _,e=m.controlSetup(room,raw);e!=nil{t.Log("setup",e);break}
    if e=m.prepareStudentAdmission(room,2*seats,policyRevision,nowMs+110000,true);e!=nil{t.Log("prepare",e);break}
    state="frozen"
   case "restart":
    // No request served while reconstructing the P5 and phone API objects.
    // Real signed game host remains alive; registration and policy publisher
    // remain test-owned. No claim of a physical phone reboot.
    endpointMu.Lock()
    func(){
     defer endpointMu.Unlock()
     before,ok:=m.studentStartSnapshot(room);if !ok||before.StudentGate.ChargeIntent!=nil||dispatches!=0||reads!=0||ends!=0||restarts!=0{t.Log("unexpected restart state");return}
     next,err:=openMain(filepath.Join(dir,"p5.json"),cfg);if err!=nil{t.Log("reopen",err);return}
     if err=next.discover("s1",student);err!=nil{t.Log("rediscover",err);return}
     m=next
     nextHandler,nextLobby,err:=makeEndpoint();if err!=nil{t.Log("rebuild endpoint",err);return}
     bridge=frozenStudentLobby{m,nextLobby};gate.bridge=bridge
     if _,ok:=gate.permits(before);ok{t.Log("missing lobby authorized");return}
     if err=renew();err!=nil{t.Log("renew",err);return}
     if err=gate.restoreFrozen(room);err!=nil{t.Log("restore",err);return}
     if err=gate.restoreFrozen(room);err!=nil{t.Log("restore replay",err);return}
     after,ok:=m.studentStartSnapshot(room);if !ok||!reflect.DeepEqual(before,after){t.Log("durable match changed");return}
     h=nextHandler;starter.m=m;settler.m=m;settler.closeLobby=bridge.close
     restarts++;state="restored"
     t.Log("FROZEN_BROWSER_RESTORE_PASS: P5 and phone API recreated, original durable room unchanged, no debit")
    }()
   case "charge-restart":
    // Board debit has committed but its reply was lost. Recreate P5 and
    // the phone API. No student requests served until read-only recovery.
    endpointMu.Lock()
    func(){
     defer endpointMu.Unlock()
     before,ok:=m.studentStartSnapshot(room);if !ok||before.StudentGate.ChargeIntent==nil||before.StudentGate.Payment!=nil||before.Active||dispatches!=1||reads!=0||ends!=0||chargeRestarts!=0{t.Log("unexpected charge restart state");return}
     debits:=seats;if fee==0{debits=0};l.balance(t,seats,40-fee,40-fee,debits,0)
     next,err:=openMain(filepath.Join(dir,"p5.json"),cfg);if err!=nil{t.Log("charge reopen",err);return}
     if err=next.discover("s1",student);err!=nil{t.Log("charge rediscover",err);return}
     m=next
     nextHandler,nextLobby,err:=makeEndpoint();if err!=nil{t.Log("charge endpoint",err);return}
     bridge=frozenStudentLobby{m,nextLobby};gate.bridge=bridge
     if err=gate.restoreFrozen(room);err==nil{t.Log("unsafe pre-charge restore");return}
     if err=renew();err!=nil{t.Log("charge policy renew",err);return}
     if err=gate.restoreCharged(room,plan,func(_ Room,c studentChargeIntent)(studentBoardCharge,error){
      if c!=*before.StudentGate.ChargeIntent{t.Fatal("charge intent changed")}
      reads++;return board(l.proof(t,"charge",map[string]any{"readOnly":true})),nil
     });err!=nil{t.Log("charge recovery",err);return}
     after,ok:=m.studentStartSnapshot(room);if !ok||after.Active||after.StudentGate.Payment==nil||after.StudentGate.Payment.TxID!=before.StudentGate.ChargeIntent.TxID{t.Log("charge recovery identity");return}
     // Payment import is the only allowed durable room change.
     copy:=cloneState(persisted{Rooms:map[string]Room{room:after}}).Rooms[room];copy.StudentGate.Payment=nil
     if !reflect.DeepEqual(before,copy)||dispatches!=1||reads!=1{t.Log("charge recovery changed match");return}
     h=nextHandler;starter.m=m;settler.m=m;settler.closeLobby=bridge.close
     chargeRestarts++;state="restored"
     t.Log("CHARGE_BROWSER_RESTORE_PASS: lost debit reply, P5 and phone API recreated, exact original receipt read only, no start or duplicate debit")
    }()
   case "start":if e=renew();e!=nil{t.Log("policy renew",e);break};if e=m.discover("s1",student);e==nil{state,_=starter.advance(room,plan)}else{t.Logf("start discovery failed: %v",e)}
   case "kill-host":
    if !fault{break}
    endpointMu.Lock()
    func(){
     defer endpointMu.Unlock()
     before,ok:=m.studentStartSnapshot(room);if !ok||!before.Active||before.Complete||before.StudentGate.Payment==nil||ends!=0{return}
     // The test owns the exact isolated subprocess. This is NOT a production
     // death detector. Require observed process exit and no result files.
     if err:=cmd.Process.Kill();err!=nil{t.Log("kill",err);return}
     if err:=cmd.Wait();err==nil||cmd.ProcessState==nil||cmd.ProcessState.Success(){t.Log("exit not confirmed",err);return}
     // Hockey persists immutable membership before starting a duel.
     // Only the exact original class manifest is allowed; any result,
     // partial write, unknown file, corrupt manifest or directory blocks refund.
     evidence,err:=isolatedNoResultEvidence(resultDir,before,hockey);if err!=nil{t.Log("result evidence uncertain",err);return}
     t.Log("NO_RESULT_EVIDENCE",evidence)
     m.mu.RLock();hasResult:=false;for _,x:=range m.data.Results{if x.Room==room{hasResult=true}};m.mu.RUnlock()
     if hasResult{return}
     g:=before.StudentGate
     proof:=studentAbortProof{EvidenceID:"isolated-process-exit",EvidenceDigest:controlDigest([]byte(fmt.Sprintf("%s:%s:%d",before.ServerBoot,g.ChargeIntent.TxID,cmd.ProcessState.Pid())+":"+evidence)),MatchID:g.MatchID,TxID:g.ChargeIntent.TxID,HostBoot:before.ServerBoot,HostEpoch:before.ServerEpoch,GameSessionID:before.Binding.GameSessionID,SetupDigest:before.Binding.SetupDigest,Outcome:"confirmed-fault"}
     abort:=&studentAbortCoordinator{m:m,verify:func(r Room,p studentAbortProof)bool{return reflect.DeepEqual(r,before)&&p==proof},settle:func(_ Room,p studentAbortProof)(studentBoardCharge,error){
      ends++;v:=l.proof(t,"settle",map[string]any{"outcome":p.Outcome});if ends==1{return studentBoardCharge{},errStudentAbortPending};return board(v),nil
     },closeLobby:bridge.closeAborted}
     out,err:=abort.advance(room,proof);if err==nil||out!="pending"||ends!=1{t.Log("lost refund reply",out,err);return}
     fenced,ok:=m.studentStartSnapshot(room);if !ok||!studentAborted(fenced)||fenced.StudentGate.Abort.Status!=""||bridge.closeAborted(fenced)==nil{t.Log("premature fault cleanup");return}
     next,err:=openMain(filepath.Join(dir,"p5.json"),cfg);if err!=nil{t.Log("fault reopen",err);return}
     // Dead host must not be rediscovered or released. Preserve its fence.
     m=next
     nextHandler,nextLobby,err:=makeEndpoint();if err!=nil{t.Log("fault endpoint",err);return}
     bridge=frozenStudentLobby{m,nextLobby};gate.bridge=bridge
     if err=bridge.closeAborted(fenced);err==nil{t.Log("premature restored cleanup");return}
     abort.m=m;abort.closeLobby=bridge.closeAborted;starter.m=m
     abort.verify=func(Room,studentAbortProof)bool{return false} // exact persisted evidence only
     out,err=abort.advance(room,proof);if err!=nil||out!="refunded"||ends!=2{t.Log("recovered refund",out,err);return}
     if out,err=abort.advance(room,proof);err!=nil||out!="refunded"||ends!=2{t.Log("abort replay",out,err);return}
     if _,err=starter.advance(room,plan);err==nil||m.eligibleLocked("s1"){t.Log("start after fault");return}
     if err=renew();err!=nil{t.Log("fixture policy renew",err);return}
     h=nextHandler;faultRestarts++
     t.Log("FAULT_TERMINAL_RESTORE_PASS: lost refund reply, P5 and API recreated, exact refund and closed lobby, host remains quarantined")
     state="refunded"
    }()
   case "rearm":
    if !fault||rearmed{break}
    endpointMu.Lock()
    func(){
     defer endpointMu.Unlock()
     old,ok:=m.studentStartSnapshot(firstRoom);if !ok||!studentAborted(old)||old.StudentGate.Abort.Status!="refunded"||cmd.ProcessState==nil||cmd.ProcessState.Success()||m.eligibleLocked("s1"){t.Log("rearm prerequisite");return}
     if err:=bridge.closeAborted(old);err!=nil{t.Log("old lobby cleanup",err);return}
     nextDir:=filepath.Join(dir,"replacement-results")
     write(controlPath,map[string]any{"bind":control,"cert":certPath,"key":keyPath,"controlSecret":controlSecret,"receiptDir":filepath.Join(dir,"replacement-receipts")})
     replacement:=exec.Command(bin,mode)
     for _,v:=range cmd.Env{if !strings.HasPrefix(v,"HOJA_RESULT_DIR="){replacement.Env=append(replacement.Env,v)}}
     replacement.Env=append(replacement.Env,"HOJA_RESULT_DIR="+nextDir);replacement.Stdout=io.Discard;replacement.Stderr=io.Discard
     if err:=replacement.Start();err!=nil{t.Log("replacement start",err);return}
     cmd=replacement
     limit:=time.Now().Add(20*time.Second)
     for{err:=m.discover("s1",student);if err==nil{break};if time.Now().After(limit){t.Log("replacement discovery",err);return};time.Sleep(100*time.Millisecond)}
     sess:=m.sessions["s1"]
     if sess.Boot==old.ServerBoot||m.eligibleLocked("s1"){t.Log("unsafe discovery");return}
     // Discovery may update the quarantine reason but not the original outcome.
     refreshed,ok:=m.studentStartSnapshot(firstRoom);if !ok||!studentAborted(refreshed)||!reflect.DeepEqual(refreshed.StudentGate,old.StudentGate)||refreshed.ServerBoot!=old.ServerBoot||refreshed.ServerEpoch!=old.ServerEpoch{t.Log("old outcome changed during discovery");return};old=refreshed
     // Signed empty-host status, plus test-owned process lifecycle and a
     // fresh result store. The production Android supervisor is not involved.
     idle:=func()bool{
      out,err:=m.callGameControl("s1",secondRoom,"status",json.RawMessage("{}"),"",sess)
      var v struct{HostBoot,Phase string;Reservation json.RawMessage;Joined,Connected,Round int;StartAt *float64;AdmissionOpen bool}
      return err==nil&&out.Status=="ok"&&uniqueControlJSON(out.Payload)==nil&&json.Unmarshal(out.Payload,&v)==nil&&v.HostBoot==sess.Boot&&v.Phase=="waiting"&&string(v.Reservation)=="null"&&v.Joined==0&&v.Connected==0&&v.Round==1&&v.StartAt==nil&&v.AdmissionOpen
     }
     if !idle(){t.Log("replacement not idle");return}
     if entries,err:=os.ReadDir(nextDir);err!=nil||len(entries)!=0{t.Log("replacement result store",err,len(entries));return}
     ab:=old.StudentGate.Abort
     p:=studentHostRequalification{EvidenceID:"fixture-requalify",EvidenceDigest:controlDigest([]byte("replacement:"+sess.Boot+":"+sess.Epoch+":"+ab.Proof.EvidenceDigest)),AbortEvidenceDigest:ab.Proof.EvidenceDigest,ReceiptID:ab.ReceiptID,RoomID:firstRoom,Server:"s1",MatchID:ab.Proof.MatchID,TxID:ab.Proof.TxID,OldBoot:old.ServerBoot,OldEpoch:old.ServerEpoch,NewBoot:sess.Boot,NewEpoch:sess.Epoch}
     if err:=m.recordStudentHostRequalification(firstRoom,p,func(r Room,s Session,v studentHostRequalification)bool{return reflect.DeepEqual(r,old)&&s.Boot==sess.Boot&&s.Epoch==sess.Epoch&&v==p&&idle()});err!=nil{t.Log("requalification",err);return}
     if m.eligibleLocked("s1")||m.reserveStudent(Room{ID:secondRoom,Server:"s1",Game:game,Seats:2},"match2",true)==nil{t.Log("proof alone allowed reserve");return}
     approval:=studentHostActivation{EvidenceID:"fixture-activate",EvidenceDigest:controlDigest([]byte("activate:"+p.EvidenceDigest)),RequalificationDigest:p.EvidenceDigest}
     if err:=m.activateStudentHost(firstRoom,approval,func(r Room,s Session,v studentHostActivation)bool{return v==approval&&s.Boot==sess.Boot&&s.Epoch==sess.Epoch&&r.StudentGate.Abort.Requalification!=nil&&bridge.closeAborted(r)==nil&&idle()});err!=nil{t.Log("activate",err);return}
     if !m.eligibleLocked("s1"){t.Log("activated host unavailable");return}
     if err:=m.reserveStudent(Room{ID:secondRoom,Server:"s1",Game:game,Seats:2},"match2",true);err!=nil{t.Log("second reserve",err);return}
     room=secondRoom
     if err:=renew();err!=nil{t.Log("policy renew",err);return}
     starter=&studentMatchStarter{m:m,fresh:gate.fresh,charge:func(r Room,c studentChargeIntent,dispatch bool)(studentBoardCharge,error){
      if !dispatch||r.ID!=secondRoom||c.TxID==ab.Proof.TxID{t.Fatal("wrong successor debit")}
      secondCharges++;l.call(t,"next",map[string]any{"slot":"second","n":2,"fee":fee,"matchId":"match2","txId":c.TxID,"policyRevision":policyRevision},&init)
      return board(l.proof(t,"charge",map[string]any{"slot":"second"})),nil
     }}
     settler=&studentMatchSettler{m:m,closeLobby:bridge.close,settle:func(r Room,i studentSettlementIntent)(studentBoardCharge,error){
      if r.ID!=secondRoom||i.MatchID!="match2"||i.TxID==ab.Proof.TxID{t.Fatal("wrong successor settlement")}
      secondEnds++;return board(l.proof(t,"settle",map[string]any{"slot":"second","outcome":i.Outcome})),nil
     }}
     rearmed=true;state="rearmed"
     t.Log("SUCCESSOR_ACTIVATION_PASS: new actual process, signed idle status, exact durable activation, new match reserved")
    }()
   case "finish-terminal-restart":
    // The board committed settlement but its first reply was discarded.
    // Reopen P5 and recreate the phone API with no volatile room, then
    // retry the exact terminal transaction and ACK before exposing it.
    endpointMu.Lock()
    func(){
     defer endpointMu.Unlock()
     before,ok:=m.studentStartSnapshot(room);if !ok||!before.Complete||before.StudentGate.SettlementIntent==nil||before.StudentGate.Settlement!=nil||ends!=1||dispatches!=1||reads!=1||terminalRestarts!=0{t.Log("unexpected terminal restart state");return}
     debits:=seats;if fee==0{debits=0};l.balance(t,seats,40-fee,40-fee,debits,0)
     next,err:=openMain(filepath.Join(dir,"p5.json"),cfg);if err!=nil{t.Log("terminal reopen",err);return}
     if err=next.discover("s1",student);err!=nil{t.Log("terminal rediscover",err);return}
     m=next
     nextHandler,nextLobby,err:=makeEndpoint();if err!=nil{t.Log("terminal endpoint",err);return}
     bridge=frozenStudentLobby{m,nextLobby};gate.bridge=bridge
     if err=gate.restoreFrozen(room);err==nil{t.Log("terminal room reopened");return}
     if err=bridge.close(before);err==nil{t.Log("premature terminal cleanup");return}
     if err=renew();err!=nil{t.Log("terminal policy renew",err);return}
     starter.m=m;settler.m=m;settler.closeLobby=bridge.close
     state,err=settler.advance(room);if err!=nil||state!="settled"{t.Log("terminal recovery",state,err);state="error";return}
     after,ok:=m.studentStartSnapshot(room);if !ok||!after.Complete||after.StudentGate.Settlement==nil||!reflect.DeepEqual(before.StudentGate.ChargeIntent,after.StudentGate.ChargeIntent)||!reflect.DeepEqual(before.StudentGate.Payment,after.StudentGate.Payment)||!reflect.DeepEqual(before.StudentGate.SettlementIntent,after.StudentGate.SettlementIntent){t.Log("terminal identity changed");state="error";return}
     if retry,err:=settler.advance(room);retry!="settled"||err!=nil||ends!=2||dispatches!=1||reads!=1{t.Log("terminal replay",retry,err,ends);state="error";return}
     h=nextHandler;terminalRestarts++
     t.Log("TERMINAL_BROWSER_RESTORE_PASS: lost settlement reply, P5 and phone API recreated, original receipt and closed tombstone, no duplicate debit")
    }()
   case "finish":
    if roomState,ok:=m.studentStartSnapshot(room);ok{diagnoseExtraResult(t,m,roomState)}
    // The synthetic board remains connected during this normal-match test.
    // Renew the short policy lease, without changing its semantic revision.
    if m.now().UnixMilli()-snap.IssuedAt>=5000{if e=renew();e!=nil{t.Log("policy heartbeat failed",e);st.reply<-"error";continue}}
    // Do not rediscover on each result poll (the host limits discovery
    // requests to 16/s). Refresh only when the signed session is aging.
    m.mu.RLock();seen:=m.sessions["s1"].Seen;m.mu.RUnlock()
    if m.now().UnixMilli()-seen>=5000{if e=m.discover("s1",student);e!=nil{t.Logf("finish discovery failed: %v",e);st.reply<-"error";continue}}
    state,_=settler.advance(room);if state=="pending"&&ends==1{state="result-ready"}
   }
   st.reply<-state
  case <-ctx.Done():t.Fatal("interop timeout")
  }
 }
}

 // Test-only offline inspection after the exact isolated process has exited.
 // Do not interpret a filename suffix alone as proof of no result.
func isolatedNoResultEvidence(dir string,r Room,hockey bool)(string,error){
 entries,e:=os.ReadDir(dir)
 if e!=nil{if os.IsNotExist(e)&&!hockey{return "empty",nil};return "",e}
 if !hockey{if len(entries)==0{return "empty",nil};return "",fmt.Errorf("unexpected result store entries: %d",len(entries))}
 if r.Binding==nil||r.StudentGate==nil||r.StudentGate.Admission==nil||len(entries)!=1{return "",fmt.Errorf("unexpected hockey store entries: %d",len(entries))}
 id:=r.Binding.GameSessionID
 name:=id+".class-binding.json"
 entry:=entries[0];if entry.Name()!=name||!entry.Type().IsRegular(){return "",fmt.Errorf("unexpected hockey entry: %s",entry.Name())}
 raw,e:=os.ReadFile(filepath.Join(dir,name));if e!=nil{return "",e}
 if len(raw)>16384||uniqueControlJSON(raw)!=nil{return "",fmt.Errorf("invalid manifest")}
 var v struct{
  Schema int `json:"schema"`
  ClassSessionID string `json:"classSessionId"`
  Duels []struct{SessionID string `json:"sessionId"`;Numbers [2]int `json:"numbers"`;PlayerIDs [2]string `json:"playerIds"`} `json:"duels"`
 }
 d:=json.NewDecoder(strings.NewReader(string(raw)));d.DisallowUnknownFields()
 if e=d.Decode(&v);e!=nil||v.Schema!=1||v.ClassSessionID!=id||len(v.Duels)*2!=r.Seats{return "",fmt.Errorf("manifest mismatch")}
 if d.Decode(new(any))!=io.EOF{return "",fmt.Errorf("manifest trailing data")}
 members:=r.StudentGate.Admission.Members
 sessions,players:=map[string]bool{id:true},map[string]bool{}
 for i,x:=range v.Duels{
  if !hex48(x.SessionID)||sessions[x.SessionID]||x.Numbers[0]!=members[2*i].Number||x.Numbers[1]!=members[2*i+1].Number{return "",fmt.Errorf("duel binding mismatch")}
  sessions[x.SessionID]=true
  for _,p:=range x.PlayerIDs{if !hex48(p)||players[p]{return "",fmt.Errorf("invalid duel player")};players[p]=true}
 }
 return "class-binding-only:"+controlDigest(raw),nil
}

func diagnoseExtraResult(t *testing.T,m *Main,r Room){
 if r.Binding==nil||r.Complete||!r.Active{return}
 raw,e:=m.controlStatus(r.ID);if e!=nil{return};var status struct{Phase string}
 if json.Unmarshal(raw,&status)!=nil||status.Phase!="finished"{return}
 m.mu.RLock();sess:=m.sessions[r.Server];m.mu.RUnlock()
 rid:=r.Binding.GameSessionID+"-1";body,_:=json.Marshal(map[string]string{"resultId":rid})
 out,e:=m.callGameControl(r.Server,r.ID,"results",body,"",sess);if e!=nil||out.Status!="ok"{t.Log("EXTRA_RESULT_DIAGNOSTIC unavailable",r.Game);return}
 var got struct{RecordJSON,Digest string};if json.Unmarshal(out.Payload,&got)!=nil{return}
 envelope,_:=json.Marshal(map[string]any{"schema":1,"reservationId":r.ID,"recordJson":got.RecordJSON})
 t.Log("EXTRA_RESULT_DIAGNOSTIC",r.Game,"valid",validGameResult(r,rid,envelope))
}

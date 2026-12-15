// Synthetic-only policy simulator. No transport, auth, real ledger, or operating game access.
export function createTrial(fixture, restored=null) {
  const clone=x=>JSON.parse(JSON.stringify(x));
  const fail=msg=>{throw Error(msg)};
  const ok=(x,msg)=>{if(!x)fail(msg)};
  const finite=n=>Number.isSafeInteger(n)&&n>=0;
  const by=(list,id)=>list.find(x=>x.id===id);
  const s=restored?clone(restored):{now:fixture.now,serial:0,classes:clone(fixture.classes),students:clone(fixture.students),games:clone(fixture.games),devices:{},drafts:{},rooms:[],matches:[],transactions:[],teacherOffers:{},log:[]};
  const next=p=>p+"-"+(++s.serial);
  const log=(type,id)=>s.log.push({type,id,at:s.now});
  const cls=id=>{const c=by(s.classes,id);ok(c,"UNKNOWN_CLASS");return c};
  const student=id=>{const st=by(s.students,id);ok(st,"UNKNOWN_STUDENT");return st};
  const game=id=>{const g=by(s.games,id);ok(g,"UNKNOWN_GAME");return g};
  const room=id=>{const r=by(s.rooms,id);ok(r,"UNKNOWN_ROOM");return r};
  const match=id=>{const m=by(s.matches,id);ok(m,"UNKNOWN_MATCH");return m};
  const identity=device=>{ok(Object.hasOwn(s.devices,device),"UNREGISTERED");return student(s.devices[device])};
  const bound=id=>Object.values(s.devices).includes(id);
  const policy=(st,g,mode)=>{
    const c=cls(st.classId),p=c.policies[g.id]?.[mode];
    ok(c.phone&&c.ledger,"OFFLINE");
    ok(!s.teacherOffers[c.id],"TEACHER_PRIORITY");
    ok(p?.allowed===true&&finite(p.price),"GAME_DISABLED");
    ok(finite(c.warningAt)&&finite(c.stopAt)&&c.stopAt===c.warningAt+30000,"INVALID_TIME_POLICY");
    ok(s.now<c.warningAt,"LESSON_WARNING");
    return {price:p.price,warningAt:c.warningAt,stopAt:c.stopAt,school:c.school};
  };
  const busy=id=>s.matches.some(m=>m.players.includes(id)&&["playing","recovering"].includes(m.state))||s.rooms.some(r=>r.members.includes(id)&&r.state==="waiting");
  const checkInput=(g,mode,input)=>ok(g.inputs[mode]?.includes(input),"INPUT_UNSUPPORTED");
  const ensureFree=(st,g,mode,input)=>{checkInput(g,mode,input);return policy(st,g,mode)};
  const setRegistration=(classId,enabled)=>{const c=cls(classId);c.registration=enabled===true;if(!enabled){for(const [k,d] of Object.entries(s.drafts))if(d.classId===classId)delete s.drafts[k]}};
  const select=(device,classId,studentId)=>{
    ok(typeof device==="string"&&device.startsWith("fixture-"),"SYNTHETIC_DEVICE_ONLY");
    const c=cls(classId),st=student(studentId);ok(c.registration&&c.phone,"REGISTRATION_CLOSED");ok(st.classId===classId,"WRONG_CLASS");
    ok(!Object.hasOwn(s.devices,device)&&!bound(studentId),"ALREADY_REGISTERED");
    s.drafts[device]={classId,studentId,confirmed:0};return clone(s.drafts[device]);
  };
  const confirm=(device)=>{
    const d=s.drafts[device];ok(d,"NO_SELECTION");const c=cls(d.classId);ok(c.registration&&c.phone,"REGISTRATION_CLOSED");ok(!Object.hasOwn(s.devices,device)&&!bound(d.studentId),"ALREADY_REGISTERED");
    if(++d.confirmed===2){s.devices[device]=d.studentId;delete s.drafts[device];log("registered",d.studentId);return {registered:true,studentId:d.studentId}}return {registered:false,remaining:1};
  };
  const revoke=(classId,device)=>{
    const st=identity(device);ok(st.classId===classId,"WRONG_CLASS");
    ok(!busy(st.id),"ACTIVE_GAME_OR_ROOM");delete s.devices[device];delete s.drafts[device];log("revoked",st.id);
  };
  const list=(device,scope,gid)=>{
    const st=identity(device),c=cls(st.classId);ok(["class","school"].includes(scope),"BAD_SCOPE");game(gid);
    return clone(s.rooms.filter(r=>r.state==="waiting"&&r.gameId===gid&&r.school===c.school&&(scope==="class"?r.ownerClass===c.id:(r.ownerClass===c.id||r.scope==="school"))));
  };
  const openRoom=(device,gid,input,scope,capacity,name)=>{
    const st=identity(device),g=game(gid),p=ensureFree(st,g,"friends",input);
    ok(!busy(st.id),"ALREADY_BUSY");ok(["class","school"].includes(scope),"BAD_SCOPE");
    ok(g.capacities.includes(capacity),"BAD_CAPACITY");
    ok(typeof name==="string"&&name.trim().length>0&&name.length<=24,"BAD_NAME");
    const r={id:next("room"),gameId:gid,school:p.school,owner:st.id,ownerClass:st.classId,scope,capacity,name:name.trim(),members:[st.id],inputs:{[st.id]:input},ready:[],state:"waiting"};s.rooms.push(r);return r.id;
  };
  const join=(device,rid,input)=>{
    const st=identity(device),r=room(rid),g=game(r.gameId),p=ensureFree(st,g,"friends",input);
    ok(r.state==="waiting"&&r.members.length<r.capacity,"ROOM_UNAVAILABLE");ok(p.school===r.school&&(r.scope==="school"||st.classId===r.ownerClass),"SCOPE_DENIED");
    ok(!busy(st.id),"ALREADY_BUSY");r.members.push(st.id);r.inputs[st.id]=input;
  };
  const ready=(device,rid,value=true)=>{
    const st=identity(device),r=room(rid);ok(r.state==="waiting"&&r.members.includes(st.id),"NOT_MEMBER");ensureFree(st,game(r.gameId),"friends",r.inputs[st.id]);
    r.ready=r.ready.filter(x=>x!==st.id);if(value)r.ready.push(st.id);
  };
  const leave=(device,rid)=>{
    const st=identity(device),r=room(rid);ok(r.state==="waiting"&&r.members.includes(st.id),"NOT_MEMBER");
    if(r.owner===st.id){r.state="cancelled";return}r.members=r.members.filter(x=>x!==st.id);r.ready=r.ready.filter(x=>x!==st.id);delete r.inputs[st.id];
  };
  const settle=(m,reason)=>{
    if(!["playing","recovering"].includes(m.state))return false;
    ok(["normal","server-fault","start-failure","unconfirmed","time-limit","voluntary"].includes(reason),"BAD_REASON");
    m.reason=reason;m.endedAt=s.now;
    // Trial policy: normal and time-limit retain debit, early voluntary uses original 10s rule.
    // Time-limit treatment and settlement grace remain open product parameters.
    const refund=["server-fault","start-failure","unconfirmed"].includes(reason)||(reason==="voluntary"&&s.now-m.startedAt<10000);
    m.state=refund?"refunded":"settled";
    for(const t of s.transactions.filter(t=>t.matchId===m.id&&t.state==="pending")){if(refund)student(t.studentId).balance+=t.amount;t.state=refund?"refunded":"settled";t.reason=reason}
    log("settle:"+reason,m.id);return true;
  };
  const start=(players,g,mode,inputs,r=null)=>{
    const policies=players.map(id=>{const st=student(id);ok(bound(id),"UNREGISTERED");return ensureFree(st,g,mode,inputs[id])});
    const warningAt=Math.min(...policies.map(p=>p.warningAt)),stopAt=Math.min(...policies.map(p=>p.stopAt));
    ok(policies.every(p=>p.school===policies[0].school),"SCOPE_DENIED");
    players.forEach((id,i)=>ok(student(id).balance>=policies[i].price,"INSUFFICIENT_COINS"));
    // In-memory fixture transaction only: never a claim of cross-ledger atomicity in production.
    const m={id:next("match"),gameId:g.id,mode,players:[...players],state:"playing",startedAt:s.now,warningAt,stopAt,settleBy:null,hostOnline:true,reason:null};
    players.forEach((id,i)=>{const st=student(id),amount=policies[i].price;st.balance-=amount;s.transactions.push({id:next("tx"),matchId:m.id,studentId:id,classId:st.classId,amount,state:"pending"})});
    s.matches.push(m);if(r)r.state="started";log("start",m.id);return m.id;
  };
  const solo=(device,gid,input)=>{const st=identity(device),g=game(gid);ok(!busy(st.id),"ALREADY_BUSY");return start([st.id],g,"solo",{[st.id]:input})};
  const startRoom=(device,rid)=>{
    const st=identity(device),r=room(rid);ok(r.owner===st.id&&r.state==="waiting","NOT_HOST");ok(r.members.length===r.capacity&&r.members.every(id=>r.ready.includes(id)),"NOT_READY");
    ok(r.members.every(id=>!s.matches.some(m=>m.players.includes(id)&&["playing","recovering"].includes(m.state))),"ALREADY_BUSY");return start(r.members,game(r.gameId),"friends",r.inputs,r);
  };
  const setLinks=(classId,phone,ledger)=>{const c=cls(classId);c.phone=phone===true;c.ledger=ledger===true};
  const hostLost=(mid,graceMs)=>{const m=match(mid);if(!["playing","recovering"].includes(m.state)||m.mode==="solo")return false;ok(finite(graceMs)&&graceMs>0,"BAD_GRACE");if(m.state==="recovering")return false;m.state="recovering";m.hostOnline=false;m.settleBy=s.now+graceMs;return true};
  const hostRestored=mid=>{const m=match(mid);if(m.state!=="recovering"||s.now>=m.settleBy||s.now>=m.stopAt)return false;m.state="playing";m.hostOnline=true;m.settleBy=null;return true};
  const result=(mid,source,reason="normal")=>{
    const m=match(mid);if(!["playing","recovering"].includes(m.state))return false;
    ok(source===(m.mode==="solo"?"fixture-local":"fixture-host"),"UNTRUSTED_RESULT");
    ok(["normal","server-fault","start-failure","voluntary"].includes(reason),"BAD_REASON");
    return settle(m,reason);
  };
  const advance=now=>{
    ok(finite(now)&&now>=s.now,"CLOCK_REGRESSION");s.now=now;
    for(const m of s.matches){
      if(m.state==="recovering"&&now>=Math.min(m.settleBy,m.stopAt)){settle(m,"unconfirmed");continue}
      if(m.state==="playing"&&now>=m.stopAt)settle(m,"time-limit");
    }
    for(const r of s.rooms)if(r.state==="waiting"&&r.members.some(id=>{const c=cls(student(id).classId);return now>=c.warningAt||!!s.teacherOffers[c.id]}))r.state="cancelled";
  };
  const offer=(classId,id)=>{cls(classId);if(id)s.teacherOffers[classId]=id;else delete s.teacherOffers[classId];for(const r of s.rooms)if(r.state==="waiting"&&r.members.some(x=>student(x).classId===classId)&&id)r.state="cancelled"};
  const phase=mid=>{const m=match(mid);return !["playing","recovering"].includes(m.state)?m.state:s.now>=m.warningAt?"warning":m.state};
  return {snapshot:()=>clone(s),setRegistration,select,confirm,revoke,list,openRoom,join,ready,leave,solo,startRoom,setLinks,hostLost,hostRestored,result,advance,offer,phase};
}
export function sampleFixture(){
 const p=(price)=>({solo:{allowed:true,price},friends:{allowed:true,price}});
 return {now:0,classes:[{id:"a",school:"school-1",phone:true,ledger:true,registration:false,warningAt:480000,stopAt:510000,policies:{bubble:p(5),stairs:p(0)}},{id:"b",school:"school-1",phone:true,ledger:true,registration:false,warningAt:420000,stopAt:450000,policies:{bubble:p(3),stairs:p(2)}},{id:"c",school:"school-2",phone:true,ledger:true,registration:false,warningAt:480000,stopAt:510000,policies:{bubble:p(1)}}],students:[{id:"a1",classId:"a",number:1,name:"가상 학생 A",balance:50},{id:"a2",classId:"a",number:2,name:"가상 학생 B",balance:50},{id:"b1",classId:"b",number:1,name:"가상 학생 C",balance:30},{id:"b2",classId:"b",number:2,name:"가상 학생 D",balance:1},{id:"c1",classId:"c",number:1,name:"가상 학생 E",balance:20}],games:[{id:"bubble",inputs:{solo:["touch","keyboard"],friends:["touch","keyboard"]},capacities:[2,4]},{id:"stairs",inputs:{solo:["touch","keyboard"],friends:["touch"]},capacities:[2,4]}]};
}

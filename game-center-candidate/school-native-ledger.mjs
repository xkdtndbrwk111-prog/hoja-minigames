// Actual canonical TTCoins candidate adapter, separate synthetic class files.
// No board transport, real authority, student route or host grant.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtempSync,readFileSync,writeFileSync,renameSync,rmSync,openSync,fsyncSync,closeSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {freezeSchoolSeats,schoolHostRoster,schoolSeatFor} from './school-seat-projection.mjs';
import {openSchoolDispatch} from './school-dispatch-journal.mjs';
import {planSchoolMatch,schoolChargeBarrier,planSchoolRecovery} from './school-match-plan.mjs';
const require=createRequire(import.meta.url),root=process.env.HOJA_LEDGER_ROOT;
assert.ok(root,'explicit synthetic adapter source required');
const A=require(resolve(root,'tools/game-center-ledger-candidate/adapter.cjs')),C=require(resolve(root,'runtime-src/system/coins.js'));
const hash=x=>createHash('sha256').update(x).digest('hex'),rev='a'.repeat(64),now=Date.UTC(2026,11,16),at=new Date(now).toISOString();
const [op,path,proofPath]=process.argv.slice(2),dir=resolve(path,'..');
const init=op==='prepare';
const saved=init?null:JSON.parse(readFileSync(path,'utf8'));
function fixture(kind){
 const matchId='match-'+kind,classes=['classA','classB'],fees=[3,5],members=classes.flatMap(classId=>['s1','s2'].map(studentId=>({school:'school1',classId,studentId,registrationRevision:rev})));
 const permits=classes.map((classId,i)=>({school:'school1',classId,matchId,gameId:'bubble',mode:'friends',available:true,boardId:'board'+i,policyRevision:'policy'+i,registrationRevision:rev,epoch:1,validUntil:now+20000,warningAt:now+60000+i*10000,stopAt:now+90000+i*10000,fee:fees[i],students:['s1','s2'].map(studentId=>({studentId,consented:true,balance:40}))}));
 const plan=planSchoolMatch({school:'school1',matchId,gameId:'bubble',capacity:4,now,members,permits});
 const intents=saved?.intents??plan.allocations.map(a=>({...a,matchId,txId:randomUUID(),compensationDispatched:false}));
 const ledgers=intents.map((i,index)=>{
  const students=i.ids.map((id,j)=>({id,name:'가상학생',number:j+1})),file=join(dir,kind+'-'+i.classId+'.jsonl');
  const encode=rows=>rows.map(e=>JSON.stringify(C.encodeEvent(e))).join('\n')+'\n';
  if(init)writeFileSync(file,encode([{at,cls:i.classId,type:'setting',enabled:true},...students.map(x=>({at,cls:i.classId,type:'grant',id:x.id,name:x.name,amount:40}))]));
  const q={txId:i.txId,matchId,cls:i.classId,gameId:'puzzle-bubble',mode:'friends',rosterRevision:rev,policyRevision:i.policyRevision,ids:i.ids};
  const authority={verified:true,cls:q.cls,txId:q.txId,matchId,intent:A.fingerprint(q),nowMs:now,allowed:true,policyRevision:q.policyRevision,warningAt:plan.warningAt,fee:i.fee,floor:C.FLOOR};
  const read=()=>{const raw=readFileSync(file,'utf8');return {raw,revision:hash(raw),seatRevision:rev,roster:{cls:i.classId,students}}};
  const store={read:async()=>read(),commit:async delta=>{const before=read();if(delta.revision!==before.revision||delta.seatRevision!==before.seatRevision)return false;writeFileSync(file+'.tmp',before.raw+delta.raw);renameSync(file+'.tmp',file);return true}};
  const proof=v=>({...i,state:v.state,receiptId:v.receiptId});
  return {charge:async()=>proof(await A.transact(store,q,'charge',authority)),read:()=>{const s=read(),v=A.plan({...s,events:A.parseStrict(s.raw)},q,'charge',{...authority,allowed:false});assert.equal(v.events.length,0);return proof(v)},finish:async outcome=>proof(await A.transact(store,q,'settle',{...authority,outcome})),balance:()=>{const events=A.parseStrict(read().raw);return {balances:i.ids.map(id=>C.balanceOf(C.stateOf(events,q.cls),id)),debits:events.filter(e=>e.type==='gc-v1-debit').length,credits:events.filter(e=>e.type==='gc-v1-credit').length}}}
 });
 const mapping=freezeSchoolSeats(plan,members.map((m,i)=>({...m,number:i%2+1,name:'가상학생',registrationProof:String(i+1).repeat(64)})));
 const host=init?null:(op==='charge'?JSON.parse(readFileSync(proofPath,'utf8')):saved.host);
 if(host)assert.equal(host.mappingDigest,mapping.digest);
 const path=join(dir,kind+'-journal.json');
 const load=()=>{try{return JSON.parse(readFileSync(path,'utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}};
 const store={load,cas:(old,next)=>{
  if(JSON.stringify(load())!==JSON.stringify(old))return false;
  const fd=openSync(path+'.tmp','w',0o600);try{writeFileSync(fd,JSON.stringify(next));fsyncSync(fd)}finally{closeSync(fd)}
  renameSync(path+'.tmp',path);const d=openSync(dir,'r');try{fsyncSync(d)}finally{closeSync(d)}return true;
 }};
 const open=()=>openSchoolDispatch({store,plan,mapping,host,txIds:intents.map(i=>i.txId)});
 return {plan,intents,ledgers,host,open,mapping,evidence:members.map((m,i)=>({...m,number:i%2+1,name:'가상학생',registrationProof:String(i+1).repeat(64)})),matchId};
}

// Separate Node processes for each step: the Go test verifies signed host
// replies and supplies exact bindings/results, not invented host observations.
const f=fixture('native'),denied=fn=>assert.throws(fn,/SCHOOL_DISPATCH_DENIED|SCHOOL_SEAT_DENIED/);
const persist=x=>{const fd=openSync(path+'.tmp','w',0o600);try{writeFileSync(fd,JSON.stringify(x));fsyncSync(fd)}finally{closeSync(fd)}renameSync(path+'.tmp',path);const d=openSync(dir,'r');try{fsyncSync(d)}finally{closeSync(d)}};
if(op==='prepare'){
 persist({mapping:f.mapping,roster:schoolHostRoster(f.mapping),seats:f.evidence.map(e=>schoolSeatFor(f.mapping,e)),intents:f.intents});
}else if(op==='charge'){
 let j=f.open(),[a,b]=f.intents.map(x=>x.txId);
 j.claimCharge(a,now);j.observeLedger(a,await f.ledgers[0].charge(),now);
 denied(()=>j.claimStart(now));j.claimCharge(b,now);await f.ledgers[1].charge(); // lose the second reply
 j=f.open();denied(()=>j.claimCharge(b,now));denied(()=>j.claimStart(now));j.observeLedger(b,f.ledgers[1].read(),now);
 const claim=j.claimStart(now);assert.equal(claim.sessionId,f.host.sessionId);assert.equal(claim.stopAt,f.plan.stopAt);
 persist({...saved,host:f.host});
 console.log('SCHOOL_NATIVE_LEDGER_CHARGE_BARRIER_PASS');
}else if(op==='started'){
 const j=f.open(),o=JSON.parse(readFileSync(proofPath,'utf8'));denied(()=>j.claimStart(now));j.observeHost(o,now);assert.equal(j.status(),'started');
}else if(op==='result'){
 let j=f.open(),o=JSON.parse(readFileSync(proofPath,'utf8')),[a,b]=f.intents.map(x=>x.txId);
 denied(()=>j.claimSettlement(a,now));denied(()=>j.observeResult({...o,rows:o.rows.slice(1)},now));
 j.observeResult(o,now);assert.equal(j.status(),'settling');
 j.claimSettlement(a,now);await f.ledgers[0].finish('normal'); // lose reply
 j=f.open();denied(()=>j.claimSettlement(a,now));j.observeLedger(a,f.ledgers[0].read(),now);
 j.claimSettlement(b,now);j.observeLedger(b,await f.ledgers[1].finish('normal'),now);
 j=f.open();assert.equal(j.status(),'settled');denied(()=>j.claimSettlement(b,now));
 assert.deepEqual(f.ledgers.map(l=>l.balance()),[{balances:[37,37],debits:2,credits:0},{balances:[35,35],debits:2,credits:0}]);
 console.log('SCHOOL_NATIVE_LEDGER_SETTLED_PASS');
}else throw Error('invalid operation');

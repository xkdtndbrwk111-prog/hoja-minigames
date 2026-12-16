// Actual canonical TTCoins candidate adapter, separate synthetic class files.
// No board transport, real authority, student route or host grant.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtempSync,readFileSync,writeFileSync,renameSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {planSchoolMatch,schoolChargeBarrier,planSchoolRecovery} from './school-match-plan.mjs';
const require=createRequire(import.meta.url),root=process.env.HOJA_LEDGER_ROOT;
assert.ok(root,'explicit synthetic adapter source required');
const A=require(resolve(root,'tools/game-center-ledger-candidate/adapter.cjs')),C=require(resolve(root,'runtime-src/system/coins.js'));
const hash=x=>createHash('sha256').update(x).digest('hex'),rev='a'.repeat(64),now=Date.UTC(2026,11,16),at=new Date(now).toISOString();
const dir=mkdtempSync(join(tmpdir(),'hoja-school-ledger-'));
function fixture(kind){
 const matchId='match-'+kind,classes=['classA','classB'],fees=[3,5],members=classes.flatMap(classId=>['s1','s2'].map(studentId=>({school:'school1',classId,studentId,registrationRevision:rev})));
 const permits=classes.map((classId,i)=>({school:'school1',classId,matchId,gameId:'bubble',mode:'friends',available:true,boardId:'board'+i,policyRevision:'policy'+i,registrationRevision:rev,epoch:1,validUntil:now+20000,warningAt:now+60000+i*10000,stopAt:now+90000+i*10000,fee:fees[i],students:['s1','s2'].map(studentId=>({studentId,consented:true,balance:40}))}));
 const plan=planSchoolMatch({school:'school1',matchId,gameId:'bubble',capacity:4,now,members,permits});
 const intents=plan.allocations.map(a=>({...a,matchId,txId:randomUUID(),compensationDispatched:false}));
 const ledgers=intents.map((i,index)=>{
  const students=i.ids.map((id,j)=>({id,name:'가상'+j,number:j+1})),file=join(dir,kind+'-'+i.classId+'.jsonl');
  const encode=rows=>rows.map(e=>JSON.stringify(C.encodeEvent(e))).join('\n')+'\n';
  writeFileSync(file,encode([{at,cls:i.classId,type:'setting',enabled:true},...students.map(x=>({at,cls:i.classId,type:'grant',id:x.id,name:x.name,amount:40}))]));
  const q={txId:i.txId,matchId,cls:i.classId,gameId:'puzzle-bubble',mode:'friends',rosterRevision:rev,policyRevision:i.policyRevision,ids:i.ids};
  const authority={verified:true,cls:q.cls,txId:q.txId,matchId,intent:A.fingerprint(q),nowMs:now,allowed:true,policyRevision:q.policyRevision,warningAt:plan.warningAt,fee:i.fee,floor:C.FLOOR};
  const read=()=>{const raw=readFileSync(file,'utf8');return {raw,revision:hash(raw),seatRevision:rev,roster:{cls:i.classId,students}}};
  const store={read:async()=>read(),commit:async delta=>{const before=read();if(delta.revision!==before.revision||delta.seatRevision!==before.seatRevision)return false;writeFileSync(file+'.tmp',before.raw+delta.raw);renameSync(file+'.tmp',file);return true}};
  const proof=v=>({...i,state:v.state,receiptId:v.receiptId});
  return {charge:async()=>proof(await A.transact(store,q,'charge',authority)),read:()=>{const s=read(),v=A.plan({...s,events:A.parseStrict(s.raw)},q,'charge',{...authority,allowed:false});assert.equal(v.events.length,0);return proof(v)},finish:async outcome=>proof(await A.transact(store,q,'settle',{...authority,outcome})),balance:()=>{const events=A.parseStrict(read().raw);return {balances:i.ids.map(id=>C.balanceOf(C.stateOf(events,q.cls),id)),debits:events.filter(e=>e.type==='gc-v1-debit').length,credits:events.filter(e=>e.type==='gc-v1-credit').length}}}
 });
 return {plan,intents,ledgers};
}
try{
 const normal=fixture('normal');const n=await Promise.all(normal.ledgers.map(l=>l.charge()));assert.equal(schoolChargeBarrier(normal.plan,n,now),'all-committed');
 assert.deepEqual(normal.ledgers.map(l=>l.balance()),[{balances:[37,37],debits:2,credits:0},{balances:[35,35],debits:2,credits:0}]);
 const settled=await Promise.all(normal.ledgers.map(l=>l.finish('normal')));assert.ok(settled.every(x=>x.state==='settled'));assert.deepEqual(await Promise.all(normal.ledgers.map(l=>l.finish('normal'))),settled);
 const partial=fixture('partial');const first=await partial.ledgers[0].charge();await partial.ledgers[1].charge(); // second response is deliberately lost
 assert.equal(schoolChargeBarrier(partial.plan,[first],now),'partial-reconcile');
 let recovery=planSchoolRecovery(partial.plan,partial.intents,[first],{aborted:true,now});
 assert.equal(recovery.state,'reconcile');assert.deepEqual(recovery.actions.map(x=>x.kind),['request-compensation','read-only']);
 partial.intents[0].compensationDispatched=true;await partial.ledgers[0].finish('confirmed-not-started'); // response also lost
 const second=partial.ledgers[1].read();assert.equal(second.state,'committed');
 recovery=planSchoolRecovery(partial.plan,partial.intents,[first,second],{aborted:true,now});assert.deepEqual(recovery.actions.map(x=>x.kind),['read-only','request-compensation']);
 partial.intents[1].compensationDispatched=true;const terminal=await partial.ledgers[1].finish('confirmed-not-started');const restored=partial.ledgers[0].read();
 assert.equal(restored.state,'refunded');assert.equal(terminal.state,'refunded');assert.equal(planSchoolRecovery(partial.plan,partial.intents,[restored,terminal],{aborted:true,now}).state,'cancelled');
 assert.deepEqual(partial.ledgers.map(l=>l.balance()),[{balances:[40,40],debits:2,credits:2},{balances:[40,40],debits:2,credits:2}]);
 assert.deepEqual(await partial.ledgers[0].finish('confirmed-not-started'),{...restored});assert.deepEqual(await partial.ledgers[1].finish('confirmed-not-started'),terminal);
 assert.deepEqual(partial.ledgers.map(l=>l.balance()),[{balances:[40,40],debits:2,credits:2},{balances:[40,40],debits:2,credits:2}]);
 console.log('SCHOOL_SEPARATE_LEDGER_PASS: two classes, same local IDs, different fees, normal settlement and lost-response compensation with no duplicate debit/refund');
}finally{rmSync(dir,{recursive:true,force:true})}

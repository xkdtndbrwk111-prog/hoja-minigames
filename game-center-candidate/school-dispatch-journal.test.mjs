import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,renameSync,rmSync,openSync,fsyncSync,closeSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {planSchoolMatch} from './school-match-plan.mjs';
import {freezeSchoolSeats} from './school-seat-projection.mjs';
import {openSchoolDispatch} from './school-dispatch-journal.mjs';
const root=mkdtempSync(join(tmpdir(),'hoja-school-dispatch-'));
const now=1000,rev='a'.repeat(64),school='school1';
const members=['classA','classB'].flatMap(classId=>['s1','s2'].map(studentId=>({school,classId,studentId,registrationRevision:rev})));
function fixture(matchId){
 const gameId='bubble';
 const plan=planSchoolMatch({school,matchId,gameId,capacity:4,now,members,permits:['classA','classB'].map((classId,i)=>({school,classId,matchId,gameId,mode:'friends',available:true,boardId:'board'+i,policyRevision:'policy'+i,registrationRevision:rev,epoch:1,validUntil:20000,warningAt:60000+i*10000,stopAt:90000+i*10000,fee:3+i*2,students:['s1','s2'].map(studentId=>({studentId,consented:true,balance:40}))}))});
 const mapping=freezeSchoolSeats(plan,members.map((m,i)=>({...m,number:i%2+1,name:'가상학생',registrationProof:String(i+1).repeat(64)})));
 const host={serverId:'server1',boot:'b'.repeat(48),epoch:'e1',reservationId:'c'.repeat(48),sessionId:'d'.repeat(48),setupDigest:'e'.repeat(64),mappingDigest:mapping.digest};
 const txIds=['tx1','tx2'],path=join(root,matchId+'.json');
 const load=()=>{try{return JSON.parse(readFileSync(path,'utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}};
 let conflict=false;
 const store={load,cas:(before,next)=>{
  if(conflict||JSON.stringify(load())!==JSON.stringify(before))return false;
  // Isolated single-process file fixture; not a multiprocess CAS implementation.
  const fd=openSync(path+'.tmp','w',0o600);try{writeFileSync(fd,JSON.stringify(next));fsyncSync(fd)}finally{closeSync(fd)}
  renameSync(path+'.tmp',path);const d=openSync(root,'r');try{fsyncSync(d)}finally{closeSync(d)}return true;
 }};
 const open=()=>openSchoolDispatch({store,plan,mapping,host,txIds});
 const proof=(cmd,state,receiptId)=>({...cmd,state,receiptId});
 return {open,host,matchId,path,proof,setConflict:x=>conflict=x};
}
const denied=f=>assert.throws(f,/SCHOOL_DISPATCH_DENIED/);
try{
 const f=fixture('normal');let j=f.open();
 const a=j.claimCharge('tx1',now);denied(()=>j.claimStart(now));
 f.setConflict(true);denied(()=>j.claimCharge('tx2',now));f.setConflict(false);
 j=f.open();denied(()=>j.claimCharge('tx1',now));const b=j.claimCharge('tx2',now);
 j.observeLedger('tx1',f.proof(a,'committed','r1'),now);
 denied(()=>j.observeLedger('tx2',f.proof({...b,fee:0},'committed','r2'),now));
 j.observeLedger('tx2',f.proof(b,'committed','r2'),now);
 const start=j.claimStart(now);assert.equal(start.stopAt,90000);
 j=f.open();denied(()=>j.claimStart(now));assert.equal(j.status(),'reconcile');
 j.abort(now);denied(()=>j.claimCompensation('tx1',now));
 j.observeHost({...f.host,matchId:f.matchId,state:'started'},now);denied(()=>j.claimCompensation('tx1',now));assert.equal(j.status(),'started');
 const q=fixture('lost');j=q.open();const x=j.claimCharge('tx1',now),y=j.claimCharge('tx2',now);
 j.observeLedger('tx1',q.proof(x,'committed','r1'),now);
 j=q.open();denied(()=>j.claimCharge('tx2',now));denied(()=>j.claimStart(now));
 j.abort(now);denied(()=>j.claimCompensation('tx1',now));
 denied(()=>j.observeHost({...q.host,sessionId:'f'.repeat(48),matchId:q.matchId,state:'not-started',final:true},now));
 j.observeHost({...q.host,matchId:q.matchId,state:'not-started',final:true},now);
 assert.equal(j.claimCompensation('tx1',now).txId,'tx1');
 j=q.open();denied(()=>j.claimCompensation('tx1',now));assert.equal(j.status(),'reconcile');
 j.observeLedger('tx1',q.proof(x,'refunded','refund1'),now);
 j.observeLedger('tx2',q.proof(y,'committed','r2'),now);j.claimCompensation('tx2',now);
 j=q.open();j.observeLedger('tx2',q.proof(y,'refunded','refund2'),now);assert.equal(j.status(),'cancelled');
 denied(()=>j.claimStart(now));denied(()=>j.observeHost({...q.host,matchId:q.matchId,state:'started'},now));
 const late=fixture('late');j=late.open();denied(()=>j.claimCharge('tx1',20000));assert.equal(j.snapshot().tx[0].charge,false);
 writeFileSync(late.path,'{bad');assert.throws(()=>late.open());
 console.log('SCHOOL_DISPATCH_JOURNAL_PASS: durable claims, exact receipt binding, CAS conflict, lost charge/start/refund, no replay or refund on ambiguous start');
}finally{rmSync(root,{recursive:true,force:true})}

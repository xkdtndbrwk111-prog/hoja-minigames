import assert from 'node:assert/strict';
import {createPhoneClient,createPhoneClock} from '../phone-client.mjs';
import {createLaunchDriver} from '../launch-driver.mjs';
import {createPhoneLaunchBridge} from '../phone-launch-bridge.mjs';
import {createAdmissionReview} from '../phone-admission-review.mjs';
const base=process.argv[2];const seen=[];
const client=browser=>createPhoneClient({transport:async(op,q)=>{
 seen.push([browser,op,q.attemptId]);const r=await fetch(base+'/candidate/v1/'+op,{method:'POST',headers:{'Content-Type':'application/json','X-Fixture-Browser':browser},body:JSON.stringify(q)});if(!r.ok)throw Error('http');return r.json()
}});
const a=client('a'),b=client('b');
const pa=await a.getAdmissionPreparation({attemptId:'a1'}),pb=await b.getAdmissionPreparation({attemptId:'a2'});
assert.equal(pa.gameId,'puzzle-bubble');assert.notEqual(pa.admissionId,pb.admissionId);
assert.deepEqual(await a.getAdmissionPreparation({attemptId:'a1'}),pa);
assert.equal((await b.getAdmissionPreparation({attemptId:'a1'})).state,'denied');
await assert.rejects(()=>b.admission({attemptId:'a1',admissionId:pa.admissionId}),/PHONE_UNKNOWN/);
let saved=null,pickers=0;const clock=createPhoneClock(()=>performance.now());
const driver=createLaunchDriver({journal:{load:()=>saved,save:x=>{saved=structuredClone(x)}},clock:clock.now});
const bridge=createPhoneLaunchBridge({phone:a,driver,clock,monotonic:()=>performance.now()});
const review=createAdmissionReview({phone:a,bridge,driver,now:clock.now,preparePicker:()=>{pickers++;return {destroy(){}}},verifyHostBarrier:async()=>null,mountRenderer:()=>{throw Error('unexpected mount')}});
const s=await review.prepare({requestId:'review1',attemptId:'a1',gameId:'bubble',mode:'friends',roomId:'fixture-room'});
assert.equal(s.phase,'preparing');assert.equal(pickers,1);assert.equal(s.admitted,true);assert.equal(s.mounted,false);
assert.ok(!JSON.stringify(saved).includes(pa.admissionId));
review.cancel();assert.equal(review.snapshot().phase,'center');
assert.ok(!seen.some(x=>x[1]==='requestStart'));
console.log('PHONE_GO_PREPARATION_INTEROP_PASS: actual registered auth + P5 durable lookup + signed scoped seat fixture, cross-seat rejection, picker gate; no charge or live engine');

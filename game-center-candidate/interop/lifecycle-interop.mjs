import assert from 'node:assert/strict';
import {createPhoneClient,createPhoneClock} from '../phone-client.mjs';
import {createLaunchDriver} from '../launch-driver.mjs';
import {createPhoneLaunchBridge} from '../phone-launch-bridge.mjs';
import {createAdmissionReview} from '../phone-admission-review.mjs';
const base=process.argv[2],calls=[];
const client=browser=>createPhoneClient({transport:async(op,q)=>{
 calls.push({browser,op,attempt:q.attemptId});const r=await fetch(base+'/candidate/v1/'+op,{method:'POST',headers:{'Content-Type':'application/json','X-Fixture-Browser':browser},body:JSON.stringify(q)});if(!r.ok)throw Error('http');return r.json()
}});
async function stage(op,id=''){const r=await fetch(base+'/__fixture/stage',{method:'POST',headers:{'Content-Type':'application/json','X-Fixture-Driver':'test-only'},body:JSON.stringify({op,id})});assert.ok(r.ok);return (await r.json()).state}
const a=client('a'),b=client('b'),room=(await a.createRoom({requestId:'create',gameId:'bubble',capacity:2})).room;
const roomId=room.roomId;
await b.joinRoom({requestId:'join',roomId,expectedRevision:1});
await a.ready({requestId:'room-ready1',roomId,expectedRevision:2,ready:true});
await b.ready({requestId:'room-ready2',roomId,expectedRevision:3,ready:true});
assert.equal(await stage('freeze',roomId),'frozen');
await assert.rejects(()=>b.leaveRoom({requestId:'leave',roomId,expectedRevision:4}),/PHONE_UNKNOWN/);
const rigs=[a,b].map((phone,i)=>{
 let saved=null,activated=false,destroyed=0,input=0,ad;
 const clock=createPhoneClock(()=>performance.now());
 const driver=createLaunchDriver({journal:{load:()=>saved,save:x=>{saved=structuredClone(x)}},clock:clock.now});
 const bridge=createPhoneLaunchBridge({phone,driver,clock,monotonic:()=>performance.now()});
 const review=createAdmissionReview({phone,bridge,driver,now:clock.now,openLobby:({admission})=>{
  ad=admission;return {snapshot:()=>({connected:true,choiceReady:true,playing:activated}),activate(g,p){assert.equal(g.attemptId,ad.attemptId);assert.equal(p.sessionId,ad.sessionId);assert.equal(p.grantId,g.grantId);activated=true},enableInput(){input++},destroy(){destroyed++}}
 }});
 const attemptId='a'+(i+1);return {phone,driver,review,attemptId,selection:{requestId:'consent'+i,attemptId,gameId:'bubble',mode:'friends',roomId},get saved(){return saved},get ad(){return ad},get activated(){return activated},get destroyed(){return destroyed},get input(){return input}}
});
for(const r of rigs){await r.review.prepare(r.selection);assert.equal(r.review.snapshot().phase,'preparing');assert.equal((await r.phone.getAttempt({attemptId:r.attemptId})).state,'pending')}
assert.equal((await b.getAdmissionPreparation({attemptId:'a1'})).state,'denied');
await rigs[0].review.ready();assert.equal(await stage('start'),'pending');
await rigs[1].review.ready();assert.equal(await stage('start'),'pending'); // lost committed debit reply
for(const r of rigs){await r.review.reconcile();assert.equal(r.review.snapshot().phase,'authorizing');assert.equal(r.activated,false)}
assert.equal(await stage('start'),'started');
for(const r of rigs){await r.review.reconcile();assert.equal(r.review.snapshot().phase,'starting')}
const ga=rigs[0].driver.snapshot().active.grant,gb=rigs[1].driver.snapshot().active.grant;
assert.notEqual(ga.grantId,gb.grantId);
assert.equal((await b.getHostBarrier({attemptId:'a1',grantId:ga.grantId,sessionId:rigs[0].ad.sessionId})).state,'pending');
assert.equal((await a.getHostBarrier({attemptId:'a1',grantId:ga.grantId,sessionId:'9'.repeat(48)})).state,'pending');
for(const r of rigs){
 await r.review.launch();assert.equal(r.activated,true);
 const grantId=r.driver.snapshot().active.grant.grantId;
 await r.review.playing({attemptId:r.attemptId,grantId});assert.equal(r.input,1);assert.equal(r.review.snapshot().phase,'playing');
 assert.ok(!JSON.stringify(r.saved).includes(r.ad.playerToken));
 // Test-only trusted host-end event; actual host-end delivery is still open.
 r.driver.authority({type:'host-end',attemptId:r.attemptId,matchId:'match1',reason:'normal'});
 await r.review.reconcile();assert.equal(r.review.snapshot().phase,'settling')
}
assert.equal(await stage('finish'),'pending');
for(const r of rigs){await r.review.reconcile();assert.equal(r.review.snapshot().phase,'settling')}
assert.equal(await stage('finish'),'settled');
for(const r of rigs){await r.review.reconcile();assert.equal(r.review.snapshot().phase,'result');assert.equal(r.driver.snapshot().active.receipt.status,'settled');assert.equal(r.destroyed,1);r.driver.ui({type:'return',attemptId:r.attemptId});assert.equal(r.review.snapshot().phase,'center')}
assert.equal(calls.filter(x=>x.op==='requestStart').length,2);assert.equal(calls.filter(x=>x.op==='started').length,2);
assert.equal((await a.listRooms({gameId:'bubble',scope:'class'})).rooms.length,0);
assert.equal((await a.createRoom({requestId:'new-room',gameId:'bubble',capacity:2})).room.state,'open');
console.log('PHONE_P5_DURABLE_LIFECYCLE_PASS: actual authenticated HTTP/frozen lobby/preparation/consent/grant/barrier/settlement, two students, lost charge and settlement, return; signed host fixture');

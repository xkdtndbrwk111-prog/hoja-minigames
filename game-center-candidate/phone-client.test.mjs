import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPhoneClient,createPhoneClock,validatePhoneEvent} from './phone-client.mjs';
import {createPhoneLaunchBridge} from './phone-launch-bridge.mjs';
import {createLaunchDriver} from './launch-driver.mjs';
const F=JSON.parse(readFileSync(new URL('./phone-api-v01-fixtures.json',import.meta.url),'utf8'));
const clone=x=>JSON.parse(JSON.stringify(x));
const eq=assert.deepEqual,ok=assert.ok;let count=0;
const test=async(name,fn)=>{await fn();count++;console.log('PHONE_CASE_PASS '+name)};
function rig(script={}){
 let mono=0,stored=null;const calls=[],queues=Object.fromEntries(Object.entries(script).map(([k,v])=>[k,[...v]]));
 const transport=async(op,req)=>{calls.push([op,clone(req)]);const q=queues[op];if(q?.length){const x=q.shift();if(x instanceof Error)throw x;return clone(x)}if(op==='getContext')return clone(F.getContext.ready);throw Error('unexpected '+op)};
 const phone=createPhoneClient({transport,schemas:{started:v=>{eq(v,{ok:true});return v}}}); // test-only observation ACK; not shared fixture
 const clock=createPhoneClock(()=>mono),journal={load:()=>stored,save:s=>stored=clone(s)};
 let driver=createLaunchDriver({journal,clock:clock.now}),bridge=createPhoneLaunchBridge({phone,driver,clock,monotonic:()=>mono});
 const r={calls,phone,clock,driver:()=>driver,bridge:()=>bridge,advance:ms=>{mono+=ms},stored:()=>stored,queue:(op,...items)=>{(queues[op]??=[]).push(...items)},reboot:()=>{driver=createLaunchDriver({journal,clock:clock.now});driver.restart();bridge=createPhoneLaunchBridge({phone,driver,clock,monotonic:()=>mono})}};
 return r;
}
const select=async(r,override={})=>{const {version,...req}=F.requestStart.request;return r.bridge().select({...req,...override})};
const phase=r=>r.driver().snapshot().phase;
const attempt=r=>r.driver().snapshot().active?.attemptId;
function startEngine(r){const g=r.driver().snapshot().active.grant;r.driver().engine({type:'engine-started',attemptId:attempt(r),grantId:g.grantId});}
function hostEnd(r,reason='normal'){const g=r.driver().snapshot().active.grant;r.driver().authority({type:'host-end',attemptId:attempt(r),matchId:g.matchId,reason});}
const rejects=(fn,code)=>assert.rejects(fn,e=>e.message===code);
await test('exact shared pending -> grant -> host end -> pending -> settled',async()=>{
 const r=rig({requestStart:[F.requestStart.pending],getAttempt:[F.requestStart.granted],started:[{ok:true}],reportEnd:[F.getSettlement.pending],getSettlement:[F.getSettlement.pending,F.getSettlement.terminal]});
 await select(r);eq(phase(r),'preparing');eq(r.calls.filter(([x])=>x==='requestStart').length,0);
 await r.bridge().ready();eq(phase(r),'authorizing');eq(r.calls.find(([x])=>x==='requestStart')[1],F.requestStart.request);
 await r.bridge().reconcile();eq(phase(r),'starting');eq(r.driver().snapshot().active.grant.matchId,F.requestStart.granted.grant.matchId);
 startEngine(r);await r.bridge().started();eq(phase(r),'playing');hostEnd(r);
 await r.bridge().reconcile();eq(phase(r),'settling');await r.bridge().reconcile();eq(phase(r),'result');eq(r.driver().snapshot().active.receipt.status,'settled');
 eq(r.calls.filter(([x])=>x==='requestStart').length,1);eq(r.calls.filter(([x])=>x==='reportEnd').length,1);
 r.driver().ui({type:'return',attemptId:attempt(r)});eq(phase(r),'center');
});
await test('unavailable context denies launch without mutation',async()=>{const r=rig({getContext:[F.getContext.unavailable]});await rejects(()=>select(r),'PHONE_START_LOCKED');eq(phase(r),'center');eq(r.calls.map(x=>x[0]),['getContext']);eq(r.bridge().context().coinBalance,null)});
await test('authority lost before ready blocks requestStart',async()=>{const r=rig({getContext:[F.getContext.ready,F.getContext.unavailable]});await select(r);await rejects(()=>r.bridge().ready(),'PHONE_START_LOCKED');eq(phase(r),'preparing');ok(!r.calls.some(x=>x[0]==='requestStart'))});
await test('network error is unknown; read same attempt, never charge again',async()=>{const r=rig({requestStart:[Error('timeout')],getAttempt:[F.requestStart.pending,F.requestStart.granted]});await select(r);await r.bridge().ready();eq(phase(r),'authorizing');await r.bridge().reconcile();await r.bridge().reconcile();eq(phase(r),'starting');eq(r.calls.filter(x=>x[0]==='requestStart').length,1);ok(r.calls.filter(x=>x[0]==='getAttempt').every(x=>x[1].attemptId===F.requestStart.request.attemptId))});
await test('explicit denial only returns center',async()=>{const r=rig({requestStart:[F.requestStart.denied]});await select(r);await r.bridge().ready();eq(phase(r),'center')});
await test('zero fee still requires committed grant and online context',async()=>{const g=F.zeroFeeGrant,r=rig({requestStart:[{state:'granted',grant:g}]});await select(r,{gameId:g.gameId,attemptId:g.attemptId,requestId:'zero-request'});await r.bridge().ready();eq(phase(r),'starting');eq(r.driver().snapshot().active.grant.payment,'committed');eq(r.calls.find(x=>x[0]==='requestStart')[1].gameId,'hockey');ok(!Object.hasOwn(r.calls.find(x=>x[0]==='requestStart')[1],'coins'))});
await test('teacher offer and free grant, no identity or price in request',async()=>{const g=F.teacherGrant,r=rig({requestStart:[{state:'granted',grant:g}]});await r.bridge().refreshContext();r.bridge().phoneEvent(F.teacherOffer);await select(r,{gameId:g.gameId,mode:'teacher',attemptId:g.attemptId,requestId:'teacher-request',roomId:undefined,offerId:F.teacherOffer.offerId});await r.bridge().ready();eq(phase(r),'starting');eq(r.driver().snapshot().active.grant.payment,'free');eq(r.calls.find(x=>x[0]==='requestStart')[1],{version:1,requestId:'teacher-request',attemptId:g.attemptId,gameId:'bubble',mode:'teacher',offerId:F.teacherOffer.offerId})});
await test('teacher clear and unknown event rejected',async()=>{const r=rig();await r.bridge().refreshContext();r.bridge().phoneEvent(F.teacherOffer);r.bridge().phoneEvent(F.teacherClear);eq(r.driver().snapshot().teacherOffer,null);assert.throws(()=>validatePhoneEvent({type:'policy-tightening',stopAt:1}),/PHONE_EVENT_SCHEMA_UNCONFIRMED/)});
await test('defer teacher offer while active, no invented refund',async()=>{const r=rig({requestStart:[F.requestStart.granted]});await select(r);await r.bridge().ready();startEngine(r);eq(r.bridge().phoneEvent(F.teacherOffer),{deferred:true,event:F.teacherOffer});eq(phase(r),'playing')});
await test('refund is a distinct alternative, not reversal',async()=>{const r=rig({requestStart:[F.requestStart.granted],reportEnd:[F.getSettlement.pending],getSettlement:[F.getSettlement.refundAlternative]});await select(r);await r.bridge().ready();startEngine(r);hostEnd(r,'server-fault');await r.bridge().reconcile();eq(r.driver().snapshot().active.receipt.status,'refunded');eq(phase(r),'result')});
await test('late grant cannot mount; pending settlement until phone decides',async()=>{const r=rig({requestStart:[F.requestStart.pending],getAttempt:[F.requestStart.granted],reportEnd:[F.getSettlement.pending],getSettlement:[F.getSettlement.pending,F.getSettlement.refundAlternative]});await select(r);await r.bridge().ready();r.advance(10001);await r.bridge().reconcile();eq(phase(r),'settling');ok(!r.driver().effects().some(e=>e.kind==='mount-engine'));await r.bridge().reconcile();eq(phase(r),'settling');await r.bridge().reconcile();eq(phase(r),'result')});
await test('restart pending start reads same attempt and never mounts',async()=>{const r=rig({requestStart:[F.requestStart.pending],getAttempt:[F.requestStart.granted],reportEnd:[F.getSettlement.pending],getSettlement:[F.getSettlement.refundAlternative]});await select(r);await r.bridge().ready();r.reboot();eq(phase(r),'settling');await r.bridge().restoreMultiplayer();await r.bridge().reconcile();eq(phase(r),'result');eq(r.calls.filter(x=>x[0]==='requestStart').length,1);eq(r.calls.filter(x=>x[0]==='reportEnd').length,0);ok(!r.driver().effects().some(e=>e.kind==='mount-engine'))});
await test('unknown reportEnd response reads settlement, no repeat mutation',async()=>{const r=rig({requestStart:[F.requestStart.granted],reportEnd:[Error('lost')],getSettlement:[F.getSettlement.pending,F.getSettlement.terminal]});await select(r);await r.bridge().ready();startEngine(r);hostEnd(r);await r.bridge().reconcile();await r.bridge().reconcile();eq(phase(r),'result');eq(r.calls.filter(x=>x[0]==='reportEnd').length,1)});
await test('malformed or cross-attempt grant rejected',async()=>{const r=rig({requestStart:[{state:'granted',grant:{...F.requestStart.granted.grant,attemptId:'foreign'}}]});await select(r);await rejects(()=>r.bridge().ready(),'PHONE_ATTEMPT_MISMATCH');eq(phase(r),'authorizing');ok(!r.driver().effects().some(e=>e.kind==='mount-engine'))});
await test('wrong match receipt never settles',async()=>{const r=rig({requestStart:[F.requestStart.granted],reportEnd:[{state:'terminal',receipt:{...F.getSettlement.terminal.receipt,matchId:'foreign'}}]});await select(r);await r.bridge().ready();startEngine(r);hostEnd(r);await rejects(()=>r.bridge().reconcile(),'PHONE_MATCH_MISMATCH');eq(phase(r),'settling')});
await test('unexpected extra fields, price input, board mode blocked',async()=>{const r=rig({getContext:[{...F.getContext.ready,boardAddress:'forbidden'}]});await rejects(()=>r.phone.getContext(),'PHONE_SCHEMA');const {version,...req}=F.requestStart.request;assert.throws(()=>r.phone.requestStart({...req,coins:1}),/PHONE_SCHEMA/);assert.throws(()=>r.phone.requestStart({...req,mode:'board'}),/PHONE_SCHEMA/);eq(r.calls.length,1)});
await test('monotonic time never rolls back after stale sample',async()=>{let t=0;const c=createPhoneClock(()=>t);assert.throws(()=>c.now(),/PHONE_CLOCK_UNSYNCED/);c.sync(F.getContext.ready.serverNowMs,0);t=5000;const a=c.now();c.sync(F.getContext.ready.serverNowMs-2000,5000);eq(c.now(),a);t+=30000;eq(c.now(),a+30000)});
await test('missing event schema and invalid requests blocked without transport',async()=>{const r=rig();assert.throws(()=>r.phone.registrationConfirm({}),/PHONE_SCHEMA/);assert.throws(()=>r.phone.events({}),/PHONE_SCHEMA_UNCONFIRMED/);assert.throws(()=>r.phone.joinRoom({}),/PHONE_SCHEMA/);eq(r.calls.length,0)});
await test('teacher invitation is a strict read-only offer, never a launch grant',async()=>{
 const offered={version:1,state:'offered',serverNowMs:1000,offerId:'offer1',matchId:'teacher1',gameId:'bubble',startBy:2000,stopAt:120000};
 let reply=offered;const calls=[];
 const phone=createPhoneClient({transport:async(op,q)=>{calls.push([op,q]);return reply}});
 assert.deepEqual(await phone.getTeacherOffer(),offered);
 assert.deepEqual(calls,[['getTeacherOffer',{version:1}]]);
 reply={version:1,state:'none',serverNowMs:1000};assert.deepEqual(await phone.getTeacherOffer(),reply);
 for(const bad of [{...offered,playerToken:'secret'},{...offered,grantId:'grant'},{...offered,startBy:1000},{...offered,stopAt:4000000},{...offered,gameId:'other'},{...offered,state:'granted'},{...reply,offerId:'stale'}]){
  reply=bad;await assert.rejects(()=>phone.getTeacherOffer(),/PHONE_SCHEMA/);
 }
});

await test('teacher server assignment waits read-only for exact free grant despite leisure lock',async()=>{
 const n=F.getContext.ready.serverNowMs,g={...F.teacherGrant,attemptId:'a'.repeat(48),grantId:'c'.repeat(64)};
 const offer={version:1,state:'offered',serverNowMs:n,offerId:'offer1',matchId:g.matchId,gameId:g.gameId,startBy:g.startBy,stopAt:g.stopAt};
 g.warningAt=g.stopAt;
 const p={version:1,state:'ready',offerId:offer.offerId,attemptId:g.attemptId,admissionId:'b'.repeat(48),matchId:g.matchId,gameId:'puzzle-bubble',expiresAt:g.startBy};
 const r=rig({getTeacherOffer:[offer],getTeacherPreparation:[p],getAttempt:[{state:'pending',attemptId:g.attemptId},{state:'granted',grant:{...g,matchId:'foreign'}},{state:'granted',grant:g}]});
 await r.bridge().selectTeacherPreparation({mode:'teacher',requestId:g.attemptId,attemptId:g.attemptId,offerId:offer.offerId,gameId:g.gameId,matchId:g.matchId,admissionId:p.admissionId,expiresAt:p.expiresAt});
 eq(phase(r),'preparing');await r.bridge().pollTeacherStart();eq(phase(r),'preparing');
 await rejects(()=>r.bridge().pollTeacherStart(),'PHONE_TEACHER_GRANT_MISMATCH');eq(phase(r),'preparing');
 await r.bridge().pollTeacherStart();eq(phase(r),'starting');eq(r.driver().snapshot().active.grant.payment,'free');
 ok(!r.calls.some(([op])=>op==='requestStart'||op==='getContext'));ok(!r.driver().effects().some(e=>e.kind==='request-start'));
});
await test('recovery scope is a strict authenticated read-only projection',async()=>{
 const scope='a'.repeat(64),r=rig({getRecoveryScope:[{version:1,scope}]});
 eq(await r.phone.getRecoveryScope(),{version:1,scope});
 eq(r.calls,[['getRecoveryScope',{version:1}]]);
 for(const malformed of [{version:1,scope,studentId:'s1'},{version:1,scope,playerToken:'secret'},{version:1,scope,registrationGeneration:scope},{version:1,scope:'A'.repeat(64)},{version:1,scope:'a'.repeat(63)},{version:2,scope},{scope}]){
  r.queue('getRecoveryScope',malformed);await rejects(()=>r.phone.getRecoveryScope(),'PHONE_SCHEMA');
 }
 r.queue('getRecoveryScope',Error('revoked/unavailable'));await rejects(()=>r.phone.getRecoveryScope(),'PHONE_UNKNOWN');
});
console.log('PHONE_V01_INTEGRATION_PASS '+count+' cases');

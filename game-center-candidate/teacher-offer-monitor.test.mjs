import assert from 'node:assert/strict';
import {createPhoneClient,createPhoneClock} from './phone-client.mjs';
import {createLaunchDriver} from './launch-driver.mjs';
import {createPhoneLaunchBridge} from './phone-launch-bridge.mjs';
import {createTeacherOfferMonitor} from './teacher-offer-monitor.mjs';
const offer={version:1,state:'offered',serverNowMs:1000,offerId:'offer1',matchId:'match1',gameId:'bubble',startBy:10000,stopAt:120000};
const none={version:1,state:'none',serverNowMs:1000};
function rig(){
 let now=0,saved=null,reply=offer;const calls=[];
 const phone=createPhoneClient({transport:async(op,q)=>{calls.push([op,q]);if(op!=='getTeacherOffer')throw Error('unexpected mutation');if(reply instanceof Error)throw reply;return typeof reply==='function'?reply():reply}});
 const clock=createPhoneClock(()=>now);clock.sync(1000,0);
 const driver=createLaunchDriver({journal:{load:()=>saved,save:s=>{saved=s}},clock:clock.now});
 const bridge=createPhoneLaunchBridge({phone,driver,clock,monotonic:()=>now});
 const mon=createTeacherOfferMonitor({phone,bridge,clock,monotonic:()=>now});
 return {mon,driver,calls,set:v=>{reply=v},advance:v=>{now+=v}};
}
{
 const r=rig();await r.mon.poll();assert.equal(r.mon.snapshot().phase,'teacher-preparation-pending');assert.deepEqual(r.driver.snapshot().teacherOffer,{offerId:'offer1',gameId:'bubble'});assert.equal(r.driver.snapshot().phase,'center');assert.equal(r.driver.snapshot().active,null);assert.deepEqual(r.driver.effects(),[]);
 const before=r.driver.snapshot();await r.mon.poll();assert.deepEqual(r.driver.snapshot(),before);
 r.set({...offer,offerId:'offer2',matchId:'match2',gameId:'hockey'});await r.mon.poll();assert.equal(r.driver.snapshot().teacherOffer.offerId,'offer2');
 r.set(none);await r.mon.poll();assert.equal(r.driver.snapshot().teacherOffer,null);assert.equal(r.mon.snapshot().offer,null);
 assert.ok(r.calls.every(([op,q])=>op==='getTeacherOffer'&&Object.keys(q).length===1));
}
{
 const r=rig();r.driver.ui({type:'select',attemptId:'a1',gameId:'bubble',mode:'friends'});const before=r.driver.snapshot();await r.mon.poll();assert.equal(r.mon.snapshot().phase,'deferred');assert.deepEqual(r.driver.snapshot(),before);assert.equal(r.mon.snapshot().offer,null);
 r.driver.ui({type:'cancel',attemptId:'a1'});await r.mon.poll();assert.equal(r.mon.snapshot().phase,'teacher-preparation-pending');
 r.set(new Error('offline'));await r.mon.poll();assert.equal(r.mon.snapshot().phase,'unavailable');assert.equal(r.driver.snapshot().teacherOffer,null);
}
{
 const r=rig();r.advance(10000);await r.mon.poll();assert.equal(r.mon.snapshot().phase,'waiting');assert.equal(r.driver.snapshot().teacherOffer,null);
}
{
 const r=rig();let resolve;r.set(()=>new Promise(ok=>{resolve=ok}));const first=r.mon.poll();await r.mon.poll();assert.equal(r.calls.length,1);r.mon.dispose();resolve(offer);await first;assert.equal(r.mon.snapshot().phase,'disposed');assert.equal(r.driver.snapshot().teacherOffer,null);
}
console.log('TEACHER_OFFER_MONITOR_PASS: dedup, replacement, clear, defer, offline, expiry, single read, dispose; no start or debit');

import assert from 'node:assert/strict';
import {createLaunchDriver} from './launch-driver.mjs';
import {createSoloRuntime,createSoloDeadlineClock} from './solo-runtime.mjs';
let now=1000,stored=null,mounts=0,stops=0,starts=0,reads=0;const journal={load:()=>stored,save:x=>stored=x};
const driver=createLaunchDriver({journal,clock:()=>now});
const selection={attemptId:'a1',gameId:'stairs',mode:'solo',requestId:'r1'};
const grant={attemptId:'a1',gameId:'stairs',mode:'solo',grantId:'g1',matchId:'m1',startBy:3000,warningAt:4000,stopAt:34000,payment:'committed'};
const bridge={select:async q=>driver.ui({type:'select',...q}),ready:async()=>{starts++;driver.engine({type:'engine-ready',attemptId:'a1'})},reconcile:async()=>{reads++;const s=driver.snapshot();if(s.phase==='authorizing')driver.authority({type:'grant',attemptId:'a1',grant});else driver.authority({type:'settlement',attemptId:'a1',matchId:'m1',receiptId:'receipt1',status:'settled'})},started:async()=>{throw Error('lost reply')}};
const runtime=createSoloRuntime({driver,bridge,engine:{mount:()=>{mounts++;return {stop:()=>stops++}}}});
await runtime.select(selection);await runtime.consent();assert.equal(mounts,0);await runtime.pulse();assert.equal(mounts,0);await runtime.pulse();assert.equal(driver.snapshot().phase,'playing');assert.equal(mounts,1);assert.equal(starts,1);
runtime.disconnect();assert.equal(driver.snapshot().phase,'playing');assert.equal(stops,0);await assert.rejects(()=>runtime.select({...selection,attemptId:'a2'}),/SOLO_LOCKED/);
now=34000;runtime.tick();assert.equal(stops,1);assert.equal(driver.snapshot().phase,'settling');await runtime.pulse();assert.equal(driver.snapshot().phase,'result');assert.equal(mounts,1);assert.equal(starts,1);assert.equal(reads,2);runtime.dispose();console.log('SOLO_RUNTIME_PASS: committed grant only, one mount, offline current game, hard stop, same-attempt settlement');

let wall=100000,phone=1000;
const deadline=createSoloDeadlineClock({phoneNow:()=>phone,wallNow:()=>wall});
assert.equal(deadline.now(),1000);wall+=35000;assert.equal(deadline.now(),36000); // simulated suspended monotonic clock
phone=37000;assert.equal(deadline.now(),37000);wall--;assert.throws(()=>deadline.now(),/SOLO_CLOCK_REGRESSION/);
console.log('SOLO_SLEEP_DEADLINE_PASS: suspended monotonic clock and backward clock fail-closed');

// Optional selected-engine preparation is before charge, not before every
// authorizing poll. Failure, visibility loss and disposal must not start it.
function fixture(prepare){
 let t=1000,stored=null,prepared=null,charges=0,mounts=0,stops=0,allowed=true,input=null;
 const d=createLaunchDriver({journal:{load:()=>stored,save:x=>stored=x},clock:()=>t});
 const b={select:async q=>d.ui({type:'select',...q}),ready:async()=>{charges++;d.engine({type:'engine-ready',attemptId:d.snapshot().active.attemptId})},reconcile:async()=>{const s=d.snapshot();if(s.phase==='authorizing')d.authority({type:'grant',attemptId:s.active.attemptId,grant:{...grant,attemptId:s.active.attemptId}});else d.authority({type:'settlement',attemptId:s.active.attemptId,matchId:'m1',receiptId:'receipt-'+s.active.attemptId,status:'settled'})},started:async()=>{}};
 const e={prepare:async a=>{prepared=a;await prepare(a)},release:()=>{prepared=null},mount:o=>{assert.equal(prepared.attemptId,o.attemptId);input=o.beforeInput;mounts++;return {stop(){stops++}}}};
 const r=createSoloRuntime({driver:d,bridge:b,engine:e,visible:()=>allowed});
 return {r,d,get state(){return {prepared,charges,mounts,stops,input}},hide:()=>allowed=false};
}
let fail=true;
const retry=fixture(async()=>{if(fail)throw Error('LOAD_FAILED')});
await retry.r.select(selection);await assert.rejects(()=>retry.r.consent(),/LOAD_FAILED/);
assert.equal(retry.d.snapshot().phase,'preparing');assert.equal(retry.state.charges,0);assert.equal(retry.state.prepared,null);
fail=false;await retry.r.consent();assert.equal(retry.state.charges,1);assert.equal(retry.state.mounts,0);
await retry.r.pulse();assert.equal(retry.state.prepared.attemptId,'a1');assert.equal(retry.state.mounts,0);
await retry.r.pulse();assert.equal(retry.state.mounts,1);const oldInput=retry.state.input;assert.equal(oldInput(),true);
retry.r.disconnect();assert.equal(retry.state.prepared.attemptId,'a1');retry.r.end();assert.equal(retry.state.prepared,null);assert.equal(oldInput(),false);
await retry.r.pulse();retry.d.ui({type:'return',attemptId:'a1'});
await retry.r.select({...selection,attemptId:'a2'});await retry.r.consent();await retry.r.pulse();await retry.r.pulse();
assert.equal(oldInput(),false);assert.equal(retry.state.input(),true);retry.r.dispose();assert.equal(retry.state.prepared,null);assert.equal(retry.state.stops,2);
for(const interrupt of ['hidden','disconnect','dispose']){
 let finish;const x=fixture(()=>new Promise(resolve=>{finish=resolve}));
 await x.r.select(selection);
 const pending=x.r.consent();
 assert.equal(x.state.prepared.attemptId,'a1');
 if(interrupt==='hidden')x.hide();else if(interrupt==='disconnect')x.r.disconnect();else x.r.dispose();
 finish();await assert.rejects(()=>pending,/SOLO_PREPARATION_STALE/);
 assert.equal(x.state.charges,0);assert.equal(x.state.mounts,0);assert.equal(x.state.prepared,null);
}
console.log('SELECTED_ENGINE_PREPARATION_PASS: failure before charge, ambiguous reply retention, stale input denied, hidden/disconnected/disposed load cancelled');

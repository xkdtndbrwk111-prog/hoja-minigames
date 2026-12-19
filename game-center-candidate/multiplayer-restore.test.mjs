import assert from 'node:assert/strict';
import {createLaunchState,launchTransition} from './launch-contract.mjs';
import {createLaunchDriver} from './launch-driver.mjs';
import {createPhoneLaunchBridge} from './phone-launch-bridge.mjs';
let now=1000;
function selected(mode,phase){
 let s=createLaunchState();
 const ev=(type,extra={})=>s=launchTransition(s,{type,now,attemptId:'a1',...extra});
 if(mode==='teacher')ev('teacher-offer',{offerId:'offer1',gameId:'bubble'});
 ev('select',{mode,gameId:'bubble',...(mode==='teacher'?{offerId:'offer1'}:{})});
 if(phase==='preparing')return s;
 ev(mode==='teacher'?'teacher-ready':'engine-ready');
 if(phase==='authorizing')return s;
 ev('grant',{grant:{attemptId:'a1',gameId:'bubble',mode,grantId:'g1',matchId:'m1',startBy:5000,warningAt:mode==='teacher'?40000:10000,stopAt:40000,payment:mode==='teacher'?'free':'committed'}});
 ev('engine-started',{grantId:'g1'});
 return s;
}
function setup(mode,phase){
 let saved=selected(mode,phase),calls=[],authoritative={state:'pending'};
 const driver=createLaunchDriver({journal:{load:()=>saved,save:s=>saved=s},clock:()=>now});
 const phone={
  getContext:async()=>({serverNowMs:now,available:mode!=='teacher'}),
  getAttempt:async q=>{assert.equal(q.attemptId,'a1');calls.push('attempt');return {state:'pending'}},
  getSettlement:async q=>{assert.equal(q.attemptId,'a1');calls.push('settlement');return authoritative},
  reportEnd:async()=>{throw Error('UNEXPECTED_END_HINT')},requestStart:async()=>{throw Error('UNEXPECTED_START')},started:async()=>{throw Error('UNEXPECTED_STARTED')}
 };
 const bridge=createPhoneLaunchBridge({phone,driver,clock:{now:()=>now,sync(){}},monotonic:()=>now});
 return {driver,bridge,calls,terminal:(matchId='m1')=>{authoritative={state:'terminal',receipt:{attemptId:'a1',matchId,receiptId:'r1',status:mode==='teacher'?'free':'settled'}}}};
}
for(const mode of ['friends','teacher']){
 const s=setup(mode,'playing');await s.bridge.restoreMultiplayer();assert.equal(s.driver.snapshot().phase,'settling');assert.equal(s.driver.snapshot().active.ended.reason,'unconfirmed');
 await s.bridge.reconcile();assert.deepEqual(s.calls,['settlement']);assert.equal(s.driver.snapshot().phase,'settling');
 s.terminal('wrong');await assert.rejects(()=>s.bridge.reconcile(),/PHONE_MATCH_MISMATCH/);s.terminal();await s.bridge.reconcile();assert.equal(s.driver.snapshot().phase,'result');
}
const t=setup('teacher','preparing');await t.bridge.restoreMultiplayer();assert.equal(t.driver.snapshot().phase,'settling');await t.bridge.reconcile();assert.deepEqual(t.calls,['attempt','settlement']);
const f=setup('friends','preparing');await f.bridge.restoreMultiplayer();assert.equal(f.driver.snapshot().phase,'center');
for(const mode of ['friends','teacher']){
 const r=setup(mode,'playing');now=60000;await r.bridge.restoreMultiplayer();
 assert.equal(r.driver.snapshot().phase,'settling');
 assert.equal(r.driver.snapshot().active.ended.reason,'unconfirmed','reload must not infer a host end');
 assert.ok(!r.driver.effects().some(e=>['report-end','request-start','mount-engine','started'].includes(e.kind)));
 await r.bridge.reconcile();assert.deepEqual(r.calls,['settlement']);
 now=1000;
}
console.log('MULTIPLAYER_RESTORE_PASS: exact receipt, read-only pending, teacher pre-grant retained, unconsented friends cancelled');


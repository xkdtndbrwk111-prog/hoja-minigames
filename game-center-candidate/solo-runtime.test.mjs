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

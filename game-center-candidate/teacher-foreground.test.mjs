import assert from 'node:assert/strict';
import {createTeacherForeground} from './teacher-foreground.mjs';
let state={phase:'center',active:null},visible=true,mounted=false;const calls=[],errors=[];
const teacher={mode:'teacher',attemptId:'attempt',grant:{grantId:'grant'}};
const driver={snapshot:()=>structuredClone(state)};
const monitor={poll:async()=>{calls.push('offer');return {phase:'teacher-preparation-ready',offer:{id:'offer'},preparation:{id:'prep'}}},dispose:()=>calls.push('dispose')};
const review={snapshot:()=>({admitted:true,mounted}),tick:()=>{},prepareTeacher:async()=>{calls.push('prepare');state={phase:'preparing',active:teacher}},pollTeacherStart:async()=>{calls.push('poll');state={phase:'starting',active:teacher}},launch:async()=>{calls.push('launch');mounted=true},playing:async()=>{calls.push('playing');state={phase:'playing',active:teacher}},pollHostEnd:async()=>{calls.push('end');state={phase:'settling',active:teacher}},reconcile:async()=>{calls.push('receipt');state={phase:'result',active:teacher}}};
const c=createTeacherForeground({monitor,review,driver,visible:()=>visible,onError:e=>errors.push(e)});
visible=false;await c.pulse();assert.deepEqual(calls,[]);
visible=true;await Promise.all([c.pulse(),c.pulse()]);assert.deepEqual(calls,['offer','prepare']);
await c.pulse();await c.pulse();await c.pulse();await c.pulse();assert.equal(state.phase,'result');
assert.deepEqual(calls,['offer','prepare','poll','launch','playing','end','receipt']);
state={phase:'playing',active:{mode:'friends'}};await c.pulse();assert.equal(calls.length,7);
c.dispose();state={phase:'center',active:null};await c.pulse();assert.equal(calls.at(-1),'dispose');assert.deepEqual(errors,[]);
console.log('TEACHER_FOREGROUND_PASS: serialized visible lifecycle, no paid preemption, no background launch');

// Real scheduler contract with a controllable document and no background polling.
import {createTeacherForegroundScheduler} from './teacher-foreground.mjs';
let visibility='hidden',ticks=0,disposed=0;const doc=new EventTarget();Object.defineProperty(doc,'visibilityState',{get:()=>visibility});
const scheduler=createTeacherForegroundScheduler({controller:{pulse:async()=>{ticks++},dispose:()=>{disposed++}},doc,intervalMs:100});
scheduler.start();scheduler.start();assert.equal(ticks,0);visibility='visible';doc.dispatchEvent(new Event('visibilitychange'));assert.equal(ticks,1);
visibility='hidden';doc.dispatchEvent(new Event('visibilitychange'));assert.equal(ticks,1);scheduler.stop();visibility='visible';doc.dispatchEvent(new Event('visibilitychange'));assert.equal(ticks,1);scheduler.dispose();assert.equal(disposed,1);
// A barrier response arriving after visibility changes must not trigger playing.
state={phase:'starting',active:teacher};visible=true;mounted=false;let played=0;
const gated=createTeacherForeground({monitor,driver,review:{...review,snapshot:()=>({mounted,hostPlaying:true}),launch:async guard=>{visible=false;assert.equal(guard(),false)},playing:async()=>{played++}},visible:()=>visible});await gated.pulse();assert.equal(played,0);gated.dispose();
console.log('TEACHER_FOREGROUND_SCHEDULER_PASS: visibility, stop, guarded barrier');

import assert from 'node:assert/strict';
import {mountCenterTeacherRuntime} from './center-teacher-runtime.mjs';
let visibility='hidden',lobbyState={registration:'unregistered',stage:'enroll',busy:false},state={phase:'center',active:null},polls=0,prepares=0,disposed=0,paints=0;
const doc=new EventTarget();Object.defineProperty(doc,'visibilityState',{get:()=>visibility});
const runtime=mountCenterTeacherRuntime({doc,lobby:{snapshot:()=>lobbyState},driver:{snapshot:()=>state},monitor:{poll:async()=>{polls++;return {phase:'teacher-preparation-ready',offer:{},preparation:{}}},dispose:()=>disposed++},review:{prepareTeacher:async()=>{prepares++;state={phase:'preparing',active:{mode:'teacher'}}}},onState:()=>paints++,intervalMs:60000});
try{
 await runtime.pulse();assert.equal(polls,0);
 visibility='visible';await runtime.pulse();assert.equal(polls,0);
 lobbyState={registration:'registered',stage:'closed',busy:true};await runtime.pulse();assert.equal(polls,0);
 lobbyState={...lobbyState,busy:false,unknownGame:'bubble'};await runtime.pulse();assert.equal(polls,0);
 lobbyState={...lobbyState,unknownGame:null};await runtime.pulse();assert.equal(prepares,1);assert.equal(paints,1);
 state={phase:'playing',active:{mode:'friends'}};await runtime.pulse();assert.equal(polls,1);assert.equal(prepares,1);
 visibility='hidden';await runtime.pulse();assert.equal(polls,1);
}finally{runtime.dispose();runtime.dispose()}
 assert.equal(disposed,1);console.log('CENTER_TEACHER_RUNTIME_PASS: registered locked leisure, hidden/unknown/busy suppression, no paid preemption, disposal');

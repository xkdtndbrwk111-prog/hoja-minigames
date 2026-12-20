// Isolated port-composition regression: real frontend modules, one synthetic
// authority/transport, one student and journal. NO actual server, TTCoins,
// renderer, signed host or production cookie is implied by this test.
import assert from 'node:assert/strict';
import {createCenterOwner} from './center-owner.mjs';
import {createLaunchDriver} from './launch-driver.mjs';
import {createPhoneClient,createPhoneClock} from './phone-client.mjs';
import {createPhoneLaunchBridge} from './phone-launch-bridge.mjs';
import {createPhoneLobby} from './phone-lobby.mjs';
import {createAdmissionReview} from './phone-admission-review.mjs';
import {createTeacherOfferMonitor} from './teacher-offer-monitor.mjs';
import {createTeacherForeground} from './teacher-foreground.mjs';
import {acquireRegisteredCenterJournal} from './center-browser-journal.mjs';
import {createSoloRuntime} from './solo-runtime.mjs';

const self={number:2,displayName:'Test Student'};
const ids={teacher:'a'.repeat(48),friends:'b'.repeat(48)};
const prepIDs={teacher:'c'.repeat(48),friends:'d'.repeat(48)};
const sessionIDs={teacher:'e'.repeat(48),friends:'f'.repeat(48)};
const tokens={teacher:'test-teacher-token',friends:'test-friend-token'};
const grants={teacher:'1'.repeat(64),friends:'2'.repeat(64)};
const fee=3,roomId='friend-room',offerId='teacher-offer';
let now=1000,serial=0,balance=40,room=false,offered=false,teacherApproved=false;
let visible=true,soloMounts=0,soloStops=0,multiMounts=0,multiStops=0;
let prepared=null,activeRenderer=null,oldInput=null;
const calls=[],attempts=new Map(),errors=[];
const copy=x=>JSON.parse(JSON.stringify(x));
const requestId=()=> 'r'+(++serial);
const quotes=[{gameId:'stairs',mode:'solo',coins:fee},{gameId:'bubble',mode:'friends',coins:fee}];
const context=()=>({version:1,self,coinBalance:balance,available:true,reason:null,policyRevision:'policy1',serverNowMs:now,warningAt:50000,stopAt:80000,quotes});
const invitation=()=>({version:1,state:'offered',serverNowMs:now,offerId,matchId:'teacher-match',gameId:'bubble',startBy:40000,stopAt:90000});
const preparation=mode=>({version:1,state:'ready',attemptId:ids[mode],admissionId:prepIDs[mode],matchId:mode+'-match',gameId:'puzzle-bubble',expiresAt:40000,...(mode==='teacher'?{offerId}:{})});
function make(q){
 assert.ok(!attempts.has(q.attemptId),'duplicate start');
 assert.ok(![...attempts.values()].some(v=>!v.receipt),'overlapping attempt');
 const teacher=q.mode==='teacher';
 const grant={grantId:grants[q.mode]??'grant-'+q.attemptId,matchId:teacher||q.mode==='friends'?q.mode+'-match':'solo-match-'+q.attemptId,attemptId:q.attemptId,gameId:q.gameId,mode:q.mode,startBy:40000,warningAt:teacher?90000:50000,stopAt:teacher?90000:80000,payment:teacher?'free':'committed'};
 if(!teacher)balance-=fee;
 const a={grant,started:false,hostEnd:false,receipt:null};attempts.set(q.attemptId,a);return a;
}
function requireAttempt(q){const a=attempts.get(q.attemptId);assert.ok(a,'unknown attempt');return a}
function result(q){const a=attempts.get(q.attemptId);return a?.receipt?{state:'terminal',receipt:a.receipt}:a?{state:'granted',grant:a.grant}:{state:'pending',attemptId:q.attemptId}}
const transport=async(op,q)=>{
 assert.equal(q.version,1);calls.push({op,q:copy(q)});
 switch(op){
 case 'getRecoveryScope':return {version:1,scope:'a'.repeat(64)};
 case 'bootstrap':return {version:1,registration:'registered',serverNowMs:now,self};
 case 'getContext':return context();
 case 'getTeacherOffer':return offered?invitation():{version:1,state:'none',serverNowMs:now};
 case 'getTeacherPreparation':assert.equal(q.offerId,offerId);return preparation('teacher');
 case 'listRooms':
  assert.equal(q.gameId,'bubble');assert.equal(q.scope,'class');
  return {version:1,rooms:room?[{roomId,gameId:q.gameId,capacity:2,memberCount:2,revision:1,state:'open',owner:true,members:[{...self,self:true,ready:true},{number:3,displayName:'Peer',self:false,ready:true}]}]:[]};
 case 'getRoomPreparation':assert.equal(q.roomId,roomId);return preparation('friends');
 case 'admission':{
  const mode=q.attemptId===ids.teacher?'teacher':'friends';
  assert.equal(q.attemptId,ids[mode]);assert.equal(q.admissionId,prepIDs[mode]);
  return {version:1,state:'ready',attemptId:q.attemptId,admissionId:q.admissionId,matchId:mode+'-match',sessionId:sessionIDs[mode],playerToken:tokens[mode]};
 }
 case 'requestStart':{
  assert.notEqual(q.mode,'teacher','teacher must not send client start');
  if(q.mode==='friends')assert.equal(q.roomId,roomId);
  const a=make(q);
  if(q.mode==='solo'&&soloMounts===0)throw Error('lost committed reply');
  return {state:'granted',grant:a.grant};
 }
 case 'getAttempt':
  if(q.attemptId===ids.teacher&&teacherApproved&&!attempts.has(q.attemptId))make({mode:'teacher',gameId:'bubble',attemptId:q.attemptId});
  return result(q);
 case 'started':{
  const a=requireAttempt(q);assert.equal(q.grantId,a.grant.grantId);assert.equal(a.started,false);a.started=true;return {ok:true};
 }
 case 'getHostBarrier':{
  const a=requireAttempt(q),g=a.grant;assert.equal(q.grantId,g.grantId);assert.equal(q.sessionId,sessionIDs[g.mode]);return {version:1,state:'ready',attemptId:q.attemptId,matchId:g.matchId,grantId:g.grantId,sessionId:q.sessionId};
 }
 case 'getHostOutcome':{
  const a=requireAttempt(q),g=a.grant;assert.equal(q.matchId,g.matchId);assert.equal(q.grantId,g.grantId);assert.notEqual(g.mode,'solo');
  return a.hostEnd?{version:1,state:'confirmed',attemptId:q.attemptId,matchId:g.matchId,grantId:g.grantId,reason:'normal'}:{version:1,state:'pending',attemptId:q.attemptId};
 }
 case 'reportEnd':{
  const a=requireAttempt(q),g=a.grant;assert.equal(q.matchId,g.matchId);assert.ok(a.started);assert.equal(q.reason,'normal');assert.ok(g.mode==='solo'||a.hostEnd);assert.equal(a.receipt,null);
  a.receipt={receiptId:'receipt-'+q.attemptId,matchId:g.matchId,attemptId:q.attemptId,status:g.mode==='teacher'?'free':'settled'};
  if(g.mode==='teacher')offered=false;else if(g.mode==='friends')room=false;
  return {state:'terminal',receipt:a.receipt};
 }
 case 'getSettlement':{
  const a=requireAttempt(q);return a.receipt?{state:'terminal',receipt:a.receipt}:{state:'pending',attemptId:q.attemptId};
 }
 default:throw Error('unexpected operation '+op);
 }
};
const phone=createPhoneClient({transport});
const mono=()=>now-1000,clock=createPhoneClock(mono);
// Use the real registered browser journal and recovery projection. In Node
// only its storage and exclusive lock APIs are stand-ins; browser lock tests
// live separately in the real Chromium scope qualification.
let held=false;
const storage=new Map();
Object.defineProperty(globalThis,'isSecureContext',{value:true,configurable:true});
Object.defineProperty(globalThis,'localStorage',{value:{
 getItem:k=>storage.get(k)??null,
 setItem:(k,v)=>storage.set(k,String(v))
},configurable:true});
Object.defineProperty(globalThis,'navigator',{value:{locks:{
 async request(_name,options,fn){assert.equal(options.ifAvailable,true);assert.equal(options.mode,'exclusive');if(held)return fn(null);held=true;try{return await fn({})}finally{held=false}}
}},configurable:true});
const {scope,journal}=await acquireRegisteredCenterJournal({phone});assert.equal(scope,'a'.repeat(64));
await assert.rejects(()=>acquireRegisteredCenterJournal({phone}),/CENTER_JOURNAL_BUSY/);
const driver=createLaunchDriver({journal,clock:clock.now});
const bridge=createPhoneLaunchBridge({phone,driver,clock,monotonic:mono});
const lobby=createPhoneLobby({phone,requestId});
const review=createAdmissionReview({phone,bridge,driver,now:clock.now,openLobby:async({gameId,admission})=>{
 assert.equal(gameId,'bubble');assert.equal(activeRenderer,null);
 const mode=admission.attemptId===ids.teacher?'teacher':'friends';
 assert.equal(admission.playerToken,tokens[mode]);
 let live=false,input=false,destroyed=false;
 return {
  snapshot:()=>({connected:!destroyed,choiceReady:true,playing:live}),
  activate(grant,barrier){assert.equal(activeRenderer,null);assert.equal(barrier.grantId,grant.grantId);assert.equal(grant.attemptId,ids[mode]);activeRenderer=mode;live=true;multiMounts++},
  enableInput(id){assert.equal(id,grants[mode]);assert.equal(live,true);assert.equal(input,false);input=true},
  destroy(){if(destroyed)return;destroyed=true;if(live){assert.equal(activeRenderer,mode);activeRenderer=null;live=false;multiStops++}}
 };
}});
const monitor=createTeacherOfferMonitor({phone,bridge,clock,monotonic:mono,readPreparation:true});
const teacher=createTeacherForeground({monitor,review,driver,visible:()=>visible,onError:e=>errors.push(e.message)});
const runtime=createSoloRuntime({driver,bridge,visible:()=>visible,engine:{
 async prepare(x){assert.equal(prepared,null);assert.equal(activeRenderer,null);prepared=x},
 release(){prepared=null},
 mount(o){assert.equal(prepared.attemptId,o.attemptId);assert.equal(activeRenderer,null);activeRenderer='solo';soloMounts++;oldInput=o.beforeInput;return {stop(){assert.equal(activeRenderer,'solo');activeRenderer=null;soloStops++}}}
}});
const owner=createCenterOwner({lobby,review,driver,teacher,solo:runtime,doc:{get visibilityState(){return visible?'visible':'hidden'}},requestId,onError:e=>errors.push(e.message)});
const phase=()=>driver.snapshot().phase;
const assertStage=(p,m)=>{assert.equal(phase(),p);assert.equal(driver.snapshot().active?.mode??null,m)};
const count=op=>calls.filter(x=>x.op===op).length;
const consumeError=expected=>assert.equal(errors.shift(),expected);

await owner.bootstrap();assertStage('center',null);assert.equal(lobby.snapshot().registration,'registered');
await owner.selectSolo('stairs');assertStage('preparing','solo');assert.equal(activeRenderer,null);assert.equal(balance,40);
const first=driver.snapshot().active.attemptId;await owner.consent();assertStage('authorizing','solo');assert.equal(balance,37);assert.equal(activeRenderer,null);
offered=true;
const polls=count('getTeacherOffer');
for(const operation of [()=>owner.selectSolo('stairs'),()=>owner.list('bubble'),()=>owner.create(2),()=>owner.returnCenter()]){
 const n=calls.length;await operation();assert.equal(calls.length,n,'locked action issued transport request');
}
for(const x of ['CENTER_SOLO_LOCKED','CENTER_LOCKED','CENTER_LOCKED','CENTER_RESULT_REQUIRED'])consumeError(x);
await owner.pulse();assertStage('starting','solo');assert.equal(balance,37);
await owner.pulse();assertStage('playing','solo');assert.equal(activeRenderer,'solo');assert.equal(oldInput(),true);
runtime.disconnect();assertStage('playing','solo');await owner.pulse();assert.equal(count('getTeacherOffer'),polls);assert.equal(count('requestStart'),1);
runtime.end('normal');assertStage('settling','solo');assert.equal(oldInput(),false);assert.equal(activeRenderer,null);
await owner.pulse();assertStage('result','solo');const soloReceipt=driver.snapshot().active.receipt;assert.equal(soloReceipt.status,'settled');
await owner.returnCenter();assertStage('center',null);
await owner.pulse();assertStage('preparing','teacher');assert.equal(activeRenderer,null);assert.equal(balance,37);
await owner.pulse();assertStage('preparing','teacher');assert.equal(count('requestStart'),1);
teacherApproved=true;await owner.pulse();assertStage('starting','teacher');await owner.pulse();assertStage('playing','teacher');assert.equal(activeRenderer,'teacher');assert.equal(balance,37);
await owner.pulse();assertStage('playing','teacher');attempts.get(ids.teacher).hostEnd=true;
await owner.pulse();assertStage('settling','teacher');assert.equal(activeRenderer,null);
await owner.pulse();assertStage('result','teacher');const teacherReceipt=driver.snapshot().active.receipt;assert.equal(teacherReceipt.status,'free');assert.equal(balance,37);assert.equal(count('requestStart'),1);
await owner.returnCenter();await owner.pulse();assertStage('center',null);assert.equal(driver.snapshot().teacherOffer,null);
room=true;await owner.list('bubble');await owner.pulse();assertStage('preparing','friends');assert.equal(activeRenderer,null);
await owner.consent();assertStage('starting','friends');assert.equal(balance,34);await owner.pulse();assertStage('playing','friends');assert.equal(activeRenderer,'friends');
await owner.pulse();assertStage('playing','friends');attempts.get(ids.friends).hostEnd=true;await owner.pulse();assertStage('settling','friends');assert.equal(activeRenderer,null);
await owner.pulse();assertStage('result','friends');const friendReceipt=driver.snapshot().active.receipt;assert.equal(friendReceipt.status,'settled');
await owner.returnCenter();assertStage('center',null);
assert.equal(new Set([soloReceipt.id,teacherReceipt.id,friendReceipt.id]).size,3);
const stored=journal.load();assert.deepEqual(stored.seen,[first,ids.teacher,ids.friends]);assert.equal(stored.active,null);assert.ok(!JSON.stringify(stored).includes('test-teacher-token'));assert.ok(!JSON.stringify(stored).includes('test-friend-token'));assert.ok(!JSON.stringify(stored).includes(self.displayName));
assert.equal(count('requestStart'),2);assert.equal(count('started'),3);assert.equal(count('reportEnd'),3);assert.equal(soloMounts,1);assert.equal(soloStops,1);assert.equal(multiMounts,2);assert.equal(multiStops,2);assert.deepEqual(errors,[]);
owner.dispose();
await journal.close();
const reopened=await acquireRegisteredCenterJournal({phone});
assert.deepEqual(reopened.journal.load(),stored);
await reopened.journal.close();
const durableRaw=[...storage.values()].join('');
assert.ok(!durableRaw.includes('test-teacher-token'));assert.ok(!durableRaw.includes('test-friend-token'));assert.ok(!durableRaw.includes(self.displayName));
console.log('THREE_MODE_FRONTEND_COMPOSITION_PASS: one PhoneClient/bridge/driver/owner/journal; solo lost reply -> read same attempt -> deferred teacher free -> paid friends; no overlap/token persistence; synthetic authority and renderer only');

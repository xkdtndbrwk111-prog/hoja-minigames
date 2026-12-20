import {scopedGameMap} from './scoped-game-map.mjs';
// PhoneClient -> existing launch-driver. No engine, ledger or network implementation.
// Only validated responses from the injected phone transport may enter authority().
import {validatePhoneEvent} from './phone-client.mjs';
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(x);
const assert=(x,m)=>{if(!x)throw Error(m)};
export function createPhoneLaunchBridge({phone,driver,clock,monotonic,extraScopedGames=false}){
 const hostGames=scopedGameMap(extraScopedGames);
 // A new bridge has no live renderer/host credential. An active multi
 // projection loaded before boot is observation-only immediately, even
 // if the first context refresh fails or callers race the restore.
 let restoredMulti=['friends','teacher'].includes(driver.snapshot().active?.mode),restoreRequired=restoredMulti;
 let context=null,selection=null,teacherSelection=null,sentStart=null,reported=null,observed=null,busy=false;
 const snapshot=()=>driver.snapshot();
 const active=()=>snapshot().active;
 const isCurrent=id=>active()?.attemptId===id;
 const ev=(type,extra={})=>({type,attemptId:active()?.attemptId,...extra});
 async function refreshContext(){
  context=null;const t=monotonic();
  const next=await phone.getContext();clock.sync(next.serverNowMs,t);context=next;return next;
 }
 function canStart(gameId,mode){
  if(!context?.available||clock.now()>=context.warningAt)return false;
  return mode==='teacher'?true:context.quotes.some(q=>q.gameId===gameId&&q.mode===mode);
 }
 async function exclusive(fn){assert(!busy,'PHONE_BRIDGE_BUSY');busy=true;try{return await fn()}finally{busy=false}}
 async function select(input){return exclusive(async()=>{
  assert(snapshot().phase==='center','BUSY');assert(id(input.attemptId)&&id(input.requestId),'BAD_ATTEMPT');
  assert(['solo','friends','teacher'].includes(input.mode)&&id(input.gameId),'BAD_MODE');
  assert(input.mode==='friends'?id(input.roomId)&&!input.offerId:input.mode==='teacher'?id(input.offerId)&&!input.roomId:!input.roomId&&!input.offerId,'BAD_SCOPE');
  await refreshContext();assert(canStart(input.gameId,input.mode),'PHONE_START_LOCKED');
  driver.ui({type:'select',attemptId:input.attemptId,gameId:input.gameId,mode:input.mode,...(input.offerId?{offerId:input.offerId}:{})});
  restoredMulti=false;restoreRequired=false;teacherSelection=null;selection={requestId:input.requestId,attemptId:input.attemptId,gameId:input.gameId,mode:input.mode,...(input.roomId?{roomId:input.roomId}:{}),...(input.offerId?{offerId:input.offerId}:{})};sentStart=null;reported=null;observed=null;
  return snapshot();
 })}
 // Teacher preparation is a server-assigned correlation, not a grant.
 // Separate from leisure policy; no requestStart in this candidate phase.
 async function selectTeacherPreparation(input){return exclusive(async()=>{
  assert(snapshot().phase==='center'&&!active(),'BUSY');
  assert(input?.mode==='teacher'&&id(input.attemptId)&&id(input.offerId)&&id(input.gameId)&&id(input.requestId),'BAD_OFFER');
  const t=monotonic(),v=await phone.getTeacherOffer();clock.sync(v.serverNowMs,t);
  assert(v.state==='offered'&&v.offerId===input.offerId&&v.gameId===input.gameId&&v.matchId===input.matchId&&v.startBy===input.expiresAt&&clock.now()<v.startBy,'PHONE_TEACHER_OFFER_STALE');
  assert(snapshot().phase==='center'&&!active(),'BUSY');
  const p=await phone.getTeacherPreparation({offerId:v.offerId});
  assert(p.state==='ready'&&p.attemptId===input.attemptId&&p.admissionId===input.admissionId&&p.matchId===v.matchId&&p.expiresAt===v.startBy&&p.gameId===hostGames[v.gameId]&&clock.now()<v.startBy,'PHONE_TEACHER_PREPARATION_STALE');
  assert(snapshot().phase==='center'&&!active(),'BUSY');
  const old=snapshot().teacherOffer;if(old&&old.offerId!==v.offerId)driver.authority({type:'teacher-clear',offerId:old.offerId});
  if(snapshot().teacherOffer?.offerId!==v.offerId)driver.authority({type:'teacher-offer',offerId:v.offerId,gameId:v.gameId});
  driver.ui({type:'select',attemptId:p.attemptId,gameId:v.gameId,mode:'teacher',offerId:v.offerId});
  restoredMulti=false;restoreRequired=false;teacherSelection={attemptId:p.attemptId,offerId:v.offerId,matchId:v.matchId,gameId:v.gameId,startBy:v.startBy,stopAt:v.stopAt};selection=null;sentStart=null;reported=null;observed=null;
  return snapshot();
 })}
 function validateGrant(g,x){
  assert(g.attemptId===x.attemptId&&g.gameId===x.gameId&&g.mode===x.mode,'PHONE_GRANT_MISMATCH');
  if(x.mode==="teacher"&&teacherSelection){const t=teacherSelection;assert(g.attemptId===t.attemptId&&g.matchId===t.matchId&&g.startBy===t.startBy&&g.stopAt===t.stopAt&&g.warningAt===t.stopAt&&g.payment==="free","PHONE_TEACHER_GRANT_MISMATCH")}
  if(x.grant)assert(g.grantId===x.grant.grantId&&g.matchId===x.grant.matchId&&g.startBy===x.grant.startBy&&g.warningAt===x.grant.warningAt&&g.stopAt===x.grant.stopAt&&g.payment===x.grant.payment,'PHONE_GRANT_CONFLICT');
 }
 function applyReceipt(r){
  const x=active();assert(x&&r.attemptId===x.attemptId,'PHONE_ATTEMPT_MISMATCH');
  const known=x.grant?.matchId??observed?.matchId??(x.mode==="teacher"?teacherSelection?.matchId:null);
  assert(!known||known===r.matchId,'PHONE_MATCH_MISMATCH');
  assert(x.mode==='teacher'?['free','not-charged'].includes(r.status):['settled','refunded','not-charged'].includes(r.status),'PHONE_RECEIPT_MODE');
  if(snapshot().phase==='result'){assert(x.receipt.id===r.receiptId&&x.receipt.status===r.status,'PHONE_RECEIPT_CONFLICT');return snapshot()}
  if(snapshot().phase==='authorizing'||snapshot().phase==='starting')driver.engine(ev('start-failed'));
  // A terminal receipt alone does not prove the reason or authority of a live match end.
  assert(snapshot().phase==='settling','PHONE_HOST_END_REQUIRED');
  driver.authority(ev('settlement',{matchId:r.matchId,receiptId:r.receiptId,status:r.status}));
  return snapshot();
 }
 function applyAttempt(r){
  const x=active();assert(x,'NO_ATTEMPT');
  if(r.state==='pending')return snapshot();
  if(r.state==='terminal')return applyReceipt(r.receipt);
  if(r.state==='denied'){
   assert(!x.grant&&!observed,'PHONE_DENIAL_CONFLICT');
   if(snapshot().phase==='authorizing')driver.authority(ev('start-denied'));
   // If already settling, only an actual terminal receipt can close it.
   return snapshot();
  }
  const g=r.grant;validateGrant(g,x);
  if(observed)assert(JSON.stringify(observed)===JSON.stringify(g),'PHONE_GRANT_CONFLICT');
  observed=g;
  if(snapshot().phase==='authorizing'){
   // Late grant is not permission to launch. Reconcile it without installing it.
   if(clock.now()>=g.startBy||(!(x.mode==="teacher"&&teacherSelection)&&(!context?.available||g.warningAt>context.warningAt||g.stopAt>context.stopAt))){driver.engine(ev('start-failed'));return snapshot()}
   driver.authority(ev('grant',{grant:g}));
  }
  return snapshot();
 }
 async function ready(){return exclusive(async()=>{
  assert(snapshot().phase==='preparing'&&selection&&isCurrent(selection.attemptId),'BAD_PHASE');
  const key=selection.attemptId;await refreshContext();
  assert(isCurrent(key)&&snapshot().phase==='preparing','STALE_ATTEMPT');
  assert(canStart(selection.gameId,selection.mode),'PHONE_START_LOCKED');
  driver.engine(ev('engine-ready'));sentStart=key;
  // Even if the first reply is lost, never issue another start mutation.
  try{const r=await phone.requestStart(selection);if(isCurrent(key))return applyAttempt(r)}catch(e){if(e.message!=='PHONE_UNKNOWN')throw e}
  return snapshot();
 })}
 // Teacher clients never dispatch requestStart. The board alone starts the
 // host; polling only reads the exact assigned attempt. A pending reply does
 // not create a launch effect. A late grant remains a reconciliation case.
 async function pollTeacherStart(){return exclusive(async()=>{
  const x=active(),t=teacherSelection;
  assert(snapshot().phase==='preparing'&&x?.mode==='teacher'&&t&&t.attemptId===x.attemptId,'BAD_PHASE');
  const r=await phone.getAttempt({attemptId:t.attemptId});
  assert(isCurrent(t.attemptId)&&snapshot().phase==='preparing','STALE_ATTEMPT');
  if(r.state==='granted')validateGrant(r.grant,x);
  else if(r.state==='terminal')assert(r.receipt.matchId===t.matchId&&['free','not-charged'].includes(r.receipt.status),'PHONE_TEACHER_RECEIPT_MISMATCH');
  else if(r.state==='denied'){driver.ui(ev('cancel'));return snapshot()}
  if(r.state==='pending'&&clock.now()<t.startBy)return snapshot();
  driver.engine(ev('teacher-ready'));
  if(r.state==='pending'){driver.engine(ev('start-failed'));return snapshot()}
  return applyAttempt(r);
 })}
 // Registered multiplayer recovery is observation only: a reload is neither
 // a server fault nor permission to mount, charge or send a new end hint.
 async function restoreMultiplayer(){return exclusive(async()=>{
  const x=active();
  if(x){
   assert(['friends','teacher'].includes(x.mode),'PHONE_RESTORE_MODE');
   restoredMulti=true;restoreRequired=true;
  }
  await refreshContext();
  if(!x)return snapshot();
  assert(isCurrent(x.attemptId),'STALE_ATTEMPT');
  const restored=snapshot().phase==='result'?await verifyResult():driver.restart();
  restoreRequired=false;return restored;
 })}
 // A local terminal projection is not proof of settlement. Read the exact
 // authenticated attempt and compare every known correlation before showing it.
 async function verifyResult(){
  const x=active();assert(snapshot().phase==='result'&&x?.receipt,'BAD_PHASE');
  const r=await phone.getSettlement({attemptId:x.attemptId});
  assert(isCurrent(x.attemptId)&&snapshot().phase==='result','STALE_ATTEMPT');
  assert(r.state==='terminal','PHONE_RECEIPT_UNCONFIRMED');
  return applyReceipt(r.receipt);
 }
 async function verifyRestoredResult(){return exclusive(async()=>{
  assert(!restoreRequired,'PHONE_RESTORE_REQUIRED');return verifyResult();
 })}
 async function reconcile(){return exclusive(async()=>{
  assert(!restoreRequired,'PHONE_RESTORE_REQUIRED');
  const x=active(),phase=snapshot().phase;if(!x||!['authorizing','settling'].includes(phase))return snapshot();
  if(phase==='authorizing'){const r=await phone.getAttempt({attemptId:x.attemptId});if(isCurrent(x.attemptId))return applyAttempt(r);return snapshot()}
  // An old ambiguous start must be looked up before reporting an end.
  if(!x.grant&&!observed){const r=await phone.getAttempt({attemptId:x.attemptId});if(!isCurrent(x.attemptId))return snapshot();applyAttempt(r);if(snapshot().phase==='result')return snapshot()}
  const matchId=x.grant?.matchId??observed?.matchId;
  if(!restoredMulti&&matchId&&reported!==x.attemptId){reported=x.attemptId;try{const r=await phone.reportEnd({attemptId:x.attemptId,matchId,reason:x.ended.reason});if(isCurrent(x.attemptId)&&r.state==='terminal')return applyReceipt(r.receipt)}catch(e){if(e.message!=='PHONE_UNKNOWN')throw e}}
  const r=await phone.getSettlement({attemptId:x.attemptId});if(isCurrent(x.attemptId)&&r.state==='terminal')return applyReceipt(r.receipt);return snapshot();
 })}
 async function started(){return exclusive(async()=>{
  assert(!restoredMulti&&!restoreRequired,'PHONE_RESTORE_READ_ONLY');
  const x=active();assert(snapshot().phase==='playing'&&x?.grant,'BAD_PHASE');const key=x.attemptId;
  await phone.started({attemptId:key,grantId:x.grant.grantId});
  if(isCurrent(key)){const effect=driver.effects().find(e=>e.kind==='started'&&e.attemptId===key);if(effect)driver.ack(effect.effectId)}return snapshot();
 })}
 function phoneEvent(raw){
  const e=validatePhoneEvent(raw);
  // Existing driver preempts on teacher-offer; live preemption timing/refunds are not approved.
  // Defer offers during any non-center phase until caller can apply the offer safely.
  if(e.type==='teacher-offer'&&snapshot().phase!=='center')return {deferred:true,event:e};
  if(e.type==='teacher-clear'&&snapshot().teacherOffer?.offerId!==e.offerId)return {ignored:true};
  return driver.authority(e);
 }
 return Object.freeze({refreshContext,select,selectTeacherPreparation,pollTeacherStart,ready,reconcile,restoreMultiplayer,verifyRestoredResult,started,phoneEvent,
  context:()=>context?JSON.parse(JSON.stringify(context)):null,snapshot});
}

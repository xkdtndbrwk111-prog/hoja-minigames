import {scopedGameMap} from './scoped-game-map.mjs';
// V0.1d review-only lifecycle. No production route, host discovery, payment or event authority.
// V0.1e preparation read; selection attempt remains supplied by trusted harness.
// V0.1d injected authorization retained only for earlier regression tests.
// The original launch driver is the sole state machine; do not drain mount-engine elsewhere.
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(x);
const check=(v,m)=>{if(!v)throw Error(m)};
export function createAdmissionReview({phone,bridge,driver,preparePicker,verifyHostBarrier,mountRenderer,openLobby,now,recoveryScope=null,extraScopedGames=false}){
 const HOST_GAME=scopedGameMap(extraScopedGames);
 check((typeof verifyHostBarrier==='function'||typeof phone?.getHostBarrier==='function')&&(typeof openLobby==='function'||[preparePicker,mountRenderer].every(f=>typeof f==='function')),'MISSING_REVIEW_PORT');
 let retrySelection=null,preparation=null,credential=null,picker=null,lobby=null,renderer=null,busy=false,mounted=false,choiceReady=false,started=false;
 const state=()=>driver.snapshot(),active=()=>state().active;
 const event=(type,extra={})=>({type,attemptId:active()?.attemptId,...extra});
 const same=(key,phase)=>active()?.attemptId===key&&state().phase===phase;
 function clear(){retrySelection=null;preparation=null;credential=null;choiceReady=false;picker?.destroy?.();picker=null;lobby?.destroy?.();lobby=null;renderer?.destroy?.();renderer=null;mounted=false;started=false}
 function clean(){if(!['preparing','authorizing','starting','playing','recovering'].includes(state().phase))clear()}
 function failStart(){if(['authorizing','starting'].includes(state().phase))driver.engine(event('start-failed'));clean()}
 function validateMatch(){const s=state();if(s.phase==='starting'&&!mounted&&(!credential||s.active.grant.matchId!==credential.matchId)){failStart();throw Error('ADMISSION_GRANT_MISMATCH')}}
 async function exclusive(fn){check(!busy,'ADMISSION_BUSY');busy=true;try{await fn()}finally{busy=false;clean()}return snapshot()}
 function snapshot(){const s=state();return {phase:s.phase,attemptId:s.active?.attemptId??null,gameId:s.active?.gameId??null,admitted:!!credential,choiceReady:lobby?lobby.snapshot().choiceReady:choiceReady,connected:lobby?lobby.snapshot().connected:choiceReady,hostPlaying:lobby?lobby.snapshot().playing:mounted,mounted,busy}}
 function prepare(selection,authorization){return exclusive(async()=>{
  check(state().phase==='center','BAD_PHASE');if(authorization!==undefined)check(id(authorization?.admissionId)&&authorization.attemptId===selection.attemptId,'ADMISSION_AUTH_REQUIRED');
  else check(typeof now==='function'&&Object.hasOwn(HOST_GAME,selection.gameId),'ADMISSION_AUTH_REQUIRED');
  clear();await bridge.select(selection);await resolvePreparation(selection,authorization);
 })}
 function prepareRoom(selection){return exclusive(async()=>{
  check(state().phase==='center'&&selection?.mode==='friends'&&id(selection.roomId)&&id(selection.requestId)&&!Object.hasOwn(selection,'attemptId')&&Object.hasOwn(HOST_GAME,selection.gameId),'ROOM_PREPARATION_REQUIRED');
  clear();await bridge.refreshContext();
  const p=await phone.getRoomPreparation({roomId:selection.roomId});
  if(p.state==='denied')return;
  check(p.gameId===HOST_GAME[selection.gameId]&&p.expiresAt>now(),'ADMISSION_PREPARATION_INVALID');
  const assigned={...selection,attemptId:p.attemptId};
  await bridge.select(assigned);
  preparation=p;
  await resolvePreparation(assigned,{attemptId:p.attemptId,admissionId:p.admissionId});
 })}
 function prepareTeacher(offer,p){return exclusive(async()=>{
  check(state().phase==='center'&&offer?.state==='offered'&&p?.state==='ready'&&p.offerId===offer.offerId&&p.matchId===offer.matchId&&p.gameId===HOST_GAME[offer.gameId]&&p.expiresAt===offer.startBy,'TEACHER_PREPARATION_REQUIRED');
  clear();
  const selection={mode:'teacher',gameId:offer.gameId,offerId:offer.offerId,matchId:offer.matchId,requestId:p.attemptId,attemptId:p.attemptId,admissionId:p.admissionId,expiresAt:p.expiresAt};
  await bridge.selectTeacherPreparation(selection);
  preparation=p;await resolvePreparation(selection,{attemptId:p.attemptId,admissionId:p.admissionId});
 })}
 async function resolvePreparation(selection,authorization){
  const key=selection.attemptId;let reading=false;
  try{
   if(authorization===undefined){
    reading=true;const p=await phone.getAdmissionPreparation({attemptId:key});reading=false;retrySelection=null;
    check(same(key,'preparing'),'STALE_ATTEMPT');
    if(p.state==='denied'){driver.ui(event('cancel'));return snapshot()}
    check(p.gameId===HOST_GAME[selection.gameId]&&p.expiresAt>now(),'ADMISSION_PREPARATION_INVALID');
    preparation=p;authorization={attemptId:key,admissionId:p.admissionId};
   }
   const reply=await phone.admission({attemptId:key,admissionId:authorization.admissionId});
   check(same(key,'preparing'),'STALE_ATTEMPT');
   if(reply.state==='denied'){driver.ui(event('cancel'));return snapshot()}
   if(preparation)check(reply.matchId===preparation.matchId&&preparation.expiresAt>now(),'ADMISSION_PREPARATION_INVALID');
   credential=reply;
   // Only the original character picker / mock lobby is allowed here. No playerToken or live game.
   if(openLobby){lobby=await openLobby({gameId:selection.gameId,admission:reply});check(same(key,'preparing')&&lobby&&['snapshot','activate','enableInput','destroy'].every(k=>typeof lobby[k]==='function'),'LOBBY_FAILED')}
   else picker=preparePicker({gameId:selection.gameId,onReady:value=>{if(same(key,'preparing')&&credential)choiceReady=value===true}});
   return snapshot();
  }catch(e){
   if(reading&&e.message==='PHONE_UNKNOWN'&&same(key,'preparing')){retrySelection={...selection};throw Error('ADMISSION_UNKNOWN')}
   if(same(key,'preparing'))driver.ui(event('cancel'));clear();throw Error(e.message==='PHONE_UNKNOWN'?'ADMISSION_UNKNOWN':'ADMISSION_PREPARE_FAILED')
  }
 }
 function retryPreparation(){return exclusive(async()=>{
  check(retrySelection&&same(retrySelection.attemptId,'preparing')&&!credential,'ADMISSION_RETRY_UNAVAILABLE');
  await resolvePreparation(retrySelection,undefined);
 })}
 function ready(){return exclusive(async()=>{
  check(state().phase==='preparing'&&credential&&(lobby?lobby.snapshot().choiceReady:choiceReady),'ADMISSION_NOT_READY');
  if(preparation&&now()>=preparation.expiresAt){driver.ui(event('cancel'));clear();throw Error('ADMISSION_PREPARATION_EXPIRED')}
  await bridge.ready();validateMatch();return snapshot()
 })}
 function pollTeacherStart(){return exclusive(async()=>{
  check(state().phase==="preparing"&&active()?.mode==="teacher"&&credential&&preparation&&(lobby?lobby.snapshot().connected:choiceReady),"TEACHER_NOT_ADMITTED");
  await bridge.pollTeacherStart();validateMatch();
 })}
 function reconcile(){return exclusive(async()=>{await bridge.reconcile();validateMatch();return snapshot()})}
 function launch(canMount=()=>true){return exclusive(async()=>{
  driver.tick();clean();validateMatch();const s=state();check(s.phase==='starting'&&credential&&!mounted,'START_NOT_AUTHORIZED');
  const key=s.active.attemptId,g=s.active.grant,ad=credential;
  // Default to the candidate authenticated read. Injection retained only for legacy fixtures.
  const request={attemptId:key,sessionId:ad.sessionId,grantId:g.grantId};
  const proof=verifyHostBarrier?await verifyHostBarrier({...request,matchId:g.matchId}):await phone.getHostBarrier(request).then(r=>({...r,ready:r.state==='ready'}));
  driver.tick();clean();
  check(same(key,'starting')&&credential===ad&&!mounted,'START_NOT_AUTHORIZED');
  if(!proof||proof.ready!==true)return snapshot();
  if(proof.attemptId!==key||proof.matchId!==g.matchId||proof.sessionId!==ad.sessionId||proof.grantId!==g.grantId){failStart();throw Error('HOST_BARRIER_MISMATCH')}
  if(!canMount()||lobby&&!lobby.snapshot().connected)return snapshot();
  picker?.destroy?.();picker=null;
  try{
   // Scoped credential reaches only the injected renderer, never the driver or its journal.
   if(lobby){lobby.activate({...g,attemptId:key},proof);mounted=true;credential=null;return snapshot()}
   mounted=true;renderer=mountRenderer({gameId:s.active.gameId,sessionId:ad.sessionId,playerToken:ad.playerToken,matchId:g.matchId,grantId:g.grantId,attemptId:key});
   check(renderer&&typeof renderer.destroy==='function','RENDERER_FAILED');
   credential=null;return snapshot();
  }catch{failStart();throw Error('RENDERER_FAILED')}
 })}
 function playing(e){return exclusive(async()=>{
  const s=state();check(mounted&&!started&&(!lobby||lobby.snapshot().playing)&&s.phase==='starting'&&e.attemptId===s.active.attemptId&&e.grantId===s.active.grant.grantId,'PLAYING_NOT_CONFIRMED');
  driver.engine(event('engine-started',{grantId:e.grantId}));clean();
  if(state().phase==='playing'){if(lobby)lobby.enableInput(e.grantId);started=true;await bridge.started()}return snapshot()
 })}
 // Same document only. The original lobby retains the initial proven seat
 // session and live in-memory WS token. A fresh authenticated playing view
 // is necessary but not sufficient: current registration scope and the exact
 // existing active grant must also match. Do not call the pre-start barrier
 // again (StartBy may have passed), start/started/admission, or replay input.
 async function resumeSameDocument(key,g){
  const original=lobby,first=original?.snapshot();
  if(!mounted||!started||!original||first?.inputEnabled!==false||!first.playing||!Number.isSafeInteger(first.connectionEpoch)||!same(key,'playing')||typeof recoveryScope!=='string'||!(/^[a-f0-9]{64}$/).test(recoveryScope)||typeof phone.getRecoveryScope!=='function')return;
  const keys=['grantId','matchId','startBy','warningAt','stopAt','payment'];
  const epoch=first.connectionEpoch,match=()=>same(key,'playing')&&keys.every(k=>active().grant?.[k]===g[k])&&lobby===original&&mounted&&started&&original.snapshot().playing&&original.snapshot().inputEnabled===false&&original.snapshot().connectionEpoch===epoch;
  const scope=await phone.getRecoveryScope();if(!match()||scope.scope!==recoveryScope)return;
  const reply=await phone.getAttempt({attemptId:key});if(!match()||reply.state!=='granted')return;
  const grant=reply.grant,x=active();
  if(grant.attemptId!==key||grant.mode!==x.mode||grant.gameId!==x.gameId||keys.some(k=>grant[k]!==g[k]))return;
  const again=await phone.getRecoveryScope();if(again.scope!==recoveryScope||!match())return;
  driver.tick();clean();if(match())original.enableInput(g.grantId);
 }
 function pollHostEnd(){return exclusive(async()=>{
  const s=state();check(['playing','recovering'].includes(s.phase)&&s.active?.grant,'HOST_OUTCOME_NOT_READY');
  const {attemptId,grant}=s.active;
  const r=await phone.getHostOutcome({attemptId,matchId:grant.matchId,grantId:grant.grantId});
  if(r.state==='confirmed'&&active()?.attemptId===attemptId&&['playing','recovering'].includes(state().phase)){
   driver.authority({type:'host-end',attemptId,matchId:r.matchId,reason:r.reason});clean()
  }else if(r.state==='pending')await resumeSameDocument(attemptId,grant);
 })}
 function cancel(){check(!busy,'ADMISSION_BUSY');if(['preparing','authorizing'].includes(state().phase))driver.ui(event('cancel'));else if(state().phase==='starting')failStart();clean();return snapshot()}
 function tick(){driver.tick();clean();return snapshot()}
 function dispose(){check(!busy,'ADMISSION_BUSY');clear()}
 return Object.freeze({prepare,prepareRoom,prepareTeacher,retryPreparation,ready,pollTeacherStart,reconcile,launch,playing,pollHostEnd,cancel,tick,dispose,snapshot});
}

import {scopedGameMap} from './scoped-game-map.mjs';
// Candidate foreground poller. The authenticated PhoneClient is the only
// invitation source. An invitation is NOT a grant, admission or start command.
// A busy/settling player is never preempted here. No timers, storage, engine,
// coin calls or background launch; caller schedules poll while center is open.
const copy=x=>JSON.parse(JSON.stringify(x));
export function createTeacherOfferMonitor({phone,bridge,clock,monotonic,readPreparation=false,extraScopedGames=false}){
 const hostGames=scopedGameMap(extraScopedGames);
 if(typeof phone?.getTeacherOffer!=='function'||typeof bridge?.snapshot!=='function'||typeof bridge?.phoneEvent!=='function'||typeof clock?.sync!=='function'||typeof clock?.now!=='function'||typeof monotonic!=='function')throw Error('TEACHER_MONITOR_PORT');
 if(readPreparation&&typeof phone.getTeacherPreparation!=='function')throw Error('TEACHER_PREPARATION_PORT');
 let busy=false,disposed=false,offer=null,preparation=null,phase='waiting',generation=0;
 const snapshot=()=>({phase,offer:offer?copy(offer):null,preparation:preparation?copy(preparation):null,busy});
 function clearSignal(){
  const s=bridge.snapshot();
  if(s.phase==='center'&&s.teacherOffer)bridge.phoneEvent({type:'teacher-clear',offerId:s.teacherOffer.offerId});
 }
 async function poll(){
  if(disposed||busy)return snapshot();
  busy=true;const serial=++generation;
  // A previous invitation is not actionable while a read is outstanding.
  offer=null;preparation=null;phase='checking';
  try{
   const started=monotonic(),next=await phone.getTeacherOffer();
   if(disposed||serial!==generation)return snapshot();
   clock.sync(next.serverNowMs,started);
   const s=bridge.snapshot();
   if(next.state==='none'||clock.now()>=next.startBy&&next.state==='offered'){
    clearSignal();phase='waiting';return snapshot();
   }
   if(next.state!=='offered'||!Object.hasOwn(hostGames,next.gameId))throw Error('TEACHER_OFFER_INVALID');
   // Never invoke the underlying driver event while another attempt is live.
   if(s.phase!=='center'||s.active){phase='deferred';return snapshot()}
   const current=s.teacherOffer;
   if(current&&(current.offerId!==next.offerId||current.gameId!==next.gameId))clearSignal();
   const after=bridge.snapshot();
   if(after.phase!=='center'||after.active){phase='deferred';return snapshot()}
   if(after.teacherOffer?.offerId!==next.offerId||after.teacherOffer?.gameId!==next.gameId){
    bridge.phoneEvent({type:'teacher-offer',offerId:next.offerId,gameId:next.gameId});
   }
   offer=copy(next);phase='teacher-preparation-pending';
   if(!readPreparation)return snapshot();
   const p=await phone.getTeacherPreparation({offerId:next.offerId});
   if(disposed||serial!==generation)return snapshot();
   const cur=bridge.snapshot();
   if(cur.phase!=='center'||cur.active||cur.teacherOffer?.offerId!==next.offerId){offer=null;phase='deferred';return snapshot()}
   if(clock.now()>=next.startBy){offer=null;clearSignal();phase='waiting';return snapshot()}
   if(p.state==='denied')return snapshot();
   if(p.state!=='ready'||p.offerId!==next.offerId||p.matchId!==next.matchId||p.gameId!==hostGames[next.gameId]||p.expiresAt!==next.startBy||p.expiresAt<=clock.now())throw Error('TEACHER_PREPARATION_MISMATCH');
   // Only correlation IDs. No bearer, no start request, no renderer mount.
   preparation=copy(p);phase='teacher-preparation-ready';return snapshot();
  }catch(e){
   if(!disposed&&serial===generation){offer=null;preparation=null;phase='unavailable';clearSignal()}
   return snapshot();
  }finally{busy=false}
 }
 // The next composition must independently exchange the server-issued
 // preparation for admission; this monitor never starts or mounts a game.
 function dispose(){disposed=true;generation++;offer=null;preparation=null;phase='disposed';clearSignal();return snapshot()}
 return Object.freeze({poll,snapshot,dispose});
}

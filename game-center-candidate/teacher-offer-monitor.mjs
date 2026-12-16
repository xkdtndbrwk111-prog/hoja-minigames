// Candidate foreground poller. The authenticated PhoneClient is the only
// invitation source. An invitation is NOT a grant, admission or start command.
// A busy/settling player is never preempted here. No timers, storage, engine,
// coin calls or background launch; caller schedules poll while center is open.
const copy=x=>JSON.parse(JSON.stringify(x));
export function createTeacherOfferMonitor({phone,bridge,clock,monotonic}){
 if(typeof phone?.getTeacherOffer!=='function'||typeof bridge?.snapshot!=='function'||typeof bridge?.phoneEvent!=='function'||typeof clock?.sync!=='function'||typeof clock?.now!=='function'||typeof monotonic!=='function')throw Error('TEACHER_MONITOR_PORT');
 let busy=false,disposed=false,offer=null,phase='waiting',generation=0;
 const snapshot=()=>({phase,offer:offer?copy(offer):null,busy});
 function clearSignal(){
  const s=bridge.snapshot();
  if(s.phase==='center'&&s.teacherOffer)bridge.phoneEvent({type:'teacher-clear',offerId:s.teacherOffer.offerId});
 }
 async function poll(){
  if(disposed||busy)return snapshot();
  busy=true;const serial=++generation;
  // A previous invitation is not actionable while a read is outstanding.
  offer=null;phase='checking';
  try{
   const started=monotonic(),next=await phone.getTeacherOffer();
   if(disposed||serial!==generation)return snapshot();
   clock.sync(next.serverNowMs,started);
   const s=bridge.snapshot();
   if(next.state==='none'||clock.now()>=next.startBy&&next.state==='offered'){
    clearSignal();phase='waiting';return snapshot();
   }
   if(next.state!=='offered')throw Error('TEACHER_OFFER_INVALID');
   // Never invoke the underlying driver event while another attempt is live.
   if(s.phase!=='center'||s.active){phase='deferred';return snapshot()}
   const current=s.teacherOffer;
   if(current&&(current.offerId!==next.offerId||current.gameId!==next.gameId))clearSignal();
   const after=bridge.snapshot();
   if(after.phase!=='center'||after.active){phase='deferred';return snapshot()}
   if(after.teacherOffer?.offerId!==next.offerId||after.teacherOffer?.gameId!==next.gameId){
    bridge.phoneEvent({type:'teacher-offer',offerId:next.offerId,gameId:next.gameId});
   }
   offer=copy(next);phase='teacher-preparation-pending';return snapshot();
  }catch(e){
   if(!disposed&&serial===generation){offer=null;phase='unavailable';clearSignal()}
   return snapshot();
  }finally{busy=false}
 }
 // A subsequent server preparation read must be wired before any actual
 // teacher selection; do not expose a method to turn this offer into a start.
 function dispose(){disposed=true;generation++;offer=null;phase='disposed';clearSignal();return snapshot()}
 return Object.freeze({poll,snapshot,dispose});
}

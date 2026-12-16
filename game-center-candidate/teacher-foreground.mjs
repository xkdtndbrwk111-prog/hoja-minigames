// Foreground-only composition. Caller supplies the real authenticated ports.
// No direct URL execution, no independent host start, no forced paid preemption.
// Use one serialized pulse for the open game-center document.
export function createTeacherForeground({monitor,review,driver,visible=()=>true,onError=()=>{}}){
 let busy=false,closed=false;
 async function pulse(){
  if(closed||busy||!visible())return driver.snapshot();
  busy=true;
  try{
   const s=driver.snapshot();
   if(s.phase==='center'){
    const v=await monitor.poll();
    if(!closed&&visible()&&driver.snapshot().phase==='center'&&v.phase==='teacher-preparation-ready')await review.prepareTeacher(v.offer,v.preparation);
   }else if(s.active?.mode==='teacher'){
    review.tick();
    const next=driver.snapshot();
    if(next.phase==='preparing'&&review.snapshot().admitted&&review.snapshot().connected!==false)await review.pollTeacherStart();
    else if(next.phase==='starting'){
     if(!review.snapshot().mounted)await review.launch(()=>!closed&&visible());
     // A mounted renderer is not proof of playing. Existing lobby state
     // is checked by review.playing and can remain pending until next pulse.
     if(!closed&&visible()&&review.snapshot().mounted&&review.snapshot().hostPlaying!==false)await review.playing({attemptId:next.active.attemptId,grantId:next.active.grant.grantId});
    }else if(['playing','recovering'].includes(next.phase))await review.pollHostEnd();
    else if(['authorizing','settling'].includes(next.phase))await review.reconcile();
   }
  }catch(e){onError(e)}finally{busy=false}
  return driver.snapshot()
 }
 function dispose(){closed=true;monitor.dispose()}
 return Object.freeze({pulse,dispose,snapshot:()=>({busy,closed,state:driver.snapshot()})});
}

// Document-lifetime scheduling. Stops are reversible; disposal belongs to the owner.
// No timer callback queues another pulse while the controller is busy.
export function createTeacherForegroundScheduler({controller,doc,intervalMs=500,onError=()=>{}}){
 if(!doc||!controller||!Number.isFinite(intervalMs)||intervalMs<100)throw Error('FOREGROUND_SCHEDULER_PORT');
 let timer=null;
 const run=()=>{if(timer!==null&&doc.visibilityState==='visible')void controller.pulse().catch(onError)};
 function start(){if(timer!==null)return;timer=setInterval(run,intervalMs);doc.addEventListener('visibilitychange',run);run()}
 function stop(){if(timer===null)return;clearInterval(timer);timer=null;doc.removeEventListener('visibilitychange',run)}
 function dispose(){stop();controller.dispose()}
 return Object.freeze({start,stop,dispose});
}

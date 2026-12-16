// Foreground-only composition. Caller supplies the real authenticated ports.
// No direct URL execution, no independent host start, no forced paid preemption.
// Use one serialized pulse for the open game-center document.
export function createTeacherForeground({monitor,review,bridge,driver,visible=()=>true,onError=()=>{}}){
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
    if(next.phase==='preparing'&&review.snapshot().admitted)await review.pollTeacherStart();
    else if(next.phase==='starting'){
     if(!review.snapshot().mounted)await review.launch();
     // A mounted renderer is not proof of playing. Existing lobby state
     // is checked by review.playing and can remain pending until next pulse.
     if(review.snapshot().mounted)await review.playing({attemptId:next.active.attemptId,grantId:next.active.grant.grantId});
    }else if(['playing','recovering'].includes(next.phase))await review.pollHostEnd();
    else if(['authorizing','settling'].includes(next.phase))await review.reconcile();
   }
  }catch(e){onError(e)}finally{busy=false}
  return driver.snapshot()
 }
 function dispose(){closed=true;monitor.dispose()}
 return Object.freeze({pulse,dispose,snapshot:()=>({busy,closed,state:driver.snapshot()})});
}

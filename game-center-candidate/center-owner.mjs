// Candidate document-level owner for registered student room UI. The caller
// supplies the approved HTTPS/host composition; never discovers a server or
// allocates a match. A room draft is not a preparation and readiness is not a grant.
export function createCenterOwner({lobby,review,driver,teacher,solo=null,doc,requestId,paint=()=>{},onError=()=>{}}){
 let busy=false,closed=false;
 const visible=()=>!closed&&doc.visibilityState==='visible';
 const state=()=>({lobby:lobby.snapshot(),launch:driver.snapshot(),review:review.snapshot(),busy});
 const exclusive=async(fn)=>{if(closed||busy||!visible())return state();busy=true;try{await fn()}catch(e){onError(e)}finally{busy=false;if(!closed)paint(state());else{review.dispose();solo?.dispose()}}return state()};
 const roomReady=r=>!!r&&r.memberCount===r.capacity&&r.members.length===r.capacity&&r.members.every(x=>x.ready);
 const idle=()=>driver.snapshot().phase==='center'&&!lobby.snapshot().busy&&!lobby.snapshot().unknownGame;
 const act=(fn)=>exclusive(async()=>{if(!idle())throw Error('CENTER_LOCKED');await fn()});
 return Object.freeze({
  snapshot:state,bootstrap:()=>act(()=>lobby.bootstrap()),
  list:game=>exclusive(async()=>{const l=lobby.snapshot();if(driver.snapshot().phase!=='center'||l.busy||(l.unknownGame&&l.unknownGame!==game))throw Error('CENTER_LOCKED');await lobby.list(game)}),create:capacity=>act(()=>lobby.create(capacity)),join:id=>act(()=>lobby.join(id)),ready:value=>act(()=>lobby.ready(value)),leave:()=>act(()=>lobby.leave()),
  // One serialized owner for all three modes. No direct engine mount or coin
  // mutation; the solo runtime owns its exact authenticated grant lifecycle.
  selectSolo:game=>exclusive(async()=>{
   const l=lobby.snapshot(),s=driver.snapshot();
   if(!solo||!idle()||s.teacherOffer||l.room||l.registration!=='registered'||l.stage!=='center'||!l.context?.available||!l.context.quotes?.some(q=>q.gameId===game&&q.mode==='solo'))throw Error('CENTER_SOLO_LOCKED');
   // The teacher port may install a selected fresh teacher preparation.
   // Poll first, then recheck state; never preempt a paid or active attempt.
   await teacher.pulse();
   const next=driver.snapshot(),fresh=lobby.snapshot();
   if(!visible()||next.phase!=='center'||next.teacherOffer||fresh.room||fresh.busy||fresh.unknownGame||fresh.registration!=='registered'||fresh.stage!=='center'||!fresh.context?.available||!fresh.context.quotes?.some(q=>q.gameId===game&&q.mode==='solo'))throw Error('CENTER_SOLO_LOCKED');
   await solo.select({attemptId:requestId(),requestId:requestId(),gameId:game,mode:'solo'});
  }),
  // All selected students read their own frozen preparation. A room owner
  // cannot issue a start on behalf of the other students.
  pulse:()=>exclusive(async()=>{
   const s=driver.snapshot(),l=lobby.snapshot();
   if(s.phase==='center'){
    if(l.registration!=='registered'||l.busy||l.unknownGame)return;
    if(!l.room){await teacher.pulse();return}
    if(l.stage!=='center'||!l.context?.available)return;
    await lobby.list(l.room.gameId);
    if(!visible()||!idle())return;
    const r=lobby.snapshot().room;if(roomReady(r)&&r.roomId===l.room.roomId)await review.prepareRoom({requestId:requestId(),gameId:r.gameId,mode:'friends',roomId:r.roomId});
    return;
   }
   if(s.active?.mode==='solo'){if(!solo)throw Error('CENTER_SOLO_PORT');await solo.pulse();return}
   if(s.active?.mode==='teacher'){await teacher.pulse();return}
   if(s.active?.mode!=='friends')return;
   review.tick();const next=driver.snapshot();
   if(next.phase==='authorizing'||next.phase==='settling')await review.reconcile();
   else if(next.phase==='starting'){
    if(!review.snapshot().mounted)await review.launch(visible);
    if(visible()&&review.snapshot().mounted&&review.snapshot().hostPlaying)await review.playing({attemptId:next.active.attemptId,grantId:next.active.grant.grantId});
   }else if(['playing','recovering'].includes(next.phase))await review.pollHostEnd();
  }),
  consent:()=>exclusive(async()=>{const s=driver.snapshot();if(s.phase!=='preparing')throw Error('CENTER_CONSENT_LOCKED');if(s.active?.mode==='solo'){if(!solo)throw Error('CENTER_SOLO_PORT');await solo.consent();return}if(s.active?.mode!=='friends'||!review.snapshot().choiceReady)throw Error('CENTER_CONSENT_LOCKED');await review.ready()}),
  returnCenter:()=>exclusive(async()=>{const s=driver.snapshot();if(s.phase!=='result')throw Error('CENTER_RESULT_REQUIRED');driver.ui({type:'return',attemptId:s.active.attemptId});await lobby.bootstrap()}),
  dispose(){closed=true;teacher.dispose();solo?.dispose();if(!busy)review.dispose()}
 });
}

// Candidate pure transition model. Authority events require authenticated transport in production. No real coin or game engine access.
export function createLaunchState(){return {version:1,now:0,phase:"center",active:null,teacherOffer:null,seen:[],outbox:[],serial:0}}
export function launchTransition(previous,event){
 const s=JSON.parse(JSON.stringify(previous)),e=event;
 const assert=(condition,reason)=>{if(!condition)throw Error(reason)};
 const id=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,96}$/.test(v);
 const ms=v=>Number.isSafeInteger(v)&&v>=0;
 const modes=["board","solo","friends","teacher"],reasons=["normal","time-limit","voluntary","server-fault","start-failure","unconfirmed","teacher-priority"];
 const live=["playing","recovering"],pre=["preparing","authorizing","starting"];
 const effect=(kind,data={})=>s.outbox.push({effectId:"effect-"+(++s.serial),attemptId:s.active?.attemptId??null,kind,...data});
 const a=()=>{assert(s.active&&e.attemptId===s.active.attemptId,"STALE_ATTEMPT");return s.active};
 const isFree=m=>m==="solo"||m==="friends";
 const clearEffects=(...kinds)=>{s.outbox=s.outbox.filter(x=>x.attemptId!==s.active?.attemptId||!kinds.includes(x.kind))};
 const finish=(reason,source)=>{
   if(!s.active||!["playing","recovering","starting","authorizing"].includes(s.phase))return false;
   clearEffects("request-start","mount-engine","query-host","warning");
   s.active.ended={reason,source,at:s.now};s.phase="settling";
   effect("stop-engine",{reason});effect("report-end",{reason,source,at:s.now});return true;
 };
 const cancel=()=>{clearEffects("prepare-engine","request-start","mount-engine");effect("dispose-engine");s.phase="center";s.active=null};
 const enforce=()=>{
   const x=s.active;if(!x?.grant)return;
   if(pre.includes(s.phase)&&(s.now>=x.grant.warningAt||s.now>=x.grant.startBy)){finish("start-failure","controller");return}
   if(live.includes(s.phase)&&s.now>=x.grant.stopAt){finish("time-limit","controller");return}
   if(s.phase==="recovering"&&s.now>=x.recoverBy){finish("server-fault","controller");return}
   if(live.includes(s.phase)&&s.now>=x.grant.warningAt&&!x.warned){x.warned=true;effect("warning",{stopAt:x.grant.stopAt})}
 };
 assert(e&&typeof e.type==="string"&&ms(e.now)&&e.now>=s.now,"CLOCK_REGRESSION");
 s.now=e.now;const before=s.phase;
 // A restored multiplayer document has no renderer. A local clock crossing
 // the deadline while it was absent is not proof of a host end.
 const reloadMulti=e.type==="restart"&&s.active&&["friends","teacher"].includes(s.active.mode)&&s.phase!=="result";
 if(!reloadMulti)enforce();
 // Expiry wins over late engine/host events; return the expired state instead of discarding it.
 if(before!==s.phase&&s.phase==="settling"&&!["settlement","teacher-offer","teacher-clear","effect-ack","restart","tick"].includes(e.type))return s;
 switch(e.type){
 case "select":{
   assert(s.phase==="center"&&!s.active,"BUSY");assert(id(e.attemptId)&&id(e.gameId)&&modes.includes(e.mode)&&!s.seen.includes(e.attemptId),"BAD_ATTEMPT");
   assert(!s.teacherOffer||e.mode==="teacher","TEACHER_PRIORITY");assert(e.mode!=="teacher"||e.offerId===s.teacherOffer?.offerId&&e.gameId===s.teacherOffer?.gameId,"BAD_OFFER");
   s.seen.push(e.attemptId);s.active={attemptId:e.attemptId,gameId:e.gameId,mode:e.mode,offerId:e.offerId??null,grant:null,warned:false,connected:true,ended:null};s.phase="preparing";effect("prepare-engine",{gameId:e.gameId,mode:e.mode});break}
 case "teacher-ready":{const x=a();assert(s.phase==="preparing"&&x.mode==="teacher","BAD_PHASE");clearEffects("prepare-engine");s.phase="authorizing";break}
 case "engine-ready":a();assert(s.phase==="preparing","BAD_PHASE");clearEffects("prepare-engine");s.phase="authorizing";effect("request-start",{gameId:s.active.gameId,mode:s.active.mode,offerId:s.active.offerId});break;
 case "cancel":a();if(s.phase==="preparing"){cancel();break}if(s.phase==="authorizing"){finish("start-failure","controller");break}assert(false,"BAD_PHASE");break;
 case "start-denied":a();assert(s.phase==="authorizing","BAD_PHASE");cancel();break;
 case "grant":{
   const x=a(),g=e.grant;assert(s.phase==="authorizing","BAD_PHASE");
   assert(g&&id(g.grantId)&&id(g.matchId)&&g.gameId===x.gameId&&g.mode===x.mode&&g.attemptId===x.attemptId,"GRANT_MISMATCH");
   assert(ms(g.startBy)&&ms(g.warningAt)&&ms(g.stopAt)&&g.startBy>s.now&&g.startBy<=g.warningAt&&g.stopAt>=g.warningAt,"BAD_DEADLINE");
   assert(!isFree(x.mode)||g.stopAt===g.warningAt+30000,"BAD_DEADLINE");
   assert(g.payment===(isFree(x.mode)?"committed":x.mode==="teacher"?"free":"board-authorized"),"PAYMENT_REQUIRED");
   // Only opaque IDs and deadlines here. No bearer, roster, balance or credentials in journal.
   x.grant={grantId:g.grantId,matchId:g.matchId,startBy:g.startBy,warningAt:g.warningAt,stopAt:g.stopAt,payment:g.payment};
   clearEffects("request-start");s.phase="starting";effect("mount-engine",{gameId:x.gameId,mode:x.mode,grantId:g.grantId,matchId:g.matchId});break}
 case "engine-started":{const x=a();assert(s.phase==="starting"&&e.grantId===x.grant?.grantId,"BAD_PHASE");assert(s.now<x.grant.startBy,"GRANT_EXPIRED");clearEffects("mount-engine");s.phase="playing";effect("started",{matchId:x.grant.matchId});break}
 case "start-failed":a();assert(["starting","authorizing"].includes(s.phase),"BAD_PHASE");finish("start-failure","controller");break;
 case "engine-end":{
   const x=a();assert(live.includes(s.phase),"BAD_PHASE");assert(x.mode==="solo"||x.mode==="board","HOST_RESULT_REQUIRED");assert(["normal","voluntary"].includes(e.reason),"BAD_REASON");finish(e.reason,"engine");break}
 case "host-end":{
   const x=a();assert(live.includes(s.phase)&&["friends","teacher"].includes(x.mode)&&e.matchId===x.grant?.matchId,"BAD_HOST_RESULT");assert(["normal","server-fault","time-limit","voluntary"].includes(e.reason),"BAD_REASON");finish(e.reason,"host");break}
 case "disconnect":{
   const x=a();x.connected=false;if(s.phase==="preparing"){cancel();break}if(["authorizing","starting"].includes(s.phase)){finish("start-failure","controller");break}
   if(s.phase==="playing"&&["friends","teacher"].includes(x.mode)){assert(ms(e.recoverBy)&&e.recoverBy>s.now,"BAD_RECOVERY");s.phase="recovering";x.recoverBy=Math.min(e.recoverBy,x.grant.stopAt);effect("pause-engine");effect("query-host",{matchId:x.grant.matchId})}break}
 case "reconnect":{
   const x=a();x.connected=true;if(s.phase==="recovering"){assert(e.matchId===x.grant.matchId&&e.hostConfirmed===true,"HOST_CONFIRM_REQUIRED");clearEffects("query-host","pause-engine");s.phase="playing";effect("resume-engine",{matchId:x.grant.matchId})}break}
 case "tighten":{
   const x=a();assert(x.grant&&live.includes(s.phase)&&ms(e.warningAt)&&ms(e.stopAt)&&e.stopAt===e.warningAt+30000,"BAD_DEADLINE");assert(e.warningAt<=x.grant.warningAt&&e.stopAt<=x.grant.stopAt,"NO_EXTENSION");x.grant.warningAt=e.warningAt;x.grant.stopAt=e.stopAt;enforce();break}
 case "settlement":{
   const x=a();assert(s.phase==="settling","BAD_PHASE");assert(id(e.receiptId)&&["settled","refunded","free","not-charged"].includes(e.status),"BAD_RECEIPT");assert(!x.grant||e.matchId===x.grant.matchId,"GRANT_MISMATCH");assert(x.mode!=="teacher"||["free","not-charged"].includes(e.status),"BAD_RECEIPT");
   x.receipt={id:e.receiptId,status:e.status};clearEffects("report-end","query-host","started","pause-engine","resume-engine");s.phase="result";effect("show-result",{status:e.status});break}
 case "return":a();assert(s.phase==="result","BAD_PHASE");clearEffects("show-result");effect("dispose-engine");s.active=null;s.phase="center";break;
 case "teacher-offer":assert(id(e.offerId)&&id(e.gameId),"BAD_OFFER");s.teacherOffer={offerId:e.offerId,gameId:e.gameId};if(s.active&&isFree(s.active.mode)){if(s.phase==="preparing")cancel();else if(["authorizing","starting",...live].includes(s.phase))finish("teacher-priority","controller")}break;
 case "teacher-clear":assert(s.teacherOffer?.offerId===e.offerId,"BAD_OFFER");s.teacherOffer=null;break;
 case "effect-ack":assert(id(e.effectId),"BAD_EFFECT");s.outbox=s.outbox.filter(x=>x.effectId!==e.effectId);break;
 case "restart":if(s.active&&s.phase!=="result"){clearEffects("prepare-engine","request-start","mount-engine","started","pause-engine","resume-engine","warning","query-host");if(s.phase==="preparing"&&s.active.mode!=="teacher")cancel();else{if(reloadMulti)clearEffects("stop-engine","report-end","reconcile");if(s.phase!=="settling"){s.phase="settling";s.active.ended={reason:"unconfirmed",source:"controller",at:s.now}}effect("reconcile",{matchId:s.active.grant?.matchId??null});}}break;
 case "tick":break;
 default:assert(false,"UNKNOWN_EVENT");
 }
 if(s.phase==="starting"&&s.now>=s.active.grant.startBy)finish("start-failure","controller");
 return s;
}


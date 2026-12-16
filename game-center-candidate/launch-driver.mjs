// Candidate orchestration boundary. Inject authenticated authority and real durable journal later.
// No network, DOM, browser storage or actual coin access.
import {createLaunchState,launchTransition} from './launch-contract.mjs';
const CHANNELS=Object.freeze({
 ui:['select','cancel','return'],
 engine:['engine-ready','teacher-ready','engine-started','engine-end','start-failed'],
 authority:['grant','start-denied','host-end','reconnect','tighten','settlement','teacher-offer','teacher-clear'],
 link:['disconnect'],
 system:['tick','restart','effect-ack']
});
export function createLaunchDriver({journal,clock}){
 if(typeof journal?.load!=='function'||typeof journal?.save!=='function'||typeof clock!=='function')throw Error('MISSING_DEPENDENCY');
 const copy=x=>JSON.parse(JSON.stringify(x));const loaded=journal.load();let s=loaded??createLaunchState(),broken=false,busy=false,needsRecovery=!!loaded&&!!s.active&&s.phase!=='result';
 if(s.version!==1||!Array.isArray(s.outbox)||!Array.isArray(s.seen))throw Error('BAD_JOURNAL');
 function send(channel,event){
  if(broken)throw Error('JOURNAL_FAILED');
  if(busy)throw Error('REENTRANT_EVENT');
  if(needsRecovery&&!(channel==='system'&&event?.type==='restart'))throw Error('RECOVERY_REQUIRED');
  if(!CHANNELS[channel]?.includes(event?.type))throw Error('WRONG_CHANNEL');
  busy=true;
  try{
   const next=launchTransition(s,{...event,now:clock()});
   try{journal.save(copy(next))}catch{broken=true;throw Error('JOURNAL_FAILED')}
   s=next;if(event.type==='restart')needsRecovery=false;return copy(s);
  }finally{busy=false}
 }
 // Source separation is a programming boundary, not authentication.
 // Production callers must validate signed/authorized grants and receipts before authority().
 return Object.freeze({ui:e=>send('ui',e),engine:e=>send('engine',e),authority:e=>send('authority',e),link:e=>send('link',e),
 tick:()=>send('system',{type:'tick'}),restart:()=>send('system',{type:'restart'}),ack:effectId=>send('system',{type:'effect-ack',effectId}),
 snapshot:()=>copy(s),effects:()=>broken||needsRecovery?[]:copy(s.outbox)});
}

// Server-side isolated candidate. Store must supply durable atomic CAS.
// No network, ledger mutations, host grants or public routes are enabled here.
// Observations must originate from trusted, authenticated board/host ports.
import {schoolHostRoster,schoolResultIdentity} from './school-seat-projection.mjs';
import {schoolChargeBarrier} from './school-match-plan.mjs';
const check=v=>{if(!v)throw Error('SCHOOL_DISPATCH_DENIED')};
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(v);
const hex=(v,n)=>typeof v==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(v);
const ms=v=>Number.isSafeInteger(v)&&v>=0;
const copy=x=>JSON.parse(JSON.stringify(x));
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const pick=(o,k)=>Object.fromEntries(k.map(n=>[n,o[n]]));
const hostKeys=['serverId','boot','epoch','reservationId','sessionId','setupDigest','mappingDigest'];
const txKeys=['classId','boardId','epoch','policyRevision','registrationRevision','ids','fee','validUntil','matchId','txId'];
function initial(plan,mapping,host,txIds){
 schoolHostRoster(mapping);check(plan?.operational===false&&plan.school===mapping.school&&plan.matchId===mapping.matchId&&plan.gameId===mapping.gameId&&plan.warningAt===mapping.warningAt&&plan.stopAt===mapping.stopAt);
 check(id(host.serverId)&&hex(host.boot,48)&&id(host.epoch)&&hex(host.reservationId,48)&&hex(host.sessionId,48)&&hex(host.setupDigest,64)&&host.mappingDigest===mapping.digest);
 check(Array.isArray(txIds)&&txIds.length===plan.allocations.length&&txIds.every(id)&&new Set(txIds).size===txIds.length);
 const tx=plan.allocations.map((a,i)=>{
  check(eq([...mapping.seats.filter(s=>s.classId===a.classId).map(s=>s.studentId)].sort(),a.ids)&&mapping.seats.filter(s=>s.classId===a.classId).every(s=>s.registrationRevision===a.registrationRevision));
  return {...pick({...a,matchId:plan.matchId,txId:txIds[i]},txKeys),charge:false,compensate:false,settle:false,observation:null};
 });
 check(tx.reduce((n,x)=>n+x.ids.length,0)===mapping.seats.length);
 return {version:1,plan:copy(plan),mapping:copy(mapping),host:pick(host,hostKeys),tx,abort:false,start:false,hostStatus:'reserved',result:null,lastNow:0,serial:0};
}
function advance(old,event){
 const s=copy(old);check(ms(event.now)&&event.now>=s.lastNow);s.lastNow=event.now;s.serial++;
 const live=()=>!s.abort&&!s.start&&s.hostStatus==='reserved'&&event.now<s.plan.warningAt&&s.tx.every(t=>event.now<t.validUntil);
 const tx=()=>{const t=s.tx.find(x=>x.txId===event.txId);check(t);return t};
 switch(event.kind){
 case 'claim-charge':{const t=tx();check(live()&&!t.charge&&!t.observation);t.charge=true;break;}
 case 'observe-ledger':{
  const t=tx(),o=event.observation;
  check(eq(pick(o,txKeys),pick(t,txKeys))&&['committed','not-charged','refunded','settled','unknown'].includes(o.state));
  if(o.state==='unknown'){check(!t.observation||t.observation.state==='unknown');break}
  check(id(o.receiptId));
  if(o.state==='committed')check(t.charge&&!t.compensate&&!t.settle&&(!t.observation||t.observation.state==='committed'&&t.observation.receiptId===o.receiptId));
  if(o.state==='not-charged')check(!t.compensate&&(!t.observation||t.observation.state==='not-charged'&&t.observation.receiptId===o.receiptId));
  if(o.state==='refunded')check(t.compensate&&t.observation&&['committed','refunded'].includes(t.observation.state)&&(t.observation.state!=='refunded'||t.observation.receiptId===o.receiptId));
  if(o.state==='settled')check(s.result&&s.hostStatus==='started'&&t.settle&&!t.compensate&&t.observation&&['committed','settled'].includes(t.observation.state)&&(t.observation.state!=='settled'||t.observation.receiptId===o.receiptId));
  t.observation={...pick(o,txKeys),state:o.state,receiptId:o.receiptId};break;
 }
 case 'claim-start':{
  check(live()&&s.tx.every(t=>t.charge&&t.observation?.state==='committed')&&schoolChargeBarrier(s.plan,s.tx.map(t=>t.observation),event.now)==='all-committed');
  s.start=true;s.hostStatus='start-unknown';break;
 }
 case 'abort':s.abort=true;break;
 case 'observe-host':{
  const o=event.observation;check(o.matchId===s.plan.matchId&&eq(pick(o,hostKeys),s.host)&&['started','not-started'].includes(o.state));
  // A signed, final non-start proof must fence the exact reservation from any future start.
  if(o.state==='not-started')check(s.abort&&o.final===true&&['reserved','start-unknown','not-started'].includes(s.hostStatus));
  else check(s.start&&['start-unknown','started'].includes(s.hostStatus));
  s.hostStatus=o.state;break;
 }
 case 'observe-result':{
  // Caller verifies the native result signature/digest and authenticates the
  // host before calling. A digest-shaped string alone is not authentication.
  const o=event.observation;
  check(s.start&&s.hostStatus==='started'&&o.matchId===s.plan.matchId&&eq(pick(o,hostKeys),s.host)&&o.resultId===s.host.sessionId+'-1'&&hex(o.resultDigest,64)&&o.outcome==='normal');
  const identities=schoolResultIdentity(s.mapping,o.rows);
  const proof={resultId:o.resultId,resultDigest:o.resultDigest,identities};
  check(!s.result||eq(s.result,proof));s.result=proof;break;
 }
 case 'claim-settlement':{
  const t=tx();check(s.result&&s.hostStatus==='started'&&t.charge&&!t.compensate&&!t.settle&&t.observation?.state==='committed');
  t.settle=true;break;
 }
 case 'claim-compensation':{
  const t=tx();check(s.abort&&s.hostStatus==='not-started'&&t.charge&&!t.compensate&&t.observation?.state==='committed');t.compensate=true;break;
 }
 default:check(false);
 }
 return s;
}
// Journal is replayed on every operation; no unvalidated persisted snapshot is
// accepted. CAS conflict returns no dispatch permission. A claim returned once
// is the only authorization to invoke its exact command. Restart is read-only
// for every already claimed command, even if the process died before sending.
export function openSchoolDispatch({store,plan,mapping,host,txIds}){
 const seed=initial(plan,mapping,host,txIds);
 const recover=()=>{
  const log=store.load();check(log&&eq(log.seed,seed)&&Array.isArray(log.events)&&log.events.length<=512);
  return {log,s:log.events.reduce(advance,seed)};
 };
 if(store.load()===null)check(store.cas(null,{seed,events:[]}));
 recover();
 const apply=event=>{
  const {log,s}=recover(),next=advance(s,event);check(log.events.length<512);
  check(store.cas(log,{seed,events:[...log.events,copy(event)]}));
  return copy(next);
 };
 return Object.freeze({
  snapshot:()=>copy(recover().s),
  claimCharge:(txId,now)=>{const s=apply({kind:'claim-charge',txId,now});return pick(s.tx.find(t=>t.txId===txId),txKeys)},
  observeLedger:(txId,observation,now)=>apply({kind:'observe-ledger',txId,observation,now}),
  claimStart:now=>{const s=apply({kind:'claim-start',now});return {...s.host,matchId:s.plan.matchId,stopAt:s.plan.stopAt}},
  abort:now=>apply({kind:'abort',now}),
  observeHost:(observation,now)=>apply({kind:'observe-host',observation,now}),
  claimCompensation:(txId,now)=>{const s=apply({kind:'claim-compensation',txId,now});return pick(s.tx.find(t=>t.txId===txId),txKeys)},
  observeResult:(observation,now)=>apply({kind:'observe-result',observation,now}),
  claimSettlement:(txId,now)=>{const s=apply({kind:'claim-settlement',txId,now});return {...pick(s.tx.find(t=>t.txId===txId),txKeys),resultId:s.result.resultId,resultDigest:s.result.resultDigest}},
  status:()=>{
   const s=recover().s;
   if(s.result)return s.tx.every(t=>t.observation?.state==='settled')?'settled':'settling';
   if(s.hostStatus==='started')return 'started';
   if(s.abort&&s.hostStatus==='not-started'&&s.tx.every(t=>['not-charged','refunded'].includes(t.observation?.state)))return 'cancelled';
   if(s.abort||s.start)return 'reconcile';
   return 'preparing';
  }
 });
}

// Candidate only. A shared, minimal recovery projection for the three student
// modes. It stores correlation IDs, not credentials, host results or authority.
// Scope must be issued by an authenticated registration authority. Migration
// after revocation/re-registration remains explicit and fail-closed.
const key='hoja.gc.center.recovery.v1',legacyKey='hoja.gc.solo.recovery.v1';
// Share the legacy lock, so both journal owners cannot run at the same origin.
const lockName=legacyKey;
const require=ok=>{if(!ok)throw Error('CENTER_JOURNAL_LOCKED')};
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(v);
const num=v=>Number.isSafeInteger(v)&&v>=0;
const modes=['solo','friends','teacher'];
const phases=['center','preparing','authorizing','starting','playing','recovering','settling','result'];
const reasons=['normal','time-limit','voluntary','server-fault','start-failure','unconfirmed','teacher-priority'];
export function projectCenterRecovery(s){
 require(s&&s.version===1&&num(s.now)&&num(s.serial)&&phases.includes(s.phase)&&Array.isArray(s.seen)&&s.seen.length<=1024&&s.seen.every(id)&&new Set(s.seen).size===s.seen.length&&Array.isArray(s.outbox));
 // Teacher availability is a transient signal. It must be independently
 // authenticated again on the next open, not restored as authorization.
 require(s.teacherOffer===null||s.teacherOffer&&id(s.teacherOffer.offerId)&&id(s.teacherOffer.gameId));
 let active=null;
 if(s.phase==='center')require(s.active===null);
 else{
  const a=s.active;require(a&&modes.includes(a.mode)&&id(a.attemptId)&&s.seen.includes(a.attemptId)&&id(a.gameId)&&typeof a.warned==='boolean'&&typeof a.connected==='boolean');
  const teacher=a.mode==='teacher',multi=a.mode!=='solo';
  require(teacher?id(a.offerId):a.offerId===null);
  let grant=null,ended=null,receipt,recoverBy;
  if(a.grant!==null){
   const g=a.grant;require(g&&id(g.grantId)&&id(g.matchId)&&num(g.startBy)&&num(g.warningAt)&&num(g.stopAt)&&g.startBy<=g.warningAt&&g.warningAt<=g.stopAt);
   require(teacher?g.payment==='free'&&g.warningAt===g.stopAt:g.payment==='committed'&&g.stopAt-g.warningAt===30000);
   grant={grantId:g.grantId,matchId:g.matchId,startBy:g.startBy,warningAt:g.warningAt,stopAt:g.stopAt,payment:g.payment};
  }
  if(a.ended!==null){
   const e=a.ended;require(e&&reasons.includes(e.reason)&&num(e.at)&&e.at<=s.now&&(e.source==='controller'||(multi?e.source==='host':e.source==='engine')));
   ended={reason:e.reason,source:e.source,at:e.at};
  }
  if(s.phase==='result'){
   require(a.receipt&&id(a.receipt.id)&&(teacher?['free','not-charged']:['settled','refunded','not-charged']).includes(a.receipt.status));
   receipt={id:a.receipt.id,status:a.receipt.status};
  }else require(a.receipt===undefined);
  require(!['starting','playing','recovering'].includes(s.phase)||grant!==null);
  require(!['preparing','authorizing'].includes(s.phase)||grant===null);
  require(['settling','result'].includes(s.phase)?ended!==null:ended===null);
  if(s.phase==='recovering'){require(multi&&a.connected===false&&num(a.recoverBy)&&a.recoverBy<=grant.stopAt);recoverBy=a.recoverBy}
  active={attemptId:a.attemptId,gameId:a.gameId,mode:a.mode,offerId:a.offerId,grant,warned:a.warned,connected:a.connected,ended,...(recoverBy!==undefined?{recoverBy}:{}),...(receipt?{receipt}:{})};
 }
 // Effects are intentionally not executable after restore. The driver must
 // restart through its reconciliation transition, never remount or recharge.
 return {version:1,now:s.now,phase:s.phase,active,teacherOffer:null,seen:[...s.seen],outbox:[],serial:s.serial};
}
export async function acquireCenterJournal({scope}){
 require(globalThis.isSecureContext===true&&typeof scope==='string'&&/^[a-f0-9]{64}$/.test(scope)&&navigator.locks?.request&&globalThis.localStorage);
 let release,ready,failed;
 const acquired=new Promise((resolve,reject)=>{ready=resolve;failed=reject}),hold=new Promise(resolve=>release=resolve);
 const done=navigator.locks.request(lockName,{mode:'exclusive',ifAvailable:true},async lock=>{
  if(!lock){failed(Error('CENTER_JOURNAL_BUSY'));return}
  let closed=false,poisoned=false,last=null,lastSignature=null;
  const live=()=>require(!closed&&!poisoned);
  const signature=s=>JSON.stringify({...s,now:0});
  try{
   // No silent migration, deletion or double admission across namespaces.
   require(localStorage.getItem(legacyKey)===null);
   const raw=localStorage.getItem(key);
   if(raw!==null){
    require(raw.length<=256000);const v=JSON.parse(raw);require(v&&v.scope===scope);
    last=projectCenterRecovery(v.state);require(JSON.stringify(v)===JSON.stringify({scope,state:last}));lastSignature=signature(last);
   }
  }catch(e){failed(e);return}
  ready(Object.freeze({
   load(){live();return last===null?null:structuredClone(last)},
   save(s){
    live();try{
     const v=projectCenterRecovery(s);require(last===null||v.now>=last.now);
     const sig=signature(v);if(sig===lastSignature)return;
     const raw=JSON.stringify({scope,state:v});require(raw.length<=256000);
     localStorage.setItem(key,raw);require(localStorage.getItem(key)===raw);
     last=v;lastSignature=sig;
    }catch(e){poisoned=true;throw e}
   },
   async close(){if(!closed){closed=true;release()}await done}
  }));
  await hold;
 }).catch(e=>failed(e));
 return acquired;
}

// Candidate boot wrapper: acquire only an authenticated registration namespace,
// then check once more before handing a journal to the driver. Re-registration
// rotates the scope and causes HOLD; do not clear or migrate unresolved data.
// This local check is not a server-side generation fence for later mutations.
export async function acquireRegisteredCenterJournal({phone}){
 require(typeof phone?.getRecoveryScope==='function');
 const {scope}=await phone.getRecoveryScope();
 const journal=await acquireCenterJournal({scope});
 try{
  const current=await phone.getRecoveryScope();
  require(current.scope===scope);
  return Object.freeze({scope,journal});
 }catch(e){await journal.close();throw e}
}

// Isolated single-writer browser recovery journal, not payment authority.
// scope must be a future authenticated, non-secret registration namespace.
// Never use a session token, name, student number or URL as the namespace.
// No production caller or registration contract is enabled by this module.
const key='hoja.gc.solo.recovery.v1',lockName=key;
const require=(ok)=>{if(!ok)throw Error('SOLO_JOURNAL_LOCKED')};
const id=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(v);
const num=v=>Number.isSafeInteger(v)&&v>=0;
const phases=['center','preparing','authorizing','starting','playing','settling','result'];
const reasons=['normal','time-limit','voluntary','server-fault','start-failure','unconfirmed','teacher-priority'];
function project(s){
 require(s&&s.version===1&&num(s.now)&&num(s.serial)&&phases.includes(s.phase)&&s.teacherOffer===null&&Array.isArray(s.seen)&&s.seen.length<=1024&&s.seen.every(id)&&new Set(s.seen).size===s.seen.length&&Array.isArray(s.outbox));
 let active=null;
 if(s.phase==='center')require(s.active===null);
 else{
  const a=s.active;require(a&&a.mode==='solo'&&id(a.attemptId)&&s.seen.includes(a.attemptId)&&id(a.gameId)&&a.offerId===null&&typeof a.warned==='boolean'&&typeof a.connected==='boolean');
  let grant=null,ended=null,receipt;
  if(a.grant!==null){
   const g=a.grant;require(g&&id(g.grantId)&&id(g.matchId)&&num(g.startBy)&&num(g.warningAt)&&num(g.stopAt)&&g.startBy<=g.warningAt&&g.stopAt-g.warningAt===30000&&g.payment==='committed');
   grant={grantId:g.grantId,matchId:g.matchId,startBy:g.startBy,warningAt:g.warningAt,stopAt:g.stopAt,payment:g.payment};
  }
  if(a.ended!==null){
   const e=a.ended;require(e&&reasons.includes(e.reason)&&['engine','controller'].includes(e.source)&&num(e.at)&&e.at<=s.now);
   ended={reason:e.reason,source:e.source,at:e.at};
  }
  if(s.phase==='result'){require(a.receipt&&id(a.receipt.id)&&['settled','refunded','not-charged'].includes(a.receipt.status));receipt={id:a.receipt.id,status:a.receipt.status}}
  else require(a.receipt===undefined);
  require(!['starting','playing'].includes(s.phase)||grant!==null);
  require(!['preparing','authorizing'].includes(s.phase)||grant===null);
  require(['settling','result'].includes(s.phase)?ended!==null:ended===null);
  active={attemptId:a.attemptId,gameId:a.gameId,mode:'solo',offerId:null,grant,warned:a.warned,connected:a.connected,ended,...(receipt?{receipt}:{})};
 }
 // Effects are never durable executable commands. The launch-driver restart
 // transition reconstructs only a reconciliation effect; never a new mount.
 return {version:1,now:s.now,phase:s.phase,active,teacherOffer:null,seen:[...s.seen],outbox:[],serial:s.serial};
}
export async function acquireSoloJournal({scope}){
 require(globalThis.isSecureContext===true&&typeof scope==='string'&&/^[a-f0-9]{64}$/.test(scope)&&navigator.locks?.request&&globalThis.localStorage);
 let release,ready,failed;
 const acquired=new Promise((resolve,reject)=>{ready=resolve;failed=reject});
 const hold=new Promise(resolve=>release=resolve);
 const done=navigator.locks.request(lockName,{mode:'exclusive',ifAvailable:true},async lock=>{
  if(!lock){failed(Error('SOLO_JOURNAL_BUSY'));return}
  let closed=false,poisoned=false,last=null,lastSignature=null;
  const live=()=>require(!closed&&!poisoned);
  const signature=s=>JSON.stringify({...s,now:0});
  try{
   const raw=localStorage.getItem(key);
   if(raw!==null){
    require(raw.length<=256000);const v=JSON.parse(raw);require(v&&v.scope===scope);
    last=project(v.state);require(JSON.stringify(v)===JSON.stringify({scope,state:last}));lastSignature=signature(last);
   }
  }catch(e){failed(e);return}
  ready(Object.freeze({
   load(){live();return last===null?null:structuredClone(last)},
   save(s){
    live();try{
     const v=project(s);require(last===null||v.now>=last.now);
     const sig=signature(v);
     if(sig===lastSignature)return; // no synchronous storage write every game frame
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

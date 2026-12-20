import {scopedGameMap} from './scoped-game-map.mjs';
// V0.1 logical API adapter. No URL, fetch, token storage, backend implementation or admin access.
// transport(op, request) is an injected, session-scoped phone transport; wire/trust not yet approved.
const own=(o,k)=>Object.hasOwn(o,k);
const fail=code=>{throw Error(code)};
const check=(ok,code='PHONE_SCHEMA')=>{if(!ok)fail(code)};
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>=0;
const int=x=>Number.isSafeInteger(x);
const mode=x=>['solo','friends','teacher'].includes(x);
const copy=x=>JSON.parse(JSON.stringify(x));
function fields(x,required,optional=[]){check(obj(x));check(required.every(k=>own(x,k))&&Object.keys(x).every(k=>required.includes(k)||optional.includes(k)));return x}
function ids(x,keys){for(const k of keys)check(id(x[k]));return x}
function grant(x){fields(x,['grantId','matchId','attemptId','gameId','mode','startBy','warningAt','stopAt','payment']);ids(x,['grantId','matchId','attemptId','gameId']);check(mode(x.mode)&&ms(x.startBy)&&ms(x.warningAt)&&ms(x.stopAt)&&x.startBy<=x.warningAt&&x.warningAt<=x.stopAt);check(x.mode==='teacher'?x.payment==='free':x.payment==='committed'&&x.stopAt-x.warningAt===30000);return x}
function receipt(x){fields(x,['receiptId','matchId','attemptId','status']);ids(x,['receiptId','matchId','attemptId']);check(['settled','refunded','free','not-charged'].includes(x.status));return x}
function context(x){
 fields(x,['version','self','coinBalance','available','reason','policyRevision','serverNowMs','warningAt','stopAt','quotes']);check(x.version===1&&typeof x.available==='boolean'&&id(x.policyRevision)&&ms(x.serverNowMs));fields(x.self,['number','displayName']);check(int(x.self.number)&&x.self.number>=1&&x.self.number<=150&&typeof x.self.displayName==='string'&&x.self.displayName.length>0&&x.self.displayName.length<=100);
 check(Array.isArray(x.quotes)&&x.quotes.length<=100);
 if(x.available){check(int(x.coinBalance)&&x.reason===null);check(ms(x.warningAt)&&ms(x.stopAt)&&x.stopAt-x.warningAt===30000)}else{check(x.coinBalance===null&&typeof x.reason==='string'&&x.reason.length>0&&x.reason.length<=96&&x.warningAt===null&&x.stopAt===null&&x.quotes.length===0)}
 const seen=new Set();for(const q of x.quotes){fields(q,['gameId','mode','coins']);check(id(q.gameId)&&mode(q.mode)&&int(q.coins)&&q.coins>=0);const key=q.gameId+':'+q.mode;check(!seen.has(key));seen.add(key)}
 return x
}
function response(x,attemptId,allowed){
 check(obj(x)&&allowed.includes(x.state));let actual;
 switch(x.state){
 case 'pending':fields(x,['state','attemptId']);actual=x.attemptId;break;
 case 'denied':fields(x,['state','attemptId','reason']);check(typeof x.reason==='string'&&x.reason.length>0&&x.reason.length<=96);actual=x.attemptId;break;
 case 'granted':fields(x,['state','grant']);actual=grant(x.grant).attemptId;break;
 case 'terminal':fields(x,['state','receipt']);actual=receipt(x.receipt).attemptId;break;
 }check(actual===attemptId,'PHONE_ATTEMPT_MISMATCH');return x;
}
function self(x){fields(x,['number','displayName']);check(int(x.number)&&x.number>=1&&x.number<=150&&typeof x.displayName==='string'&&x.displayName.length>0&&x.displayName.length<=100);return x}
function version(x){check(x.version===1);return x}
function bootstrapResponse(x){version(fields(x,['version','registration','serverNowMs','self']));check(['unregistered','registered','unavailable'].includes(x.registration)&&ms(x.serverNowMs));if(x.registration==='registered')self(x.self);else check(x.self===null);return x}
function enrollment(x,list){check(obj(x));if(x.state==='denied'){version(fields(x,['version','state','reason']));check(['REGISTRATION_CLOSED','REGISTRATION_EXPIRED','ALREADY_REGISTERED','ROSTER_CHANGED','INVALID_SELECTION','AUTHORITY_UNAVAILABLE'].includes(x.reason));return x}
 if(list){version(fields(x,['version','state','rosterRevision','choices']));check(x.state==='ready'&&id(x.rosterRevision)&&Array.isArray(x.choices)&&x.choices.length<=150);const idsSeen=new Set(),nums=new Set();for(const c of x.choices){fields(c,['selectionId','number','displayName']);self({number:c.number,displayName:c.displayName});check(id(c.selectionId)&&!idsSeen.has(c.selectionId)&&!nums.has(c.number));idsSeen.add(c.selectionId);nums.add(c.number)}}else{version(fields(x,['version','state','self']));check(x.state==='registered');self(x.self)}return x
}
function room(x,{publicList=false}={}){
 fields(x,['roomId','gameId','capacity','memberCount','revision','state','owner','members']);ids(x,['roomId','gameId']);check(int(x.capacity)&&x.capacity>=2&&x.capacity<=22&&int(x.memberCount)&&x.memberCount>=0&&x.memberCount<=x.capacity&&int(x.revision)&&x.revision>=1&&['open','closed'].includes(x.state)&&typeof x.owner==='boolean'&&Array.isArray(x.members)&&x.members.length<=x.capacity);
 const nums=new Set();let mine=0;for(const m of x.members){fields(m,['number','displayName','ready','self']);self({number:m.number,displayName:m.displayName});check(typeof m.ready==='boolean'&&typeof m.self==='boolean'&&!nums.has(m.number));nums.add(m.number);if(m.self)mine++}
 check(mine<=1&&(!x.members.length||x.members.length===x.memberCount));if(publicList)check(x.state==='open'&&(mine===1||x.members.length===0)&&(!x.owner||mine===1));
 return x;
}
function preparationResponse(x,q){
 check(obj(x));if(x.state==='denied'){version(fields(x,['version','state','reason']));check(x.reason==='ADMISSION_UNAVAILABLE');return x}
 version(fields(x,['version','state','attemptId','admissionId','matchId','gameId','expiresAt']));check(x.state==='ready');ids(x,['attemptId','matchId','gameId']);check(typeof x.admissionId==='string'&&/^[a-f0-9]{48}$/.test(x.admissionId)&&ms(x.expiresAt)&&x.expiresAt>0);check(x.attemptId===q.attemptId,'PHONE_ATTEMPT_MISMATCH');return x
}
function admissionResponse(x,q){
 check(obj(x));if(x.state==='denied'){version(fields(x,['version','state','reason']));check(x.reason==='ADMISSION_UNAVAILABLE');return x}
 version(fields(x,['version','state','attemptId','admissionId','matchId','sessionId','playerToken']));check(x.state==='ready');ids(x,['attemptId','admissionId','matchId','sessionId']);check(x.attemptId===q.attemptId&&x.admissionId===q.admissionId,'PHONE_ADMISSION_MISMATCH');check(typeof x.playerToken==='string'&&x.playerToken.length>0&&x.playerToken.length<=2048&&!/[\s\u0000-\u001f\u007f]/.test(x.playerToken));return x
}
function roomList(x,gameId){version(fields(x,['version','rooms']));check(Array.isArray(x.rooms)&&x.rooms.length<=64);const keys=new Set();let memberships=0;for(const r of x.rooms){room(r,{publicList:true});check(r.gameId===gameId&&!keys.has(r.roomId));keys.add(r.roomId);if(r.members.some(m=>m.self))memberships++}check(memberships<=1);return x}
export function validatePhoneEvent(e){
 check(obj(e));if(e.type==='teacher-offer'){fields(e,['type','offerId','gameId']);ids(e,['offerId','gameId'])}
 else if(e.type==='teacher-clear'){fields(e,['type','offerId']);ids(e,['offerId'])}
 else fail('PHONE_EVENT_SCHEMA_UNCONFIRMED');
 return copy(e);
}
export function createPhoneClient({transport,schemas={},extraScopedGames=false}){
 const games=scopedGameMap(extraScopedGames);
 check(typeof transport==='function','PHONE_TRANSPORT_REQUIRED');
 // All known operations get a closed request shape. Unspecified response shapes
 // are deliberately blocked unless the caller supplies an agreed validator.
 async function call(op,input,validate){
  const payload=copy({version:1,...input});
  let result;try{result=await transport(op,payload)}catch{fail('PHONE_UNKNOWN')}
  return copy(validate(result));
 }
 
 const attempt=(op,x,states)=>{fields(x,['attemptId']);ids(x,['attemptId']);return call(op,x,r=>response(r,x.attemptId,states))};
 const start=x=>{fields(x,['requestId','attemptId','gameId','mode'],['roomId','offerId']);ids(x,['requestId','attemptId','gameId']);check(mode(x.mode));check(x.mode==='friends'?id(x.roomId)&&!own(x,'offerId'):x.mode==='teacher'?id(x.offerId)&&!own(x,'roomId'):!own(x,'roomId')&&!own(x,'offerId'));return call('requestStart',x,r=>response(r,x.attemptId,['pending','denied','granted']))};
 const end=x=>{fields(x,['attemptId','matchId','reason']);ids(x,['attemptId','matchId']);check(['normal','time-limit','voluntary','server-fault','start-failure','unconfirmed','teacher-priority'].includes(x.reason));return call('reportEnd',x,r=>response(r,x.attemptId,['pending','terminal']))};
 // Mutating operations with incomplete V0.1 schemas are intentionally not sent.
 const unconfirmed=op=>()=>fail('PHONE_SCHEMA_UNCONFIRMED:'+op);
 const mutateRoom=(op,x)=>{const create=op==='createRoom',keys=create?['requestId','gameId','capacity']:['requestId','roomId','expectedRevision',...(op==='ready'?['ready']:[])];fields(x,keys);ids(x,create?['requestId','gameId']:['requestId','roomId']);if(create)check(int(x.capacity)&&x.capacity>=2&&x.capacity<=22);else check(int(x.expectedRevision)&&x.expectedRevision>=1);if(op==='ready')check(typeof x.ready==='boolean');
 return call(op,x,r=>{version(fields(r,['version','room']));room(r.room);check(create?r.room.gameId===x.gameId&&r.room.capacity===x.capacity:r.room.roomId===x.roomId,'PHONE_ROOM_MISMATCH');check(create||r.room.revision>x.expectedRevision,'PHONE_ROOM_REVISION');const mine=r.room.members.some(m=>m.self);check(op==='leaveRoom'?(!mine&&r.room.members.length===0):mine,'PHONE_ROOM_MEMBERSHIP');return r})};
 return Object.freeze({
  bootstrap:()=>call('bootstrap',{},bootstrapResponse),
  // Candidate authenticated, non-bearer journal namespace. Never a launch
  // authority or request credential; only the current registered HTTPS session
  // can obtain its stable namespace.
  getRecoveryScope:()=>call('getRecoveryScope',{},r=>{version(fields(r,['version','scope']));check(typeof r.scope==='string'&&/^[a-f0-9]{64}$/.test(r.scope));return r}),
  registrationList:x=>{fields(x,['requestId','registrationCapability']);ids(x,['requestId']);check(typeof x.registrationCapability==='string'&&x.registrationCapability.length>0&&x.registrationCapability.length<=512);return call('registrationList',x,r=>enrollment(r,true))},
  registrationConfirm:x=>{fields(x,['requestId','selectionId','rosterRevision','confirmed']);ids(x,['requestId','selectionId','rosterRevision']);check(x.confirmed===true);return call('registrationConfirm',x,r=>enrollment(r,false))},
  getContext:()=>call('getContext',{},context),
  // Read-only teacher invitation, independent of leisure context and balance.
  // Never a grant; the coordinator must separately authorize host admission.
  getTeacherOffer:()=>call('getTeacherOffer',{},r=>{
   version(r);
   if(r.state==='none'){fields(r,['version','state','serverNowMs']);check(ms(r.serverNowMs));return r}
   fields(r,['version','state','serverNowMs','offerId','matchId','gameId','startBy','stopAt']);
   ids(r,['offerId','matchId','gameId']);check(r.state==='offered'&&Object.hasOwn(games,r.gameId)&&ms(r.serverNowMs)&&ms(r.startBy)&&ms(r.stopAt)&&r.serverNowMs<r.startBy&&r.startBy<r.stopAt&&r.stopAt-r.startBy<=3600000);return r
  }),
  listRooms:x=>{fields(x,['gameId','scope']);ids(x,['gameId']);check(x.scope==='class','PHONE_SCOPE_UNSUPPORTED');return call('listRooms',x,r=>roomList(r,x.gameId))},createRoom:x=>mutateRoom('createRoom',x),joinRoom:x=>mutateRoom('joinRoom',x),ready:x=>mutateRoom('ready',x),leaveRoom:x=>mutateRoom('leaveRoom',x),
  getTeacherPreparation:x=>{fields(x,['offerId']);ids(x,['offerId']);return call('getTeacherPreparation',x,r=>{
   version(r);if(r.state==='denied'){fields(r,['version','state','reason']);check(r.reason==='ADMISSION_UNAVAILABLE');return r}
   fields(r,['version','state','offerId','attemptId','admissionId','matchId','gameId','expiresAt']);
   ids(r,['offerId','matchId','gameId']);check(r.state==='ready'&&r.offerId===x.offerId&&Object.values(games).includes(r.gameId)&&/^[a-f0-9]{48}$/.test(r.attemptId)&&/^[a-f0-9]{48}$/.test(r.admissionId)&&ms(r.expiresAt)&&r.expiresAt>0,'PHONE_TEACHER_PREPARATION_MISMATCH');return r
  })},
  getAdmissionPreparation:x=>{fields(x,['attemptId']);ids(x,['attemptId']);return call('getAdmissionPreparation',x,r=>preparationResponse(r,x))},
  getRoomPreparation:x=>{fields(x,['roomId']);ids(x,['roomId']);return call('getRoomPreparation',x,r=>{const v=preparationResponse(r,{attemptId:r?.attemptId});if(v.state==='ready')check(/^[a-f0-9]{48}$/.test(v.attemptId));return v})},
  admission:x=>{fields(x,['attemptId','admissionId']);ids(x,['attemptId','admissionId']);return call('admission',x,r=>admissionResponse(r,x))},
  getHostBarrier:x=>{fields(x,['attemptId','grantId','sessionId']);ids(x,['attemptId','grantId','sessionId']);check(/^[a-f0-9]{64}$/.test(x.grantId)&&/^[a-f0-9]{48}$/.test(x.sessionId));return call('getHostBarrier',x,r=>{version(r);if(r.state==='pending'){fields(r,['version','state','attemptId']);check(r.attemptId===x.attemptId,'PHONE_ATTEMPT_MISMATCH');return r}fields(r,['version','state','attemptId','matchId','grantId','sessionId']);check(r.state==='ready'&&id(r.matchId)&&r.attemptId===x.attemptId&&r.grantId===x.grantId&&r.sessionId===x.sessionId,'PHONE_BARRIER_MISMATCH');return r})},
  getHostOutcome:x=>{fields(x,['attemptId','grantId','matchId']);ids(x,['attemptId','grantId','matchId']);check(/^[a-f0-9]{64}$/.test(x.grantId));return call('getHostOutcome',x,r=>{version(r);if(r.state==='pending'){fields(r,['version','state','attemptId']);check(r.attemptId===x.attemptId,'PHONE_ATTEMPT_MISMATCH');return r}fields(r,['version','state','attemptId','matchId','grantId','reason']);check(r.state==='confirmed'&&['normal','server-fault'].includes(r.reason)&&r.attemptId===x.attemptId&&r.matchId===x.matchId&&r.grantId===x.grantId,'PHONE_HOST_OUTCOME_MISMATCH');return r})},
  requestStart:start,getAttempt:x=>attempt('getAttempt',x,['pending','denied','granted','terminal']),
  started:x=>{fields(x,['attemptId','grantId']);ids(x,['attemptId','grantId']);return call('started',x,r=>{fields(r,['ok']);check(r.ok===true);return r})},
  reportEnd:end,getSettlement:x=>attempt('getSettlement',x,['pending','terminal']),
  events:unconfirmed('events')
 });
}
// Use the authenticated server time plus monotonic elapsed time; never roll back
// after a slower or older sample. This is an estimate, not a trusted clock.
export function createPhoneClock(monotonic){
 check(typeof monotonic==='function');let anchor=null,lastMono=-1,last=0;
 function sample(){const t=monotonic();check(Number.isFinite(t)&&t>=0&&t>=lastMono,'PHONE_CLOCK_REGRESSION');lastMono=t;return t}
 function at(t){return anchor?Math.max(last,Math.ceil(anchor.server+(t-anchor.mono))):last}
 return Object.freeze({
  now(){check(anchor!==null,'PHONE_CLOCK_UNSYNCED');last=at(sample());return last},
  sync(serverNowMs,startedAt){check(ms(serverNowMs));const t=sample();check(Number.isFinite(startedAt)&&startedAt>=0&&startedAt<=t);const estimated=serverNowMs+Math.ceil(t-startedAt);check(ms(estimated));last=Math.max(at(t),estimated);anchor={server:last,mono:t};return last}
 });
}

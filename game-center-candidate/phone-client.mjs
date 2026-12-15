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
export function validatePhoneEvent(e){
 check(obj(e));if(e.type==='teacher-offer'){fields(e,['type','offerId','gameId']);ids(e,['offerId','gameId'])}
 else if(e.type==='teacher-clear'){fields(e,['type','offerId']);ids(e,['offerId'])}
 else fail('PHONE_EVENT_SCHEMA_UNCONFIRMED');
 return copy(e);
}
export function createPhoneClient({transport,schemas={}}){
 check(typeof transport==='function','PHONE_TRANSPORT_REQUIRED');
 // All known operations get a closed request shape. Unspecified response shapes
 // are deliberately blocked unless the caller supplies an agreed validator.
 async function call(op,input,validate){
  const payload=copy({version:1,...input});
  let result;try{result=await transport(op,payload)}catch{fail('PHONE_UNKNOWN')}
  return copy(validate(result));
 }
 const unknown=op=>v=>{check(typeof schemas[op]==='function','PHONE_SCHEMA_UNCONFIRMED');return schemas[op](v)};
 const attempt=(op,x,states)=>{fields(x,['attemptId']);ids(x,['attemptId']);return call(op,x,r=>response(r,x.attemptId,states))};
 const start=x=>{fields(x,['requestId','attemptId','gameId','mode'],['roomId','offerId']);ids(x,['requestId','attemptId','gameId']);check(mode(x.mode));check(x.mode==='friends'?id(x.roomId)&&!own(x,'offerId'):x.mode==='teacher'?id(x.offerId)&&!own(x,'roomId'):!own(x,'roomId')&&!own(x,'offerId'));return call('requestStart',x,r=>response(r,x.attemptId,['pending','denied','granted']))};
 const end=x=>{fields(x,['attemptId','matchId','reason']);ids(x,['attemptId','matchId']);check(['normal','time-limit','voluntary','server-fault','start-failure','unconfirmed','teacher-priority'].includes(x.reason));return call('reportEnd',x,r=>response(r,x.attemptId,['pending','terminal']))};
 // Mutating operations with incomplete V0.1 schemas are intentionally not sent.
 const unconfirmed=op=>()=>fail('PHONE_SCHEMA_UNCONFIRMED:'+op);
 return Object.freeze({
  bootstrap:unconfirmed('bootstrap'),
  registrationList:unconfirmed('registrationList'),registrationConfirm:unconfirmed('registrationConfirm'),
  getContext:()=>call('getContext',{},context),
  listRooms:unconfirmed('listRooms'),createRoom:unconfirmed('createRoom'),joinRoom:unconfirmed('joinRoom'),ready:unconfirmed('ready'),leaveRoom:unconfirmed('leaveRoom'),
  requestStart:start,getAttempt:x=>attempt('getAttempt',x,['pending','denied','granted','terminal']),
  started:x=>{fields(x,['attemptId','grantId']);ids(x,['attemptId','grantId']);check(typeof schemas.started==='function','PHONE_SCHEMA_UNCONFIRMED');return call('started',x,unknown('started'))},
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

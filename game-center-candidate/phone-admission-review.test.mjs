import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPhoneClient,createPhoneClock} from './phone-client.mjs';
import {createPhoneLaunchBridge} from './phone-launch-bridge.mjs';
import {createLaunchDriver} from './launch-driver.mjs';
import {createAdmissionReview} from './phone-admission-review.mjs';
import {openScopedLobby} from './scoped-lobby-gate.mjs';
const F=JSON.parse(readFileSync(new URL('./phone-api-v01-fixtures.json',import.meta.url),'utf8'));
const clone=x=>JSON.parse(JSON.stringify(x));const eq=assert.deepEqual;let count=0;
const test=async(n,fn)=>{await fn();count++;console.log('ADMISSION_CASE_PASS '+n)};
function rig({game='bubble',teacher=false,admission={},grant={},pending=false,barrier=null,lose=false,lookup=false,preparation={},loseLookup=false,openLobby,recoveryScope=null,resume={}}={}){
 const g={...(teacher?F.teacherGrant:game==='hockey'?F.zeroFeeGrant:F.requestStart.granted.grant),...grant};
 const req={requestId:'review-request',attemptId:g.attemptId,gameId:game,mode:teacher?'teacher':'friends',...(teacher?{offerId:F.teacherOffer.offerId}:{roomId:'fixture-room-1'})};
 const ad={version:1,state:'ready',attemptId:req.attemptId,admissionId:lookup?'a'.repeat(48):'admission-fixture',matchId:g.matchId,sessionId:game==='hockey'?'duel-fixture':g.matchId,playerToken:'fixture-sensitive-token',...admission};
 let mono=0,saved=null,mounts=0,destroys=0,pickerDestroyed=0,choice,params=null;const calls=[];
 const phone=createPhoneClient({transport:async(op,q)=>{calls.push({op,q:clone(q)});if(op==='getContext')return clone(F.getContext.ready);if(op==='getAdmissionPreparation'||op==='getRoomPreparation'){if(loseLookup)throw Error('lost');return clone({version:1,state:'ready',attemptId:req.attemptId,admissionId:ad.admissionId,matchId:g.matchId,gameId:game==='hockey'?'air-hockey':'puzzle-bubble',expiresAt:F.getContext.ready.serverNowMs+60000,...preparation})}if(op==='admission'){if(lose)throw Error('lost');return clone(ad)}if(op==='requestStart')return pending?{state:'pending',attemptId:g.attemptId}:{state:'granted',grant:clone(g)};if(op==='getRecoveryScope')return {version:1,scope:resume.scope?.()??recoveryScope};if(op==='getHostOutcome')return resume.outcome?.(q)??{version:1,state:'pending',attemptId:g.attemptId};if(op==='getAttempt')return resume.attempt?.(q,g)??{state:'granted',grant:clone(g)};if(op==='started')return {ok:true};if(op==='reportEnd'||op==='getSettlement')return {state:'terminal',receipt:{receiptId:'fixture-receipt',attemptId:g.attemptId,matchId:g.matchId,status:teacher?'free':'refunded'}};throw Error('unexpected')}});
 const clock=createPhoneClock(()=>mono),driver=createLaunchDriver({journal:{load:()=>saved,save:x=>{saved=clone(x)}},clock:clock.now}),bridge=createPhoneLaunchBridge({phone,driver,clock,monotonic:()=>mono});
 const review=createAdmissionReview({phone,bridge,driver,now:clock.now,openLobby,recoveryScope,preparePicker:x=>{eq(Object.keys(x).sort(),['gameId','onReady']);choice=x.onReady;return {destroy(){pickerDestroyed++}}},verifyHostBarrier:barrier??(async x=>({...x,ready:true})),mountRenderer:x=>{mounts++;params=x;return {destroy(){destroys++}}}});
 return {review,driver,bridge,phone,req,ad,g,calls,advance:ms=>{mono+=ms},choose:()=>choice(true),mounts:()=>mounts,destroys:()=>destroys,pickerDestroyed:()=>pickerDestroyed,params:()=>params,saved:()=>saved,prepare:async()=>{if(teacher){await bridge.refreshContext();bridge.phoneEvent(F.teacherOffer)}return review.prepare(req,lookup?undefined:{attemptId:req.attemptId,admissionId:ad.admissionId})}}
}
const phase=r=>r.review.snapshot().phase;
const countOp=(r,op)=>r.calls.filter(x=>x.op===op).length;
const rejects=(fn,rx)=>assert.rejects(fn,rx);
await test('admission and picker do not charge or mount',async()=>{const r=rig();await r.prepare();eq(phase(r),'preparing');eq(countOp(r,'requestStart'),0);eq(r.mounts(),0);await rejects(()=>r.review.launch(),/START_NOT_AUTHORIZED/);await rejects(()=>r.review.ready(),/ADMISSION_NOT_READY/);eq(r.calls.find(x=>x.op==='admission').q,{version:1,attemptId:r.req.attemptId,admissionId:r.ad.admissionId})});
await test('paid grant plus exact host barrier mounts once',async()=>{const r=rig();await r.prepare();r.choose();await r.review.ready();eq(phase(r),'starting');eq(r.mounts(),0);await r.review.launch();eq(r.mounts(),1);eq(r.params().playerToken,r.ad.playerToken);eq(r.pickerDestroyed(),1);await rejects(()=>r.review.launch(),/START_NOT_AUTHORIZED/);await r.review.playing({attemptId:r.req.attemptId,grantId:r.g.grantId});eq(phase(r),'playing');eq(countOp(r,'started'),1);assert.ok(!JSON.stringify(r.saved()).includes(r.ad.playerToken));assert.ok(!JSON.stringify(r.review.snapshot()).includes(r.ad.playerToken))});
await test('hockey duel session not mistaken for match ID and zero fee still committed',async()=>{const r=rig({game:'hockey'});await r.prepare();r.choose();await r.review.ready();eq(r.driver.snapshot().active.grant.payment,'committed');await r.review.launch();eq(r.params().sessionId,'duel-fixture');eq(r.params().matchId,r.g.matchId);eq(countOp(r,'requestStart'),1)});
await test('teacher free grant still requires host barrier',async()=>{const r=rig({teacher:true,barrier:async()=>null});await r.prepare();r.choose();await r.review.ready();eq(r.driver.snapshot().active.grant.payment,'free');await r.review.launch();eq(r.mounts(),0)});
await test('pending grant never mounts and reconciles same attempt',async()=>{const r=rig({pending:true});await r.prepare();r.choose();await r.review.ready();eq(phase(r),'authorizing');await rejects(()=>r.review.launch(),/START_NOT_AUTHORIZED/);await r.review.reconcile();await r.review.launch();eq(r.mounts(),1);eq(countOp(r,'requestStart'),1)});
await test('denied admission closes without start',async()=>{const r=rig({admission:{state:'denied'}});await rejects(()=>r.prepare(),/ADMISSION_PREPARE_FAILED/);eq(phase(r),'center');eq(countOp(r,'requestStart'),0)});
await test('exact denial response accepted without mount',async()=>{const r=rig();const p=createPhoneClient({transport:async()=>({version:1,state:'denied',reason:'ADMISSION_UNAVAILABLE'})});eq((await p.admission({attemptId:'a',admissionId:'b'})).state,'denied');eq(r.mounts(),0)});
await test('unknown admission does not automatically retry',async()=>{const r=rig({lose:true});await rejects(()=>r.prepare(),/ADMISSION_UNKNOWN/);eq(phase(r),'center');eq(countOp(r,'admission'),1);eq(countOp(r,'requestStart'),0)});
await test('wrong attempt in admission rejected',async()=>{const r=rig({admission:{attemptId:'other'}});await rejects(()=>r.prepare(),/ADMISSION_PREPARE_FAILED/);eq(phase(r),'center')});
await test('different admitted match and grant fails closed into settlement',async()=>{const r=rig({admission:{matchId:'other-match'}});await r.prepare();r.choose();await rejects(()=>r.review.ready(),/ADMISSION_GRANT_MISMATCH/);eq(phase(r),'settling');eq(r.mounts(),0);assert.ok(!r.driver.effects().some(e=>e.kind==='mount-engine'));await r.review.reconcile();eq(phase(r),'result')});
await test('wrong duel barrier rejected',async()=>{const r=rig({game:'hockey',barrier:async x=>({...x,ready:true,sessionId:'other-duel'})});await r.prepare();r.choose();await r.review.ready();await rejects(()=>r.review.launch(),/HOST_BARRIER_MISMATCH/);eq(phase(r),'settling');eq(r.mounts(),0)});
await test('deadline while awaiting host barrier wins',async()=>{let r;r=rig({barrier:async x=>{r.advance(10001);return {...x,ready:true}}});await r.prepare();r.choose();await r.review.ready();await rejects(()=>r.review.launch(),/START_NOT_AUTHORIZED/);eq(phase(r),'settling');eq(r.mounts(),0)});
await test('cancel before approval clears picker and credential',async()=>{const r=rig();await r.prepare();r.review.cancel();eq(phase(r),'center');eq(r.pickerDestroyed(),1);eq(r.review.snapshot().admitted,false);eq(countOp(r,'requestStart'),0)});
await test('no client roster address or bearer in request',async()=>{const r=rig();assert.throws(()=>r.phone.admission({attemptId:'a',admissionId:'b',number:7}),/PHONE_SCHEMA/);assert.throws(()=>r.phone.admission({attemptId:'a',admissionId:'b',host:'localhost'}),/PHONE_SCHEMA/);eq(r.calls.length,0)});
await test('no authorization no admission request',async()=>{const r=rig();await rejects(()=>r.review.prepare(r.req,{attemptId:'other',admissionId:'x'}),/ADMISSION_AUTH_REQUIRED/);eq(r.calls.length,0)});

await test('V0.1e server preparation read precedes admission for both games',async()=>{for(const game of ['bubble','hockey']){const r=rig({game,lookup:true});await r.prepare();eq(phase(r),'preparing');eq(r.calls.map(x=>x.op),['getContext','getAdmissionPreparation','admission']);eq(r.calls[1].q,{version:1,attemptId:r.req.attemptId});eq(r.calls[2].q.admissionId,r.ad.admissionId);r.choose();await r.review.ready();await r.review.launch();eq(r.mounts(),1)}});
await test('V0.1e lookup unknown retry same attempt without start',async()=>{const r=rig({lookup:true,loseLookup:true});await rejects(()=>r.prepare(),/ADMISSION_UNKNOWN/);eq(phase(r),'preparing');await rejects(()=>r.review.retryPreparation(),/ADMISSION_UNKNOWN/);eq(r.calls.filter(x=>x.op==='getAdmissionPreparation').map(x=>x.q.attemptId),[r.req.attemptId,r.req.attemptId]);eq(countOp(r,'admission'),0);eq(countOp(r,'requestStart'),0)});
await test('V0.1e wrong game, expiry, attempt, secret or extra fields rejected',async()=>{for(const preparation of [{gameId:'air-hockey'},{expiresAt:F.getContext.ready.serverNowMs},{attemptId:'other'},{admissionId:'not-hex'},{playerToken:'forbidden'}]){const r=rig({lookup:true,preparation});await rejects(()=>r.prepare(),/ADMISSION_PREPARE_FAILED/);eq(phase(r),'center');eq(countOp(r,'admission'),0);eq(r.mounts(),0)}});
await test('V0.1e mismatch between preparation and admission fails before picker',async()=>{const r=rig({lookup:true,admission:{matchId:'other-match'}});await rejects(()=>r.prepare(),/ADMISSION_PREPARE_FAILED/);eq(phase(r),'center');eq(countOp(r,'requestStart'),0)});
await test('V0.1e expiry while picker open blocks consent',async()=>{const r=rig({lookup:true});await r.prepare();r.choose();r.advance(60000);await rejects(()=>r.review.ready(),/ADMISSION_PREPARATION_EXPIRED/);eq(phase(r),'center');eq(r.pickerDestroyed(),1);eq(countOp(r,'requestStart'),0)});
await test('V0.1e denied response cannot open picker',async()=>{const p=createPhoneClient({transport:async()=>({version:1,state:'denied',reason:'ADMISSION_UNAVAILABLE'})});eq((await p.getAdmissionPreparation({attemptId:'a'})).state,'denied');assert.throws(()=>p.getAdmissionPreparation({attemptId:'a',roomId:'r'}),/PHONE_SCHEMA/)});

await test('prestart lobby receives attempt binding restored from active driver state',async()=>{let activations=0,inputs=0,closes=0;const r=rig({lookup:true,openLobby:({admission})=>({snapshot:()=>({connected:true,choiceReady:true,playing:true}),activate(g,p){eq(g.attemptId,admission.attemptId);eq(g.matchId,admission.matchId);eq(g.grantId,p.grantId);activations++},enableInput(id){eq(id,r.g.grantId);inputs++},destroy(){closes++}})});await r.prepare();await r.review.ready();eq(phase(r),'starting');assert.equal(r.driver.snapshot().active.grant.attemptId,undefined);await r.review.launch();eq(activations,1);await r.review.playing({attemptId:r.req.attemptId,grantId:r.g.grantId});eq(inputs,1);r.review.dispose();eq(closes,1)});
await test('server assigns room attempt without client attempt ID',async()=>{
 const r=rig({lookup:true,grant:{attemptId:'c'.repeat(48)}});const {attemptId,...selection}=r.req;
 await r.review.prepareRoom(selection);eq(phase(r),'preparing');eq(r.review.snapshot().attemptId,attemptId);
 eq(r.calls.find(x=>x.op==='getRoomPreparation').q,{version:1,roomId:selection.roomId});
 eq(r.calls.find(x=>x.op==='admission').q.attemptId,attemptId);r.choose();await r.review.ready();eq(phase(r),'starting');
 eq(r.calls.find(x=>x.op==='requestStart').q.attemptId,attemptId)
});
await test('room preparation rejects injected attempt and malformed server assignment',async()=>{
 const r=rig({lookup:true});await rejects(()=>r.review.prepareRoom(r.req),/ROOM_PREPARATION_REQUIRED/);eq(r.calls.length,0);
 const {attemptId,...selection}=r.req;await rejects(()=>r.review.prepareRoom(selection),/PHONE_SCHEMA/);eq(phase(r),'center');eq(countOp(r,'admission'),0);
});

const namespace='b'.repeat(64);
async function reconnectRig({resume={},recoveryScope=namespace,game='hockey'}={}){
 let t,s,l,inputs=0,closes=0,ad;
 const v=(phase,revision,extra={})=>({phase,round:1,revision,sessionId:ad.sessionId,selection:{waiting:phase==='waiting',choice:null},...extra});
 const r=rig({game,lookup:true,grant:{grantId:'a'.repeat(64)},resume,recoveryScope,openLobby:({admission})=>{
  ad=admission;l=openScopedLobby({host:{},adapter:{},connect:'wss://fixture.invalid',admission,makeScene:(_,args)=>{s=args;return {setConnection(){},update(){},destroy(){}}},makeTransport:args=>{t=args;return {start(){},close(){closes++},choose:async()=>v('waiting',2),input:async()=>{inputs++;return {accepted:true}}}}});
  t.onStatus('connected');t.onView(v('waiting',1));return l
 }});
 await r.prepare();await r.review.ready();t.onView(v('playing',3));await r.review.launch();await r.review.playing({attemptId:r.req.attemptId,grantId:r.g.grantId});assert.equal((await s.sendInput({round:1})).accepted,true);
 t.onStatus('reconnecting');assert.equal(await s.sendInput({round:1}),false);t.onStatus('connected');assert.equal(l.snapshot().connected,false);
 t.onView(v('playing',4,{sessionId:'foreign'}));assert.equal(l.snapshot().connected,false);
 t.onView(v('playing',4));assert.equal(l.snapshot().playing,true);assert.equal(l.snapshot().inputEnabled,false);assert.equal(await s.sendInput({round:1}),false);
 return {...r,l,t,s,v,inputs:()=>inputs,closes:()=>closes}
}
await test('same-document reconnect only fresh playing + exact active grant and unchanged scope; no second start/started',async()=>{
 for(const game of ['hockey','bubble']){
  const r=await reconnectRig({game});r.advance(20000); // past original StartBy, before StopAt
  await r.review.pollHostEnd();eq(r.l.snapshot().inputEnabled,true);eq((await r.s.sendInput({round:1})).accepted,true);eq(r.inputs(),2);eq(countOp(r,'requestStart'),1);eq(countOp(r,'started'),1);eq(countOp(r,'admission'),1);eq(countOp(r,'getRecoveryScope'),2);eq(countOp(r,'getAttempt'),1);eq(countOp(r,'reportEnd'),0);
 }
});
await test('same-document reconnect wrong scope / wrong grant / missing scope / terminal deny',async()=>{
 for(const opts of [{resume:{scope:()=> 'c'.repeat(64)}},{resume:{attempt:(_,g)=>({state:'granted',grant:{...g,matchId:'other'}})}},{recoveryScope:null},{resume:{attempt:()=>({state:'pending',attemptId:F.zeroFeeGrant.attemptId})}}]){
  const r=await reconnectRig(opts);await r.review.pollHostEnd();eq(r.l.snapshot().inputEnabled,false);eq(await r.s.sendInput({round:1}),false);eq(countOp(r,'started'),1)
 }
 const r=await reconnectRig({resume:{outcome:q=>({version:1,state:'confirmed',...q,reason:'normal'})}}); // versioned exact outcome
 await r.review.pollHostEnd();eq(phase(r),'settling');eq(r.closes(),1);eq(await r.s.sendInput({round:1}),false)
});
await test('same-document reconnect scope changes, second disconnect and deadline during reads deny',async()=>{
 let n=0;const r=await reconnectRig({resume:{scope:()=>++n===1?namespace:'c'.repeat(64)}});await r.review.pollHostEnd();eq(r.l.snapshot().inputEnabled,false);
 let v;const next=await reconnectRig({resume:{attempt:(_,g)=>{v.t.onStatus('reconnecting');v.t.onStatus('connected');v.t.onView(v.v('playing',5));return {state:'granted',grant:clone(g)}}}});v=next;await next.review.pollHostEnd();eq(next.l.snapshot().inputEnabled,false);
 let d;const due=await reconnectRig({resume:{attempt:(_,g)=>{d.advance(200000);return {state:'granted',grant:clone(g)}}}});d=due;await due.review.pollHostEnd();eq(phase(due),'settling');eq(due.closes(),1);
});

console.log('PHONE_ADMISSION_REVIEW_PASS '+count+' cases');

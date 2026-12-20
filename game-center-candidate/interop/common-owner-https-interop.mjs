import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const [phoneBase,base,game,n1,n2,feeArg,faultArg,teacherArg]=process.argv.slice(2);const fault=faultArg==='true',teacher=teacherArg==='true';const fee=Number(feeArg);assert.ok(fee===0||fee===3);const hockey=game==='hockey';
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--no-proxy-server']});
async function poll(fn,label,ms=20000,interval=50){const end=Date.now()+ms;while(Date.now()<end){const x=await fn();if(x)return x;await new Promise(r=>setTimeout(r,interval))}throw Error('timeout '+label)}
const names=['phone-client.mjs','phone-launch-bridge.mjs','phone-admission-review.mjs','launch-driver.mjs','launch-contract.mjs','scoped-lobby-gate.mjs','teacher-offer-monitor.mjs','teacher-foreground.mjs','center-teacher-runtime.mjs','phone-lobby.mjs','scoped-game-map.mjs','center-owner.mjs','phone-https-transport.mjs','center-browser-journal.mjs'];
const files=Object.fromEntries(await Promise.all(names.map(async n=>[n,await readFile(new URL('../'+n,import.meta.url),'utf8')])));
const html='<meta charset="utf-8"><link rel="stylesheet" href="/multiplayer/platform/character-picker.css"><link rel="stylesheet" href="/multiplayer/platform/hud.css"><link rel="stylesheet" href="/multiplayer/advanced/bubble-match.css"><link rel="stylesheet" href="/multiplayer/realtime-probe/match.css"><main id="scene"></main><script type="module" src="/__gc/page.mjs"></script>';
const pageSource=`
import {createPhoneClient,createPhoneClock} from './phone-client.mjs';
import {createPhoneLaunchBridge} from './phone-launch-bridge.mjs';
import {createLaunchDriver} from './launch-driver.mjs';
import {createAdmissionReview} from './phone-admission-review.mjs';
import {openScopedLobby} from './scoped-lobby-gate.mjs';
import {createTeacherOfferMonitor} from './teacher-offer-monitor.mjs';
import {createTeacherForeground,createTeacherForegroundScheduler} from './teacher-foreground.mjs';
import {createCenterOwner} from './center-owner.mjs';
import {createGenerationFencedPhoneTransport} from './phone-https-transport.mjs';
import {acquireRegisteredCenterJournal} from './center-browser-journal.mjs';
import {createPhoneLobby} from './phone-lobby.mjs';
async function boot(){
const c=await fetch('/__gc/config').then(r=>r.json());
const adapter=c.game==='bubble'?(await import('/multiplayer/advanced/bubble-adapter.mjs')).bubbleAdapter:(await import('/multiplayer/hockey-student/hockey-adapter.mjs')).hockeyAdapter;
const clock=createPhoneClock(()=>performance.now());let lobby;
// Test-only in-memory observer of the exact real HTTPS response delivered to
// PhoneClient. No network interception/retry or persistent credential storage.
const wire=createGenerationFencedPhoneTransport();let admissionEvidence=null;
const phone=createPhoneClient({transport:async(op,q)=>{
 const v=await wire(op,q);
 if((op==='getRoomPreparation'||op==='getTeacherPreparation')&&v.state==='ready')admissionEvidence={attemptId:v.attemptId,admissionId:v.admissionId,token:null};
 if(op==='admission'&&v.state==='ready'){
  if(!admissionEvidence||admissionEvidence.attemptId!==q.attemptId)throw Error('FIXTURE_ADMISSION_CORRELATION');
  admissionEvidence={attemptId:q.attemptId,admissionId:q.admissionId,token:v.playerToken};
 }
 return v;
}});
const {scope:boundScope}=await phone.getRecoveryScope();
const authenticated=await phone.bootstrap();if(authenticated.registration!=='registered'||authenticated.self.number!==c.number)throw Error('FIXTURE_REGISTRATION_MISMATCH');
// The candidate registered phone endpoint, not a fixture-only HMAC route,
// issues the stable non-bearer journal namespace for the current cookie.
const {scope,journal}=await acquireRegisteredCenterJournal({phone});if(scope!==boundScope)throw Error('FIXTURE_SCOPE_MISMATCH');
const driver=createLaunchDriver({journal,clock:clock.now});
const bridge=createPhoneLaunchBridge({phone,driver,clock,monotonic:()=>performance.now()});
const review=createAdmissionReview({phone,bridge,driver,now:clock.now,recoveryScope:scope,openLobby:({admission})=>lobby=openScopedLobby({host:document.querySelector('#scene'),adapter,connect:'wss://'+location.host+'/match',admission,identity:()=>({number:c.number,name:c.name})})});
const monitor=createTeacherOfferMonitor({phone,bridge,clock,monotonic:()=>performance.now(),readPreparation:true});
let serial=0,ownerError=null;
const requestId=()=>c.selection.requestId+'_'+(++serial);
const studentCenter=createPhoneLobby({phone,requestId});
const teacher=createTeacherForeground({monitor,review,driver,visible:()=>document.visibilityState==='visible'&&studentCenter.snapshot().registration==='registered',onError:e=>{ownerError=e}});
const owner=createCenterOwner({lobby:studentCenter,review,driver,teacher,doc:document,requestId,onError:e=>{ownerError=e}});
async function invoke(fn){ownerError=null;const value=await fn();if(ownerError)throw ownerError;return value}
const pulse=()=>invoke(owner.pulse);
const scheduler=createTeacherForegroundScheduler({controller:{pulse,dispose:()=>owner.dispose()},doc:document,intervalMs:200,onError:e=>{throw e}});
// Test-only probe: read the exact old preparation and retry the original seat request.
// Do not expose a new endpoint or mint a new token; no secrets are persisted or printed.
async function activeAdmissionBoundary(q){
 const preparation=await phone.getAdmissionPreparation({attemptId:q.attemptId});
 const init={method:'POST',credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({version:1,attemptId:q.attemptId,admissionId:q.admissionId})};
  const unbound=await fetch('/candidate/v1/admission',init);const denied=await unbound.json();
  const r=await fetch('/candidate/v1/admission',{...init,headers:{...init.headers,'X-Hoja-Recovery-Scope':scope}});
 const body=await r.json();
 return {preparation:preparation.state,status:r.status,state:body.state,unboundStatus:unbound.status,credential:Object.hasOwn(body,'playerToken')||Object.hasOwn(body,'sessionId')||Object.hasOwn(denied,'playerToken')||Object.hasOwn(denied,'sessionId')};
}
const restored=driver.snapshot();if(restored.active){await bridge.restoreMultiplayer();await studentCenter.bootstrap();if(studentCenter.snapshot().registration!=='registered')throw Error('RESTORE_REGISTRATION_REQUIRED')}
window.test={prepare:async()=>{await invoke(owner.bootstrap);if(studentCenter.snapshot().registration!=='registered')throw Error('registration expected');if(c.teacher){if(studentCenter.snapshot().stage!=='closed')throw Error('teacher locked registration expected');scheduler.start()}else{await invoke(()=>owner.list(c.game));if(studentCenter.snapshot().room?.roomId!==c.selection.roomId)throw Error('exact room required');await pulse()}},prepareSuccessor:async roomId=>{if(driver.snapshot().phase!=='center')throw Error('SUCCESSOR_CENTER_REQUIRED');if(!c.teacher){await invoke(()=>owner.list(c.game));if(studentCenter.snapshot().room?.roomId!==roomId)throw Error('exact successor room required')}await pulse()},stopSchedule:()=>scheduler.stop(),pulse,snapshot:()=>({...review.snapshot(),lobby:lobby?.snapshot()}),ready:()=>invoke(owner.consent),reconcile:pulse,launch:pulse,playing:pulse,pollHostEnd:pulse,returnCenter:()=>invoke(owner.returnCenter),dispose:async()=>{scheduler.dispose();await journal.close()},teacherMonitor:()=>monitor.poll(),journal:()=>JSON.stringify(journal.load()),evidence:()=>admissionEvidence,scope:()=>scope,activeAdmissionBoundary};
}
await boot().catch(()=>{const panel=document.createElement('section');panel.id='recoveryHold';panel.textContent='경기 결과를 확인하고 있어요. 잠시 후 다시 확인해 주세요.';document.body.replaceChildren(panel)});

`;

const {createPhoneClient}=await import('../phone-client.mjs');
const driverScopes=[null,null];
const headers=i=>({'Content-Type':'application/json','X-Fixture-Browser':i?'b':'a',...(driverScopes[i]?{'X-Hoja-Recovery-Scope':driverScopes[i]}:{})});
const clients=[0,1].map(i=>createPhoneClient({transport:async(op,q)=>{const r=await fetch(phoneBase+'/candidate/v1/'+op,{method:'POST',headers:headers(i),body:JSON.stringify(q)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}}));
async function stage(op,id=''){const r=await fetch(phoneBase+'/__fixture/stage',{method:'POST',headers:{'Content-Type':'application/json','X-Fixture-Driver':'test-only'},body:JSON.stringify({op,id})});assert.ok(r.ok);return (await r.json()).state}
const contexts=[],pages=[],errors=[],requests=[0,0],started=[0,0],endHints=[0,0],admissions=[0,0],tokens=[],attempts=[];
// A successor stays in the original document, owner and locked recovery journal.
async function captureAdmission(p,i,oldAttempt=null,oldToken=null){
 const v=await p.evaluate(()=>test.evidence());
 if(!v?.token||v.attemptId===oldAttempt||v.token===oldToken)return false;
 assert.ok(/^[a-f0-9]{48}$/.test(v.attemptId));assert.equal(typeof v.token,'string');attempts[i]=v.attemptId;tokens[i]=v.token;return true;
}
async function openSuccessor(roomId,oldAttempts,oldTokens){
 for(let i=0;i<pages.length;i++){
  const p=pages[i];assert.equal(await p.evaluate(()=>test.snapshot().phase),'center');
  const previous=JSON.parse(await p.evaluate(()=>test.journal()));assert.ok(previous.seen.includes(oldAttempts[i]));
  await p.evaluate(id=>test.prepareSuccessor(id),roomId);
  if(teacher)await poll(async()=>{await p.evaluate(()=>test.pulse());return p.evaluate(()=>test.snapshot().admitted)},'successor teacher admission');
  await poll(()=>captureAdmission(p,i,oldAttempts[i],oldTokens[i]),'successor HTTPS admission');
  const current=JSON.parse(await p.evaluate(()=>test.journal()));assert.ok(current.seen.includes(oldAttempts[i])&&current.seen.includes(attempts[i]));assert.ok(!JSON.stringify(current).includes(oldTokens[i])&&!JSON.stringify(current).includes(tokens[i]));
  await p.locator('[data-character=HOJA]').click();
  await poll(()=>p.locator('.picker-status').textContent().then(s=>s.includes('현재 선택:')&&!s.includes('랜덤')),'successor choice ack');
  assert.equal(await p.locator('.hoja-game-viewport').count(),0);
 }
 console.log('SAME_DOCUMENT_SUCCESSOR_PASS '+game+' old and new attempt journal, original registration and owner retained');
}
async function verifySameDocumentReconnect(){
 // Work in one original document. Close one actual native seat socket.
 const p=pages[0],before=JSON.parse(await p.evaluate(()=>test.journal())),scope=await p.evaluate(()=>test.scope()),oldEvidence=await p.evaluate(()=>test.evidence());
 const counters=JSON.stringify({requests,started,endHints,admissions});
 assert.equal(before.phase,'playing');assert.equal((await p.evaluate(()=>test.snapshot())).lobby.inputEnabled,true);
 await p.evaluate(()=>{window.__fixtureCanvas=document.querySelector('.hoja-game-viewport');if(!window.__fixtureCanvas)throw Error('MISSING_MOUNT');window.__fixtureReconnect.close()});
 await poll(async()=>{const x=await p.evaluate(()=>({w:window.__fixtureReconnect.state(),s:test.snapshot()}));return x.w.count===2&&x.w.active===1&&x.w.lastPhase==='playing'&&x.w.sameSeat&&x.w.lastRevision>x.w.initialRevision&&x.s.lobby.playing===true&&x.s.lobby.inputEnabled===false},'fresh same-seat playing view with input still fenced');
 const fence=await p.evaluate(()=>window.__fixtureReconnect.state());assert.equal(fence.inputs,0,'no replay after reconnect');
 assert.equal(await p.evaluate(()=>window.__fixtureCanvas===document.querySelector('.hoja-game-viewport')),true,'renderer must not remount');
 assert.equal(await p.evaluate(()=>test.scope()),scope);
 assert.deepEqual(JSON.parse(await p.evaluate(()=>test.journal())).active,before.active);
 assert.deepEqual(await p.evaluate(()=>test.evidence()),oldEvidence);
 await poll(async()=>{await p.evaluate(()=>test.pulse());return (await p.evaluate(()=>test.snapshot())).lobby.inputEnabled===true},'verified current grant and scope unlock input');
 const canvas=p.locator(hockey?'canvas[aria-label="에어하키 경기장"]':'.bubble-match-canvas');
 if(hockey)await poll(()=>canvas.getAttribute('data-state').then(x=>x==='live'),'hockey host resumes real live state');
 const box=await canvas.boundingBox();assert.ok(box&&box.width>0&&box.height>0);
 await p.mouse.move(box.x+box.width*.3,box.y+box.height*.4);await p.mouse.down();
 if(hockey){await p.mouse.move(box.x+box.width*.3,box.y+box.height*.6,{steps:4});await p.waitForTimeout(150)}
 await p.mouse.up();
 await poll(()=>p.evaluate(()=>window.__fixtureReconnect.state().acks>0),'real post-reconnect accepted input');
 const after=await p.evaluate(()=>window.__fixtureReconnect.state());
 assert.equal(after.count,2);assert.equal(after.active,1);assert.equal(after.sameSeat,true);assert.ok(after.inputs>0);
 assert.equal(JSON.stringify({requests,started,endHints,admissions}),counters,'no new start/started/terminal/admission request');
 assert.deepEqual(JSON.parse(await p.evaluate(()=>test.journal())).active,before.active);
 assert.equal(await p.evaluate(()=>window.__fixtureCanvas===document.querySelector('.hoja-game-viewport')),true);
 console.log('SAME_DOCUMENT_REAL_RECONNECT_PASS '+game+' same authenticated seat and active grant, new server playing view, input ACK, single socket, original renderer, no re-admission or start');
}
async function reloadActive(){
 const scopes=await Promise.all(pages.map(p=>p.evaluate(()=>test.scope())));assert.notEqual(scopes[0],scopes[1]);
 const bindings=await Promise.all(pages.map(p=>p.evaluate(()=>{const {attemptId,admissionId}=test.evidence();return {attemptId,admissionId}})));
 assert.ok(bindings.every(x=>/^[a-f0-9]{48}$/.test(x.admissionId)));
 // Old preparation cannot be used as a reconnect endpoint during an active match.
 // Exact own and foreign attempts both denied. Same live journal and renderer unchanged.
 for(let i=0;i<2;i++){
  const p=pages[i],before=JSON.parse(await p.evaluate(()=>test.journal()));assert.equal(before.phase,'playing');
  for(const binding of [bindings[i],bindings[1-i]]){
   const r=await p.evaluate(q=>test.activeAdmissionBoundary(q),binding);
   assert.equal(r.preparation,'denied');assert.equal(r.credential,false);assert.equal(r.unboundStatus,401);
   assert.ok(r.status===403||r.status===200&&r.state==='denied','active admission must be denied');
  }
  const after=JSON.parse(await p.evaluate(()=>test.journal()));assert.equal(after.phase,'playing');assert.deepEqual(after.active,before.active);
  assert.equal(await p.locator('.hoja-game-viewport').count(),1);
 }
 console.log('ACTIVE_READMISSION_DENIED_PASS '+game+' own and foreign original IDs, missing generation header denied, no credential, existing renderer unchanged');
 for(let i=0;i<2;i++){
  const p=pages[i],before=JSON.parse(await p.evaluate(()=>test.journal()));assert.equal(before.phase,'playing');
  await p.reload();await p.waitForFunction(()=>!!window.test||!!document.querySelector('#recoveryHold'));assert.ok(await p.evaluate(()=>!!window.test),'active reload blocked unexpectedly');
  const after=JSON.parse(await p.evaluate(()=>test.journal()));
  assert.equal(after.phase,'settling');assert.equal(after.active.attemptId,before.active.attemptId);assert.deepEqual(after.active.grant,before.active.grant);assert.equal(after.active.ended.reason,'unconfirmed');
  assert.equal(await p.evaluate(()=>test.scope()),scopes[i]);assert.equal(await p.locator('.hoja-game-viewport').count(),0);
  await p.evaluate(()=>test.pulse());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'settling');
  assert.equal(await p.locator('.hoja-game-viewport').count(),0);
  await assert.rejects(()=>p.evaluate(()=>test.ready()),/CENTER_CONSENT_LOCKED/);
 }
 assert.deepEqual(requests,teacher?[0,0]:[1,1]);assert.deepEqual(started,[1,1]);assert.deepEqual(endHints,[0,0]);
 console.log('ACTIVE_RELOAD_READ_ONLY_PASS '+game+' original cookie scope, same attempt/grant, no remount/start/end hint');
}
async function verifyTerminalReload(){
 const key='hoja.gc.center.recovery.v1';
 const raws=await Promise.all(pages.map(p=>p.evaluate(k=>localStorage.getItem(k),key)));
 for(let i=0;i<2;i++){
  const p=pages[i],original=JSON.parse(raws[i]);assert.equal(original.state.phase,'result');
  // Cross-student journal and forged receipt are both rejected before any action.
  await p.evaluate(([k,v])=>localStorage.setItem(k,v),[key,raws[1-i]]);
  await p.reload();await p.locator('#recoveryHold').waitFor();assert.equal(await p.evaluate(()=>!!window.test),false);
  const bad=structuredClone(original);bad.state.active.receipt.id='tampered-receipt';
  await p.evaluate(([k,v])=>localStorage.setItem(k,v),[key,JSON.stringify(bad)]);
  await p.reload();await p.locator('#recoveryHold').waitFor();assert.equal(await p.evaluate(()=>!!window.test),false);
  await p.evaluate(([k,v])=>localStorage.setItem(k,v),[key,raws[i]]);
  await p.reload();await p.waitForFunction(()=>!!window.test||!!document.querySelector('#recoveryHold'));assert.ok(await p.evaluate(()=>!!window.test),'exact terminal reload blocked');
  assert.deepEqual(JSON.parse(await p.evaluate(()=>test.journal())).active.receipt,original.state.active.receipt);assert.equal(await p.locator('.hoja-game-viewport').count(),0);
  await p.evaluate(()=>test.returnCenter());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'center');
 }
 assert.deepEqual(requests,teacher?[0,0]:[1,1]);assert.deepEqual(started,[1,1]);assert.deepEqual(endHints,[0,0]);
 console.log('TERMINAL_RELOAD_SCOPE_RECEIPT_PASS '+game+' cross scope and tampered receipt denied, exact server receipt restored, no new start/end');
}
async function openPages(roomId,suffix){
 for(let i=0;i<2;i++){
  const selection={requestId:'consent'+suffix+i,gameId:game,mode:'friends',roomId};
  const c={game,number:Number(i?n2:n1),name:'가상',selection,teacher};
  const ctx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1024,height:768}});contexts.push(ctx);
  // Test-only observer. It sends no forged views, inputs, or hello messages.
  // An explicit close exercises the real native socket and existing reconnect path.
  await ctx.addInitScript(()=>{
   const Native=window.WebSocket,records=[];
   window.WebSocket=class extends Native{
    constructor(...args){
     super(...args);
     if(new URL(args[0],location.href).pathname!=='/match')return;
     const row={socket:this,hello:null,self:null,session:null,round:null,revision:-1,phase:null,inputs:0,acks:0,inputIds:new Set()};
     records.push(row);this.__fixtureRow=row;
     this.addEventListener('message',e=>{
      let m;try{m=JSON.parse(String(e.data))}catch{return}
      if(m.type==='ack'&&row.inputIds.has(m.requestId)&&m.accepted===true)row.acks++;
      if(m.view&&Number.isSafeInteger(m.view.revision)&&m.view.revision>row.revision){
       row.self=m.view.selfId??row.self;row.session=m.view.sessionId;row.round=m.view.round;row.revision=m.view.revision;row.phase=m.view.phase;
      }
     });
    }
    send(raw){
     const row=this.__fixtureRow;
     if(row&&typeof raw==='string')try{const m=JSON.parse(raw);if(m.type==='hello')row.hello={sessionId:m.sessionId,playerToken:m.playerToken};if(m.type==='input'){row.inputs++;row.inputIds.add(m.requestId)}}catch{}
     return super.send(raw);
    }
   };
   window.__fixtureReconnect={
    close:()=>{if(records.length!==1||records[0].socket.readyState!==Native.OPEN)throw Error('EXPECTED_ONE_LIVE_SOCKET');records[0].socket.close()},
    state:()=>{const a=records[0],b=records.at(-1);return {count:records.length,active:records.filter(r=>r.socket.readyState===Native.OPEN).length,lastPhase:b?.phase,lastRevision:b?.revision,initialRevision:a?.revision,inputs:b?.inputs,acks:b?.acks,sameSeat:!!(a&&b&&a.hello&&b.hello&&a.hello.sessionId===b.hello.sessionId&&a.hello.playerToken===b.hello.playerToken&&a.self&&a.self===b.self&&a.session===b.session&&a.round===b.round)}}
   };
  });
  const p=await ctx.newPage();pages.push(p);
  p.on('pageerror',e=>{errors.push(e.message);console.error('browser page error',e.message)});p.on('response',r=>{if(r.status()>=400)console.error('browser HTTP',r.status(),new URL(r.url()).pathname)});
  await p.route(base+'/__gc/**',async route=>{
   const k=new URL(route.request().url()).pathname.split('/').at(-1);
   if(k==='index.html')return route.fulfill({contentType:'text/html',body:html});
   if(k==='page.mjs'||Object.hasOwn(files,k))return route.fulfill({contentType:'text/javascript',body:k==='page.mjs'?pageSource:files[k]});
   if(k==='config')return route.fulfill({json:c});
   throw Error('unexpected fixture static route '+k);
  });
  // Observe, never intercept or forge, real same-origin candidate HTTP requests.
  p.on('request',r=>{const k=new URL(r.url()).pathname;if(k==='/candidate/v1/requestStart')requests[i]++;if(k==='/candidate/v1/started')started[i]++;if(k==='/candidate/v1/reportEnd')endHints[i]++;if(k==='/candidate/v1/admission')admissions[i]++});
  await p.goto(base+'/__fixture/seat/'+(i?'b':'a'));

  await p.goto(base+'/__gc/index.html');await p.waitForFunction(()=>!!window.test);assert.equal(await p.evaluate(()=>test.scope()),driverScopes[i]);await p.evaluate(()=>test.prepare());
  if(teacher){await poll(()=>p.evaluate(()=>test.snapshot().admitted),'scheduled teacher admission');await p.evaluate(()=>test.stopSchedule())}
  await poll(()=>captureAdmission(p,i),'observed real HTTPS admission');
  assert.equal(await p.evaluate(()=>document.cookie.includes('__Host-hoja-student')),false);
  assert.ok((await ctx.cookies(base)).some(c=>c.name==='__Host-hoja-student'&&c.secure&&c.httpOnly));
  await p.locator('[data-character=HOJA]').click();
  await poll(()=>p.locator('.picker-status').textContent().then(s=>s.includes('현재 선택:')&&!s.includes('랜덤')),'choice ack');
  assert.equal(await p.locator('.hoja-game-viewport').count(),0);
 }
}

try{
 for(let i=0;i<clients.length;i++){driverScopes[i]=(await clients[i].getRecoveryScope()).scope;assert.match(driverScopes[i],/^[a-f0-9]{64}$/)}
 assert.notEqual(driverScopes[0],driverScopes[1]);
 if(teacher){
  for(const c of clients){assert.equal((await c.getContext()).available,false);assert.equal((await c.getTeacherOffer()).state,'offered')}
  await openPages('unused','teacher');
  assert.equal(attempts.length,2);assert.notEqual(attempts[0],attempts[1]);assert.notEqual(tokens[0],tokens[1]);
  for(let i=0;i<2;i++){
   const p=pages[i],s=await p.evaluate(()=>test.snapshot());assert.equal(s.phase,'preparing');assert.equal(s.admitted,true);assert.equal(s.choiceReady,true);assert.equal(await p.locator('.hoja-game-viewport').count(),0);assert.ok(!(await p.evaluate(()=>test.journal())).includes(tokens[i]));
   await assert.rejects(()=>p.evaluate(()=>test.ready()),/CENTER_CONSENT_LOCKED/);
  }
  assert.deepEqual(requests,[0,0]);assert.deepEqual(started,[0,0]);
  for(const p of pages){await p.evaluate(()=>test.pulse());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'preparing');assert.equal(await p.locator('.hoja-game-viewport').count(),0)}
  assert.equal(await stage('teacher-start'),'started');
  for(const p of pages){
   await poll(async()=>{await p.evaluate(()=>test.pulse());return (await p.evaluate(()=>test.snapshot())).phase==='starting'},'teacher grant');
   assert.equal(await p.locator('.hoja-game-viewport').count(),0);
   await poll(async()=>{await p.evaluate(()=>test.pulse());return (await p.evaluate(()=>test.snapshot())).phase==='playing'},'foreground teacher live view');assert.equal((await p.evaluate(()=>test.snapshot())).phase,'playing');await p.locator(hockey?'canvas[aria-label="에어하키 경기장"]':'.bubble-match-canvas').waitFor();
  }
  assert.deepEqual(requests,[0,0]);assert.deepEqual(started,[1,1]);assert.deepEqual(errors,[]);
  console.log('TEACHER_ACTUAL_TWO_BROWSER_FREE_START_PASS '+game+' locked leisure, exact board approval, signed barrier, original renderer, no student start request');
  for(const p of pages){await p.evaluate(()=>test.pulse());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'playing')}
  let oldReceipts=null,oldAttempts=null,oldTokens=null;
  if(fault){
   oldAttempts=[...attempts];oldTokens=[...tokens];
   assert.equal(await stage('teacher-kill'),'not-charged');
   oldReceipts=await Promise.all(clients.map((c,i)=>c.getSettlement({attemptId:attempts[i]})));
   assert.ok(oldReceipts.every((v,i)=>v.state==='terminal'&&v.receipt.status==='not-charged'&&v.receipt.attemptId===oldAttempts[i]));
   for(const p of pages){
    await p.evaluate(()=>test.pulse());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'settling');
    await p.evaluate(()=>test.pulse());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'result');
    await p.evaluate(()=>test.returnCenter());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'center');
    assert.equal((await p.evaluate(()=>test.teacherMonitor())).phase,'waiting');
   }
   assert.equal(await stage('teacher-rearm'),'rearmed');
   await openSuccessor('unused',oldAttempts,oldTokens);
   assert.ok(attempts.every((v,i)=>v!==oldAttempts[i]));assert.ok(tokens.every((v,i)=>v!==oldTokens[i]));
   for(const p of pages){await p.evaluate(()=>test.pulse());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'preparing')}
   assert.equal(await stage('teacher-start'),'started');
   for(const p of pages){
    await poll(async()=>{await p.evaluate(()=>test.pulse());return (await p.evaluate(()=>test.snapshot())).phase==='starting'},'second teacher grant');
    await poll(async()=>{await p.evaluate(()=>test.pulse());return (await p.evaluate(()=>test.snapshot())).phase==='playing'},'foreground second teacher live view');assert.equal((await p.evaluate(()=>test.snapshot())).phase,'playing');
   }
   assert.deepEqual(await Promise.all(clients.map((c,i)=>c.getSettlement({attemptId:oldAttempts[i]}))),oldReceipts);
  }
  if(!fault){await verifySameDocumentReconnect();await reloadActive();}
  await poll(async()=>{const x=await stage('teacher-finish');assert.ok(['pending','free'].includes(x),x);return x==='free'},'teacher signed timer result',125000,500);
  const receipts=await Promise.all(clients.map((c,i)=>c.getSettlement({attemptId:attempts[i]})));
  assert.ok(receipts.every((v,i)=>v.state==='terminal'&&v.receipt.status==='free'&&v.receipt.attemptId===attempts[i]&&v.receipt.matchId===(fault?'teacher-match2':'teacher-match1')));
  assert.equal(receipts[0].receipt.receiptId,receipts[1].receipt.receiptId);
  assert.equal(await stage('teacher-terminal-restart'),'restored');
  assert.deepEqual(await Promise.all(clients.map((c,i)=>c.getSettlement({attemptId:attempts[i]}))),receipts);
  for(const p of pages){
   if(fault){await p.evaluate(()=>test.pulse());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'settling')}
   await p.evaluate(()=>test.pulse());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'result');assert.equal(await p.locator('.hoja-game-viewport').count(),0);
   if(fault){await p.evaluate(()=>test.returnCenter());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'center');assert.equal((await p.evaluate(()=>test.teacherMonitor())).phase,'waiting')}
  }
  if(!fault)await verifyTerminalReload();
  for(const c of clients){assert.equal((await c.getContext()).available,false);assert.equal((await c.getTeacherOffer()).state,'none')}
  if(fault){assert.notEqual(receipts[0].receipt.receiptId,oldReceipts[0].receipt.receiptId);assert.deepEqual(await Promise.all(clients.map((c,i)=>c.getSettlement({attemptId:oldAttempts[i]}))),oldReceipts)}
  assert.deepEqual(requests,[0,0]);assert.deepEqual(started,fault?[2,2]:[1,1]);assert.deepEqual(errors,[]);
  console.log('TEACHER_ACTUAL_TWO_BROWSER_FREE_TERMINAL_PASS '+game+' original free receipt survives P5/API reopen, return to center, no coin operation');
 }else{
 for(const client of clients){const v=await client.getContext();assert.equal(v.quotes.find(q=>q.gameId===game&&q.mode==='friends')?.coins,fee);assert.equal(v.coinBalance,40)}
 const room=(await clients[0].createRoom({requestId:'create',gameId:game,capacity:2})).room,roomId=room.roomId;
 await clients[1].joinRoom({requestId:'join',roomId,expectedRevision:1});
 await clients[0].ready({requestId:'r1',roomId,expectedRevision:2,ready:true});
 await clients[1].ready({requestId:'r2',roomId,expectedRevision:3,ready:true});
 assert.equal(await stage('freeze',roomId),'frozen');
 const before=await Promise.all(clients.map(c=>c.getRoomPreparation({roomId})));
 assert.ok(before.every(v=>v.state==='ready'));
 const beforeViews=await Promise.all(clients.map(c=>c.listRooms({gameId:game,scope:'class'})));
 assert.equal(beforeViews[0].rooms[0].owner,true);
 assert.equal(beforeViews[0].rooms[0].members[0].number,Number(n1));
 assert.equal(await stage('restart'),'restored');
 const after=await Promise.all(clients.map(c=>c.getRoomPreparation({roomId})));
 assert.deepEqual(after,before,'server-assigned attempt and admission IDs must survive restart');
 assert.deepEqual(await Promise.all(clients.map(c=>c.listRooms({gameId:game,scope:'class'}))),beforeViews,'owner and original join order must survive restart');
 await openPages(roomId,'first');
 assert.equal(attempts.length,2);assert.notEqual(attempts[0],attempts[1]);assert.deepEqual(attempts,before.map(v=>v.attemptId));
 await pages[0].evaluate(()=>test.ready());assert.equal(await stage('start'),'pending');
 await pages[1].evaluate(()=>test.ready());assert.equal(await stage('start'),'pending');
 assert.equal(await stage('charge-restart'),'restored');
 for(const p of pages){await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'authorizing');assert.equal(await p.locator('.hoja-game-viewport').count(),0)}
 assert.equal(await stage('start'),'started');
 // Real host can begin before the client reads its grant; keep canvas hidden.
 await new Promise(r=>setTimeout(r,800));
 for(const p of pages){assert.equal(await p.locator('.hoja-game-viewport').count(),0);await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'starting');await poll(async()=>{await p.evaluate(()=>test.pulse());return (await p.evaluate(()=>test.snapshot())).phase==='playing'},'owner live view');assert.equal((await p.evaluate(()=>test.snapshot())).phase,'playing');await p.locator(hockey?'canvas[aria-label="에어하키 경기장"]':'.bubble-match-canvas').waitFor();assert.ok(!(await p.evaluate(()=>test.journal())).includes(tokens[pages.indexOf(p)]))}
 assert.deepEqual(requests,[1,1]);assert.deepEqual(started,[1,1]);
 // No fabricated host-end event. P5 recovers the actual timer result, then
 // exposes the verified outcome even though the first settlement reply is lost.
 for(const p of pages){await p.evaluate(()=>test.pollHostEnd());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'playing')}
 if(fault){
  assert.equal(await stage('kill-host'),'refunded');
  for(const p of pages){await p.evaluate(()=>test.pollHostEnd());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'settling');await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'result');assert.equal(await p.locator('.hoja-game-viewport').count(),0)}
  for(let i=0;i<2;i++){const v=await clients[i].getSettlement({attemptId:attempts[i]});assert.equal(v.receipt.status,'refunded');assert.equal((await clients[i].listRooms({gameId:game,scope:'class'})).rooms.length,0)}
  // A new lobby is only a draft; the quarantined host cannot start it.
  for(const p of pages){await p.evaluate(()=>test.returnCenter());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'center')}
  const draft=(await clients[0].createRoom({requestId:'fault-new',gameId:game,capacity:2})).room;
  assert.notEqual(draft.roomId,roomId);
  await clients[1].joinRoom({requestId:'fault-join',roomId:draft.roomId,expectedRevision:1});
  assert.equal((await clients[0].listRooms({gameId:game,scope:'class'})).rooms[0].memberCount,2);
  assert.equal((await clients[0].getRoomPreparation({roomId:draft.roomId})).state,'denied');
  console.log('REAL_HOST_FAULT_BROWSER_PASS '+game+' fee='+fee+' refunded, old lobby closed, new draft only');
  const oldAttempts=[...attempts],oldTokens=[...tokens],oldReceipts=await Promise.all(clients.map((c,i)=>c.getSettlement({attemptId:oldAttempts[i]})));
  requests.fill(0);started.fill(0);
  await clients[0].ready({requestId:'second-r1',roomId:draft.roomId,expectedRevision:2,ready:true});
  await clients[1].ready({requestId:'second-r2',roomId:draft.roomId,expectedRevision:3,ready:true});
  assert.equal(await stage('rearm'),'rearmed');
  assert.equal(await stage('freeze',draft.roomId),'frozen');
  await openSuccessor(draft.roomId,oldAttempts,oldTokens);
  assert.equal(attempts.length,2);assert.ok(attempts.every(id=>!oldAttempts.includes(id)));
  await pages[0].evaluate(()=>test.ready());assert.equal(await stage('start'),'pending');
  await pages[1].evaluate(()=>test.ready());assert.equal(await stage('start'),'started');
  await new Promise(r=>setTimeout(r,800));
  for(const p of pages){await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'starting');await poll(async()=>{await p.evaluate(()=>test.pulse());return (await p.evaluate(()=>test.snapshot())).phase==='playing'},'owner second live view');assert.equal((await p.evaluate(()=>test.snapshot())).phase,'playing')}
  assert.deepEqual(requests,[1,1]);assert.deepEqual(started,[1,1]);
  await poll(async()=>{const x=await stage('finish');if(x==='settled')return true;assert.equal(x,'pending');return false},'second actual result',125000,500);
  for(const p of pages){await p.evaluate(()=>test.pollHostEnd());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'settling');await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'result');await p.evaluate(()=>test.returnCenter())}
  for(let i=0;i<2;i++){assert.deepEqual(await clients[i].getSettlement({attemptId:oldAttempts[i]}),oldReceipts[i]);assert.equal((await clients[i].getSettlement({attemptId:attempts[i]})).receipt.status,'settled')}
  assert.equal((await clients[0].listRooms({gameId:game,scope:'class'})).rooms.length,0);
  assert.deepEqual(errors,[]);console.log('SUCCESSOR_SECOND_BROWSER_PASS '+game+' fee='+fee+' prior refund unchanged, second match settled');
 }else{
 await verifySameDocumentReconnect();await reloadActive();
 await poll(async()=>{const x=await stage('finish');if(x==='result-ready')return true;assert.equal(x,'pending');return false},'real durable result',125000,500);
 for(const p of pages){await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'settling')}
 assert.equal(await stage('finish-terminal-restart'),'settled');
 for(const p of pages){await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'result');assert.equal(await p.locator('.hoja-game-viewport').count(),0)}
 await verifyTerminalReload();
 const refreshed=await clients[0].getContext();assert.equal(refreshed.available,true,'policy lease must stay live through normal game');assert.equal(refreshed.quotes.find(q=>q.gameId===game&&q.mode==='friends')?.coins,fee);
 assert.equal((await clients[0].listRooms({gameId:game,scope:'class'})).rooms.length,0);
 assert.equal((await clients[0].createRoom({requestId:'new',gameId:game,capacity:2})).room.state,'open');
 assert.deepEqual(errors,[]);console.log('PHONE_P5_ACTUAL_SCOPED_BROWSER_PASS '+game+' fee='+fee+' server-assigned attempt, real registered admission, two Chromium seats, actual signed grant/barrier, original renderer, actual timer result, lost charge/settlement response, return/new room');
 }
}
}finally{for(const c of contexts)await c.close();await browser.close()}

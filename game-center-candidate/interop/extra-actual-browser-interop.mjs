import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const [phoneBase,base,game,n1,n2,feeArg,faultArg,teacherArg]=process.argv.slice(2);const fault=faultArg==='true',teacher=teacherArg==='true';const fee=Number(feeArg);assert.ok(fee===0||fee===3);const hockey=game==='hockey';
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--no-proxy-server']});
async function poll(fn,label,ms=20000,interval=50){const end=Date.now()+ms;while(Date.now()<end){const x=await fn();if(x)return x;await new Promise(r=>setTimeout(r,interval))}throw Error('timeout '+label)}
const names=['phone-client.mjs','phone-launch-bridge.mjs','phone-admission-review.mjs','launch-driver.mjs','launch-contract.mjs','scoped-lobby-gate.mjs','teacher-offer-monitor.mjs','teacher-foreground.mjs','center-teacher-runtime.mjs','phone-lobby.mjs','scoped-game-map.mjs','extra-scoped-presentation.mjs','center-owner.mjs','center-dom.mjs','game-registry.mjs'];
const files=Object.fromEntries(await Promise.all(names.map(async n=>[n,await readFile(new URL('../'+n,import.meta.url),'utf8')])));
const html=(await readFile(new URL('../center-ui-lab.html',import.meta.url),'utf8')).replace('./center-ui-lab.mjs','/__gc/page.mjs').replace('./engine-link/center-v05.css','/__gc/center-v05.css').replace('./phone-lobby-review.css','/__gc/phone-lobby-review.css').replace('</head>','<link rel="stylesheet" href="/multiplayer/platform/character-picker.css"><link rel="stylesheet" href="/multiplayer/platform/hud.css"><link rel="stylesheet" href="/multiplayer/realtime-probe/match.css"><link rel="stylesheet" href="/multiplayer/classroom-probe/style.css"></head>');
const styles=Object.fromEntries(await Promise.all(['phone-lobby-review.css','center-v05.css'].map(async n=>[n,await readFile(new URL('../'+(n==='center-v05.css'?'engine-link/':'')+n,import.meta.url),'utf8')])));
const pageSource=`
import {createPhoneClient,createPhoneClock} from './phone-client.mjs';
import {createPhoneLaunchBridge} from './phone-launch-bridge.mjs';
import {createLaunchDriver} from './launch-driver.mjs';
import {createAdmissionReview} from './phone-admission-review.mjs';
import {openScopedLobby} from './scoped-lobby-gate.mjs';
import {createTeacherOfferMonitor} from './teacher-offer-monitor.mjs';
import {createTeacherForeground} from './teacher-foreground.mjs';import {createCenterOwner} from './center-owner.mjs';import {bindCenterDOM} from './center-dom.mjs';import {createRegistry} from './game-registry.mjs';
import {createPhoneLobby} from './phone-lobby.mjs';
const c=await fetch('/__gc/config').then(r=>r.json());
const {adapter,requiresChoice}= (await import('./extra-scoped-presentation.mjs')).extraScopedPresentation(c.game);
const clock=createPhoneClock(()=>performance.now());let saved=null,lobby;
const driver=createLaunchDriver({journal:{load:()=>saved,save:x=>{saved=structuredClone(x)}},clock:clock.now});
const phone=createPhoneClient({extraScopedGames:true,transport:async(op,q)=>{const r=await fetch('/__gc/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(q)});if(!r.ok)throw Error('fixture');return r.json()}});
const bridge=createPhoneLaunchBridge({phone,driver,clock,monotonic:()=>performance.now(),extraScopedGames:true});
const review=createAdmissionReview({phone,bridge,driver,now:clock.now,extraScopedGames:true,openLobby:({admission})=>lobby=openScopedLobby({host:document.querySelector('#scene'),adapter,requiresChoice,connect:'ws://'+location.host+'/match',admission,identity:()=>({number:c.number,name:c.name})})});
const monitor=createTeacherOfferMonitor({phone,bridge,clock,monotonic:()=>performance.now(),readPreparation:true,extraScopedGames:true});
// The isolated native host uses HTTP on a non-loopback CI bind address.
// getRandomValues remains available in that context; production stays HTTPS-only.
const requestId=()=>Array.from(crypto.getRandomValues(new Uint8Array(24)),v=>v.toString(16).padStart(2,'0')).join('');
const studentCenter=createPhoneLobby({phone,extraScopedGames:true,requestId});let dom,ownerError=null;
const foreground=createTeacherForeground({monitor,review,driver,visible:()=>document.visibilityState==='visible'});
const owner=createCenterOwner({lobby:studentCenter,review,driver,teacher:foreground,doc:document,requestId,paint:()=>dom?.paint(),onError:e=>{ownerError=e.message;document.querySelector('#error').textContent=e.message;console.error('center owner error',e.message)}});
dom=bindCenterDOM({doc:document,owner,registry:createRegistry(),capabilities:()=>new Set(['mouse','keyboard'])});
const centerStatus=()=>{const {lobby:l,launch:s,review:v}=owner.snapshot();return {registered:l.registration,stage:l.stage,available:l.context?.available,gameId:l.gameId,room:l.room?{id:l.room.roomId,count:l.room.memberCount,capacity:l.room.capacity,ready:l.room.members.map(m=>m.ready)}:null,phase:s.phase,admitted:v.admitted,error:ownerError}};
window.test={centerStatus,prepare:async()=>{await owner.bootstrap();if(!c.teacher){await owner.list(c.game);const status=centerStatus();if(!status.available||status.room?.id!==c.selection.roomId||status.room.ready.some(v=>!v))throw Error('CENTER_FROZEN_VIEW '+JSON.stringify(status))}await owner.pulse();if(ownerError)throw Error('CENTER_PREPARE '+JSON.stringify(centerStatus()))},stopSchedule:()=>{},pulse:()=>owner.pulse(),snapshot:()=>({...review.snapshot(),lobby:lobby?.snapshot()}),ready:()=>review.ready(),teacherPoll:()=>review.pollTeacherStart(),reconcile:async()=>{const v=await review.reconcile();dom.paint();return v},launch:async()=>{const v=await review.launch();dom.paint();return v},playing:async()=>{const v=await review.playing({attemptId:driver.snapshot().active.attemptId,grantId:driver.snapshot().active.grant.grantId});dom.paint();return v},pollHostEnd:async()=>{const v=await review.pollHostEnd();dom.paint();return v},returnCenter:()=>owner.returnCenter(),dispose:()=>owner.dispose(),teacherMonitor:()=>monitor.poll(),journal:()=>JSON.stringify(saved),paint:()=>dom.paint()};
`;

const {createPhoneClient}=await import('../phone-client.mjs');
const headers=i=>({'Content-Type':'application/json','X-Fixture-Browser':i?'b':'a'});
const clients=[0,1].map(i=>createPhoneClient({extraScopedGames:true,transport:async(op,q)=>{const r=await fetch(phoneBase+'/candidate/v1/'+op,{method:'POST',headers:headers(i),body:JSON.stringify(q)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}}));
async function stage(op,id=''){const r=await fetch(phoneBase+'/__fixture/stage',{method:'POST',headers:{'Content-Type':'application/json','X-Fixture-Driver':'test-only'},body:JSON.stringify({op,id})});assert.ok(r.ok);return (await r.json()).state}
const contexts=[],pages=[],errors=[],requests=[0,0],started=[0,0],tokens=[],attempts=[];
async function openPages(roomId,suffix){
 for(let i=0;i<2;i++){
  const selection={requestId:'consent'+suffix+i,gameId:game,mode:'friends',roomId};
  const c={game,number:Number(i?n2:n1),name:'가상',selection,teacher};
  const ctx=await browser.newContext({viewport:{width:1024,height:768}});contexts.push(ctx);const p=await ctx.newPage();pages.push(p);
  p.on('pageerror',e=>{errors.push(e.message);console.error('browser page error',e.message)});p.on('console',msg=>{if(msg.type()==='error'&&msg.text().startsWith('center owner error'))console.error(msg.text())});p.on('response',r=>{if(r.status()>=400)console.error('browser HTTP',r.status(),new URL(r.url()).pathname)});
  await p.route(base+'/__gc/**',async route=>{
   const k=new URL(route.request().url()).pathname.split('/').at(-1);
   if(k==='index.html')return route.fulfill({contentType:'text/html',body:html});if(Object.hasOwn(styles,k))return route.fulfill({contentType:'text/css',body:styles[k]});
   if(k==='page.mjs'||Object.hasOwn(files,k))return route.fulfill({contentType:'text/javascript',body:k==='page.mjs'?pageSource:files[k]});
   if(k==='config')return route.fulfill({json:c});
   const r=await fetch(phoneBase+'/candidate/v1/'+k,{method:'POST',headers:headers(i),body:route.request().postData()});
   const v=await r.json();if(k==='requestStart')requests[i]++;if(k==='started')started[i]++;
   if((k==='getRoomPreparation'||k==='getTeacherPreparation')&&v.state==='ready'){assert.ok(/^[a-f0-9]{48}$/.test(v.attemptId));attempts[i]=v.attemptId}
   if(k==='admission'&&v.state==='ready'){assert.equal(v.attemptId,attempts[i]);tokens[i]=v.playerToken}
   return route.fulfill({status:r.status,json:v});
  });
  await p.goto(base+'/__gc/index.html');await p.waitForFunction(()=>!!window.test);await p.evaluate(()=>test.prepare());
  await poll(async()=>{await p.evaluate(()=>test.pulse());const x=await p.evaluate(()=>test.centerStatus());if(x.error)throw Error('CENTER_PULSE '+JSON.stringify(x));return x.admitted},'registered center owner admission').catch(async e=>{throw Error(e.message+' '+JSON.stringify(await p.evaluate(()=>test.centerStatus()))) });
  await poll(()=>p.evaluate(()=>test.snapshot().choiceReady),'fresh no-picker waiting view');
  await p.evaluate(()=>test.paint());assert.ok(await p.locator('#matchPanel').isVisible());assert.equal(await p.locator('#center').isVisible(),false);
  assert.equal(await p.locator('[data-character=HOJA]').count(),0);
  assert.equal(await p.locator('.hoja-game-viewport').count(),0);
 }
}

async function assertControls(){
 if(game!=='shop'){for(const p of pages)assert.ok(await p.locator('.probe-controls button').count()>0);return}
 // Bakery roles differ: the packing/cashier player may have no ticket yet.
 // Verify both visible role labels and actual preparation controls, then
 // wait for an order on the service side instead of demanding idle buttons.
 const texts=await Promise.all(pages.map(p=>p.locator('.probe-game > p').textContent()));
 const maker=texts.findIndex(s=>s.includes('반죽')&&s.includes('굽기'));
 const server=texts.findIndex(s=>s.includes('포장')&&s.includes('계산'));
 assert.ok(maker>=0&&server>=0&&maker!==server,'distinct bakery roles');
 await pages[maker].getByRole('button',{name:'팥 반죽',exact:true}).waitFor();
 await pages[maker].getByRole('button',{name:'팥 반죽',exact:true}).click();
 await poll(()=>pages[server].locator('.probe-field button').count().then(n=>n>0),'bakery order service controls',30000,100);
}
try{
 if(teacher){
  for(const c of clients){assert.equal((await c.getContext()).available,false);assert.equal((await c.getTeacherOffer()).state,'offered')}
  await openPages('unused','teacher');
  assert.equal(attempts.length,2);assert.notEqual(attempts[0],attempts[1]);assert.notEqual(tokens[0],tokens[1]);
  for(let i=0;i<2;i++){
   const p=pages[i],s=await p.evaluate(()=>test.snapshot());assert.equal(s.phase,'preparing');assert.equal(s.admitted,true);assert.equal(s.choiceReady,true);assert.equal(await p.locator('.hoja-game-viewport').count(),0);assert.ok(!(await p.evaluate(()=>test.journal())).includes(tokens[i]));
   await assert.rejects(()=>p.evaluate(()=>test.ready()),/BAD_PHASE/);
  }
  assert.deepEqual(requests,[0,0]);assert.deepEqual(started,[0,0]);
  for(const p of pages){await p.evaluate(()=>test.pulse());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'preparing');assert.equal(await p.locator('.hoja-game-viewport').count(),0)}
  assert.equal(await stage('teacher-start'),'started');
  for(const p of pages){
   await poll(async()=>{await p.evaluate(()=>test.pulse());return (await p.evaluate(()=>test.snapshot())).phase==='starting'},'teacher grant');
   assert.equal(await p.locator('.hoja-game-viewport').count(),0);
   await poll(async()=>{await p.evaluate(()=>test.pulse());return (await p.evaluate(()=>test.snapshot())).phase==='playing'},'foreground teacher live view');assert.equal((await p.evaluate(()=>test.snapshot())).phase,'playing');await p.locator('.probe-game').waitFor();
  }
  assert.deepEqual(requests,[0,0]);assert.deepEqual(started,[1,1]);assert.deepEqual(errors,[]);
  await assertControls();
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
    await p.locator('#returnCenter:enabled').click();await poll(()=>p.evaluate(()=>test.snapshot().phase==='center'),'visible return');assert.equal((await p.evaluate(()=>test.snapshot())).phase,'center');
    assert.equal((await p.evaluate(()=>test.teacherMonitor())).phase,'waiting');
   }
   for(const ctx of contexts)await ctx.close();contexts.length=0;pages.length=0;
   assert.equal(await stage('teacher-rearm'),'rearmed');
   await openPages('unused','teacher-second');
   assert.ok(attempts.every((v,i)=>v!==oldAttempts[i]));assert.ok(tokens.every((v,i)=>v!==oldTokens[i]));
   for(const p of pages){await p.evaluate(()=>test.pulse());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'preparing')}
   assert.equal(await stage('teacher-start'),'started');
   for(const p of pages){
    await poll(async()=>{await p.evaluate(()=>test.pulse());return (await p.evaluate(()=>test.snapshot())).phase==='starting'},'second teacher grant');
    await poll(async()=>{await p.evaluate(()=>test.pulse());return (await p.evaluate(()=>test.snapshot())).phase==='playing'},'foreground second teacher live view');assert.equal((await p.evaluate(()=>test.snapshot())).phase,'playing');
   }
   assert.deepEqual(await Promise.all(clients.map((c,i)=>c.getSettlement({attemptId:oldAttempts[i]}))),oldReceipts);
  }
  await poll(async()=>{const x=await stage('teacher-finish');assert.ok(['pending','free'].includes(x),x);return x==='free'},'teacher signed timer result',155000,500);
  const receipts=await Promise.all(clients.map((c,i)=>c.getSettlement({attemptId:attempts[i]})));
  assert.ok(receipts.every((v,i)=>v.state==='terminal'&&v.receipt.status==='free'&&v.receipt.attemptId===attempts[i]&&v.receipt.matchId===(fault?'teacher-match2':'teacher-match1')));
  assert.equal(receipts[0].receipt.receiptId,receipts[1].receipt.receiptId);
  assert.equal(await stage('teacher-terminal-restart'),'restored');
  assert.deepEqual(await Promise.all(clients.map((c,i)=>c.getSettlement({attemptId:attempts[i]}))),receipts);
  for(const p of pages){
   await p.evaluate(()=>test.pulse());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'settling');
   await p.evaluate(()=>test.pulse());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'result');assert.equal(await p.locator('.hoja-game-viewport').count(),0);
   await p.locator('#returnCenter:enabled').click();await poll(()=>p.evaluate(()=>test.snapshot().phase==='center'),'visible return');assert.equal((await p.evaluate(()=>test.snapshot())).phase,'center');
   assert.equal((await p.evaluate(()=>test.teacherMonitor())).phase,'waiting');
  }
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
 await pages[0].locator('#consent:enabled').click();await poll(()=>pages[0].evaluate(()=>test.snapshot().phase==='authorizing'),'visible consent');assert.equal(await stage('start'),'pending');
 await pages[1].locator('#consent:enabled').click();await poll(()=>pages[1].evaluate(()=>test.snapshot().phase==='authorizing'),'visible consent');assert.equal(await stage('start'),'pending');
 assert.equal(await stage('charge-restart'),'restored');
 for(const p of pages){await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'authorizing');assert.equal(await p.locator('.hoja-game-viewport').count(),0)}
 assert.equal(await stage('start'),'started');
 // Real host can begin before the client reads its grant; keep canvas hidden.
 await new Promise(r=>setTimeout(r,800));
 for(const p of pages){assert.equal(await p.locator('.hoja-game-viewport').count(),0);await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'starting');await p.evaluate(()=>test.launch());await poll(()=>p.evaluate(()=>test.snapshot().lobby.playing),'live view');await p.evaluate(()=>test.playing());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'playing');await p.locator('.probe-game').waitFor();assert.ok(!(await p.evaluate(()=>test.journal())).includes(tokens[pages.indexOf(p)]))}
 assert.deepEqual(requests,[1,1]);assert.deepEqual(started,[1,1]);
 await assertControls();
 // No fabricated host-end event. P5 recovers the actual timer result, then
 // exposes the verified outcome even though the first settlement reply is lost.
 for(const p of pages){await p.evaluate(()=>test.pollHostEnd());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'playing')}
 if(fault){
  assert.equal(await stage('kill-host'),'refunded');
  for(const p of pages){await p.evaluate(()=>test.pollHostEnd());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'settling');await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'result');assert.equal(await p.locator('.hoja-game-viewport').count(),0)}
  for(let i=0;i<2;i++){const v=await clients[i].getSettlement({attemptId:attempts[i]});assert.equal(v.receipt.status,'refunded');assert.equal((await clients[i].listRooms({gameId:game,scope:'class'})).rooms.length,0)}
  // A new lobby is only a draft; the quarantined host cannot start it.
  for(const p of pages){await p.locator('#returnCenter:enabled').click();await poll(()=>p.evaluate(()=>test.snapshot().phase==='center'),'visible return');assert.equal((await p.evaluate(()=>test.snapshot())).phase,'center')}
  const draft=(await clients[0].createRoom({requestId:'fault-new',gameId:game,capacity:2})).room;
  assert.notEqual(draft.roomId,roomId);
  await clients[1].joinRoom({requestId:'fault-join',roomId:draft.roomId,expectedRevision:1});
  assert.equal((await clients[0].listRooms({gameId:game,scope:'class'})).rooms[0].memberCount,2);
  assert.equal((await clients[0].getRoomPreparation({roomId:draft.roomId})).state,'denied');
  console.log('REAL_HOST_FAULT_BROWSER_PASS '+game+' fee='+fee+' refunded, old lobby closed, new draft only');
  const oldAttempts=[...attempts],oldReceipts=await Promise.all(clients.map((c,i)=>c.getSettlement({attemptId:oldAttempts[i]})));
  for(const c of contexts)await c.close();contexts.length=0;pages.length=0;attempts.length=0;tokens.length=0;requests.fill(0);started.fill(0);
  await clients[0].ready({requestId:'second-r1',roomId:draft.roomId,expectedRevision:2,ready:true});
  await clients[1].ready({requestId:'second-r2',roomId:draft.roomId,expectedRevision:3,ready:true});
  assert.equal(await stage('rearm'),'rearmed');
  assert.equal(await stage('freeze',draft.roomId),'frozen');
  await openPages(draft.roomId,'second');
  assert.equal(attempts.length,2);assert.ok(attempts.every(id=>!oldAttempts.includes(id)));
  await pages[0].locator('#consent:enabled').click();await poll(()=>pages[0].evaluate(()=>test.snapshot().phase==='authorizing'),'visible consent');assert.equal(await stage('start'),'pending');
  await pages[1].locator('#consent:enabled').click();await poll(()=>pages[1].evaluate(()=>test.snapshot().phase==='authorizing'),'visible consent');assert.equal(await stage('start'),'started');
  await new Promise(r=>setTimeout(r,800));
  for(const p of pages){await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'starting');await p.evaluate(()=>test.launch());await poll(()=>p.evaluate(()=>test.snapshot().lobby.playing),'second live view');await p.evaluate(()=>test.playing());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'playing')}
  assert.deepEqual(requests,[1,1]);assert.deepEqual(started,[1,1]);
  await poll(async()=>{const x=await stage('finish');if(x==='settled')return true;assert.equal(x,'pending');return false},'second actual result',155000,500);
  for(const p of pages){await p.evaluate(()=>test.pollHostEnd());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'settling');await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'result');await p.evaluate(()=>test.returnCenter())}
  for(let i=0;i<2;i++){assert.deepEqual(await clients[i].getSettlement({attemptId:oldAttempts[i]}),oldReceipts[i]);assert.equal((await clients[i].getSettlement({attemptId:attempts[i]})).receipt.status,'settled')}
  assert.equal((await clients[0].listRooms({gameId:game,scope:'class'})).rooms.length,0);
  assert.deepEqual(errors,[]);console.log('SUCCESSOR_SECOND_BROWSER_PASS '+game+' fee='+fee+' prior refund unchanged, second match settled');
 }else{
 await poll(async()=>{const x=await stage('finish');if(x==='result-ready')return true;assert.equal(x,'pending');return false},'real durable result',155000,500);
 for(const p of pages){await p.evaluate(()=>test.pollHostEnd());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'settling');await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'settling')}
 assert.equal(await stage('finish-terminal-restart'),'settled');
 for(const p of pages){await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'result');assert.equal(await p.locator('.hoja-game-viewport').count(),0);await p.locator('#returnCenter:enabled').click();await poll(()=>p.evaluate(()=>test.snapshot().phase==='center'),'visible return');assert.equal((await p.evaluate(()=>test.snapshot())).phase,'center')}
 const refreshed=await clients[0].getContext();assert.equal(refreshed.available,true,'policy lease must stay live through normal game');assert.equal(refreshed.quotes.find(q=>q.gameId===game&&q.mode==='friends')?.coins,fee);
 assert.equal((await clients[0].listRooms({gameId:game,scope:'class'})).rooms.length,0);
 assert.equal((await clients[0].createRoom({requestId:'new',gameId:game,capacity:2})).room.state,'open');
 assert.deepEqual(errors,[]);console.log('PHONE_P5_ACTUAL_SCOPED_BROWSER_PASS '+game+' fee='+fee+' server-assigned attempt, real registered admission, two Chromium seats, actual signed grant/barrier, original renderer, actual timer result, lost charge/settlement response, return/new room');
 }
}
}finally{for(const c of contexts)await c.close();await browser.close()}

import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const [phoneBase,base,game,n1,n2,feeArg,faultArg,teacherArg]=process.argv.slice(2);const fault=faultArg==='true',teacher=teacherArg==='true';const fee=Number(feeArg);assert.ok(fee===0||fee===3);const hockey=game==='hockey';
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--no-proxy-server']});
async function poll(fn,label,ms=20000,interval=50){const end=Date.now()+ms;while(Date.now()<end){const x=await fn();if(x)return x;await new Promise(r=>setTimeout(r,interval))}throw Error('timeout '+label)}
const names=['phone-client.mjs','phone-launch-bridge.mjs','phone-admission-review.mjs','launch-driver.mjs','launch-contract.mjs','scoped-lobby-gate.mjs','teacher-offer-monitor.mjs','teacher-foreground.mjs','center-teacher-runtime.mjs','phone-lobby.mjs','scoped-game-map.mjs','extra-scoped-presentation.mjs'];
const files=Object.fromEntries(await Promise.all(names.map(async n=>[n,await readFile(new URL('../'+n,import.meta.url),'utf8')])));
const html='<meta charset="utf-8"><link rel="stylesheet" href="/multiplayer/platform/character-picker.css"><link rel="stylesheet" href="/multiplayer/platform/hud.css"><link rel="stylesheet" href="/multiplayer/advanced/bubble-match.css"><link rel="stylesheet" href="/multiplayer/realtime-probe/match.css"><link rel="stylesheet" href="/multiplayer/classroom-probe/style.css"><main id="scene"></main><script type="module" src="/__gc/page.mjs"></script>';
const pageSource=`
import {createPhoneClient,createPhoneClock} from './phone-client.mjs';
import {createPhoneLaunchBridge} from './phone-launch-bridge.mjs';
import {createLaunchDriver} from './launch-driver.mjs';
import {createAdmissionReview} from './phone-admission-review.mjs';
import {openScopedLobby} from './scoped-lobby-gate.mjs';
import {createTeacherOfferMonitor} from './teacher-offer-monitor.mjs';
import {mountCenterTeacherRuntime} from './center-teacher-runtime.mjs';
import {createPhoneLobby} from './phone-lobby.mjs';
const c=await fetch('/__gc/config').then(r=>r.json());
const {adapter,requiresChoice}= (await import('./extra-scoped-presentation.mjs')).extraScopedPresentation(c.game);
const clock=createPhoneClock(()=>performance.now());let saved=null,lobby;
const driver=createLaunchDriver({journal:{load:()=>saved,save:x=>{saved=structuredClone(x)}},clock:clock.now});
const phone=createPhoneClient({extraScopedGames:true,transport:async(op,q)=>{const r=await fetch('/__gc/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(q)});if(!r.ok)throw Error('fixture');return r.json()}});
const bridge=createPhoneLaunchBridge({phone,driver,clock,monotonic:()=>performance.now(),extraScopedGames:true});
const review=createAdmissionReview({phone,bridge,driver,now:clock.now,extraScopedGames:true,openLobby:({admission})=>lobby=openScopedLobby({host:document.querySelector('#scene'),adapter,requiresChoice,connect:'ws://'+location.host+'/match',admission,identity:()=>({number:c.number,name:c.name})})});
const monitor=createTeacherOfferMonitor({phone,bridge,clock,monotonic:()=>performance.now(),readPreparation:true,extraScopedGames:true});
let runtime=null;const studentCenter=createPhoneLobby({phone,extraScopedGames:true,requestId:()=>crypto.randomUUID()});
window.test={prepare:async()=>{if(!c.teacher)return review.prepareRoom(c.selection);await studentCenter.bootstrap();if(studentCenter.snapshot().registration!=='registered'||studentCenter.snapshot().stage!=='closed')throw Error('teacher locked registration expected');runtime=mountCenterTeacherRuntime({doc:document,lobby:studentCenter,monitor,review,driver,intervalMs:200,onError:e=>{throw e}})},stopSchedule:()=>runtime.pause(),pulse:()=>runtime.pulse(),snapshot:()=>({...review.snapshot(),lobby:lobby?.snapshot()}),ready:()=>review.ready(),teacherPoll:()=>review.pollTeacherStart(),reconcile:()=>review.reconcile(),launch:()=>review.launch(),playing:()=>review.playing({attemptId:driver.snapshot().active.attemptId,grantId:driver.snapshot().active.grant.grantId}),pollHostEnd:()=>review.pollHostEnd(),returnCenter:()=>driver.ui({type:'return',attemptId:driver.snapshot().active.attemptId}),dispose:()=>{runtime?.dispose();review.dispose()},teacherMonitor:()=>monitor.poll(),journal:()=>JSON.stringify(saved)};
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
  p.on('pageerror',e=>{errors.push(e.message);console.error('browser page error',e.message)});p.on('response',r=>{if(r.status()>=400)console.error('browser HTTP',r.status(),new URL(r.url()).pathname)});
  await p.route(base+'/__gc/**',async route=>{
   const k=new URL(route.request().url()).pathname.split('/').at(-1);
   if(k==='index.html')return route.fulfill({contentType:'text/html',body:html});
   if(k==='page.mjs'||Object.hasOwn(files,k))return route.fulfill({contentType:'text/javascript',body:k==='page.mjs'?pageSource:files[k]});
   if(k==='config')return route.fulfill({json:c});
   const r=await fetch(phoneBase+'/candidate/v1/'+k,{method:'POST',headers:headers(i),body:route.request().postData()});
   const v=await r.json();if(k==='requestStart')requests[i]++;if(k==='started')started[i]++;
   if((k==='getRoomPreparation'||k==='getTeacherPreparation')&&v.state==='ready'){assert.ok(/^[a-f0-9]{48}$/.test(v.attemptId));attempts[i]=v.attemptId}
   if(k==='admission'&&v.state==='ready'){assert.equal(v.attemptId,attempts[i]);tokens[i]=v.playerToken}
   return route.fulfill({status:r.status,json:v});
  });
  await p.goto(base+'/__gc/index.html');await p.waitForFunction(()=>!!window.test);await p.evaluate(()=>test.prepare());
  if(teacher){await poll(()=>p.evaluate(()=>test.snapshot().admitted),'scheduled teacher admission');await p.evaluate(()=>test.stopSchedule())}
  await poll(()=>p.evaluate(()=>test.snapshot().choiceReady),'fresh no-picker waiting view');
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
 assert.equal(teacher,true);assert.equal(fault,false);
 let prior=null,priorAttempts=null,priorTokens=null;
 for(let round=1;round<=2;round++){
  for(const c of clients){assert.equal((await c.getContext()).available,false);assert.equal((await c.getTeacherOffer()).state,'offered')}
  await openPages('unused','teacher'+round);
  assert.equal(attempts.length,2);assert.notEqual(attempts[0],attempts[1]);assert.notEqual(tokens[0],tokens[1]);
  if(round===2){assert.ok(attempts.every((v,i)=>v!==priorAttempts[i]));assert.ok(tokens.every((v,i)=>v!==priorTokens[i]))}
  for(let i=0;i<2;i++){
   const p=pages[i],s=await p.evaluate(()=>test.snapshot());assert.equal(s.phase,'preparing');assert.equal(s.admitted,true);assert.equal(s.choiceReady,true);
   assert.equal(await p.locator('.hoja-game-viewport').count(),0);assert.ok(!(await p.evaluate(()=>test.journal())).includes(tokens[i]));
   await assert.rejects(()=>p.evaluate(()=>test.ready()),/BAD_PHASE/);
   await p.evaluate(()=>test.pulse());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'preparing');
  }
  assert.equal(await stage('teacher-start'),'started');
  for(const p of pages){
   await poll(async()=>{await p.evaluate(()=>test.pulse());return (await p.evaluate(()=>test.snapshot())).phase==='starting'},'teacher grant');
   assert.equal(await p.locator('.hoja-game-viewport').count(),0);
   await poll(async()=>{await p.evaluate(()=>test.pulse());return (await p.evaluate(()=>test.snapshot())).phase==='playing'},'teacher live');
   await p.locator('.probe-game').waitFor();
  }
  await assertControls();
  await poll(async()=>{const x=await stage('teacher-finish');assert.ok(['pending','free'].includes(x),x);return x==='free'},'teacher signed timer result',155000,500);
  const receipts=await Promise.all(clients.map((c,i)=>c.getSettlement({attemptId:attempts[i]})));
  assert.ok(receipts.every((v,i)=>v.state==='terminal'&&v.receipt.status==='free'&&v.receipt.attemptId===attempts[i]&&v.receipt.matchId==='teacher-match'+round));
  assert.equal(receipts[0].receipt.receiptId,receipts[1].receipt.receiptId);
  assert.equal(await stage('teacher-terminal-restart'),'restored');
  assert.deepEqual(await Promise.all(clients.map((c,i)=>c.getSettlement({attemptId:attempts[i]}))),receipts);
  for(const p of pages){
   await p.evaluate(()=>test.pulse());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'settling');
   await p.evaluate(()=>test.pulse());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'result');
   assert.equal(await p.locator('.hoja-game-viewport').count(),0);
   await p.evaluate(()=>test.returnCenter());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'center');
   assert.equal((await p.evaluate(()=>test.teacherMonitor())).phase,'waiting');
  }
  for(const c of clients){assert.equal((await c.getContext()).available,false);assert.equal((await c.getTeacherOffer()).state,'none')}
  if(round===1){
   prior=receipts;priorAttempts=[...attempts];priorTokens=[...tokens];
   for(const ctx of contexts)await ctx.close();contexts.length=0;pages.length=0;
   assert.equal(await stage('teacher-next-normal'),'rearmed');
  }else{
   assert.notEqual(prior[0].receipt.receiptId,receipts[0].receipt.receiptId);
   assert.deepEqual(await Promise.all(clients.map((c,i)=>c.getSettlement({attemptId:priorAttempts[i]}))),prior);
  }
 }
 assert.deepEqual(requests,[0,0]);assert.deepEqual(started,[2,2]);assert.deepEqual(errors,[]);
 console.log('SAME_HOST_TWO_TEACHER_BROWSER_MATCHES_PASS',game);
}finally{for(const c of contexts)await c.close();await browser.close()}

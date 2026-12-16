import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const [phoneBase,base,game,n1,n2,feeArg,faultArg,teacherArg]=process.argv.slice(2);const fault=faultArg==='true',teacher=teacherArg==='true';const fee=Number(feeArg);assert.ok(fee===0||fee===3);const hockey=game==='hockey';const numbers=JSON.parse(n1);const seats=numbers.length;assert.ok(seats===4||seats===22);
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
const headers=i=>({'Content-Type':'application/json','X-Fixture-Browser':String(i)});
const clients=Array.from({length:seats},(_,i)=>createPhoneClient({extraScopedGames:true,transport:async(op,q)=>{const r=await fetch(phoneBase+'/candidate/v1/'+op,{method:'POST',headers:headers(i),body:JSON.stringify(q)});if(!r.ok)throw Error('HTTP '+r.status);return r.json()}}));
async function stage(op,id=''){const r=await fetch(phoneBase+'/__fixture/stage',{method:'POST',headers:{'Content-Type':'application/json','X-Fixture-Driver':'test-only'},body:JSON.stringify({op,id})});assert.ok(r.ok);return (await r.json()).state}
const contexts=[],pages=[],errors=[],requests=Array(seats).fill(0),started=Array(seats).fill(0),tokens=[],attempts=[];
async function openPages(roomId,suffix){
 for(let i=0;i<seats;i++){
  if(i%3===0)assert.equal(await stage('paid-heartbeat'),'renewed');
  const selection={requestId:'consent'+suffix+i,gameId:game,mode:'friends',roomId};
  const c={game,number:numbers[i],name:'가상',selection,teacher};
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
 if(game==='stairs'){
  for(const p of pages){await p.getByRole('button',{name:'직진',exact:true}).waitFor();await p.getByRole('button',{name:'직진',exact:true}).click()}
  return;
 }
 const labels=await Promise.all(pages.map(p=>p.locator('.probe-game > p').textContent()));
 for(const role of ['반죽','굽기','포장','계산'])assert.equal(labels.filter(s=>s.includes(role)).length,1,'exact separate bakery role '+role);
 const maker=labels.findIndex(s=>s.includes('반죽')),server=labels.findIndex(s=>s.includes('포장')),baker=labels.findIndex(s=>s.includes('굽기'));
 await pages[maker].getByRole('button',{name:'팥 반죽',exact:true}).click();
 await pages[baker].getByRole('button',{name:'1번 틀',exact:true}).waitFor();
 await poll(()=>pages[server].locator('.probe-field button').count().then(n=>n>0),'service order controls',30000,100);
}
try{
 assert.ok(!teacher&&!fault);
 for(const c of clients){const v=await c.getContext();assert.equal(v.quotes.find(q=>q.gameId===game&&q.mode==='friends')?.coins,fee);assert.equal(v.coinBalance,40)}
 const room=(await clients[0].createRoom({requestId:'create',gameId:game,capacity:seats})).room,roomId=room.roomId;let rev=1;
 for(let i=1;i<seats;i++){if(i%3===0)assert.equal(await stage('paid-heartbeat'),'renewed');await clients[i].joinRoom({requestId:'join'+i,roomId,expectedRevision:rev++})}
 for(let i=0;i<seats;i++){if(i%3===0)assert.equal(await stage('paid-heartbeat'),'renewed');await clients[i].ready({requestId:'r'+i,roomId,expectedRevision:rev++,ready:true})}
 assert.equal(rev,2*seats);
 assert.equal(await stage('freeze',roomId),'frozen');
 const before=await Promise.all(clients.map(c=>c.getRoomPreparation({roomId})));assert.ok(before.every(v=>v.state==='ready'));
 const beforeViews=await Promise.all(clients.map(c=>c.listRooms({gameId:game,scope:'class'})));
 assert.equal(beforeViews[0].rooms[0].owner,true);assert.deepEqual(beforeViews[0].rooms[0].members.map(x=>x.number),numbers);
 assert.equal(await stage('restart'),'restored');
 assert.deepEqual(await Promise.all(clients.map(c=>c.getRoomPreparation({roomId}))),before);
 assert.deepEqual(await Promise.all(clients.map(c=>c.listRooms({gameId:game,scope:'class'}))),beforeViews);
 await openPages(roomId,'scale');assert.equal(new Set(attempts).size,seats);assert.equal(new Set(tokens).size,seats);assert.deepEqual(attempts,before.map(v=>v.attemptId));
 for(let i=0;i<seats;i++){await pages[i].evaluate(()=>test.ready());if(i===0)assert.equal(await stage('start'),'pending');}
 assert.equal(await stage('start'),'pending');
 assert.equal(await stage('charge-restart'),'restored');
 for(const p of pages){await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'authorizing');assert.equal(await p.locator('.hoja-game-viewport').count(),0)}
 assert.equal(await stage('start'),'started');
 await new Promise(r=>setTimeout(r,800));
 await Promise.all(pages.map(async(p,i)=>{
  assert.equal(await p.locator('.hoja-game-viewport').count(),0);await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'starting');await p.evaluate(()=>test.launch());await poll(()=>p.evaluate(()=>test.snapshot().lobby.playing),'live view');await p.evaluate(()=>test.playing());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'playing');await p.locator('.probe-game').waitFor();assert.ok(!(await p.evaluate(()=>test.journal())).includes(tokens[i]));
 }));
 assert.deepEqual(requests,Array(seats).fill(1));assert.deepEqual(started,Array(seats).fill(1));await assertControls();
 console.log('ALL_PAID_BROWSER_INPUT_READY',game,seats,fee);
 await poll(async()=>{const x=await stage('finish');if(x==='result-ready')return true;assert.equal(x,'pending');return false},'actual scale paid result',155000,500);
 for(const p of pages){await p.evaluate(()=>test.pollHostEnd());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'settling');await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'settling')}
 assert.equal(await stage('finish-terminal-restart'),'settled');
 const receipts=await Promise.all(clients.map((c,i)=>c.getSettlement({attemptId:attempts[i]})));
 assert.ok(receipts.every((v,i)=>v.state==='terminal'&&v.receipt.status==='settled'&&v.receipt.attemptId===attempts[i]&&v.receipt.matchId==='match1'));
 assert.equal(new Set(receipts.map(v=>v.receipt.receiptId)).size,1);
 await Promise.all(pages.map(async p=>{await p.evaluate(()=>test.reconcile());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'result');assert.equal(await p.locator('.hoja-game-viewport').count(),0);await p.evaluate(()=>test.returnCenter());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'center')}));
 assert.equal((await clients[0].listRooms({gameId:game,scope:'class'})).rooms.length,0);assert.equal((await clients[0].createRoom({requestId:'next',gameId:game,capacity:seats})).room.state,'open');assert.deepEqual(errors,[]);
 console.log('ALL_PAID_BROWSER_TERMINAL_RETURN_PASS',game,seats,fee);
}finally{for(const c of contexts)await c.close();await browser.close()}

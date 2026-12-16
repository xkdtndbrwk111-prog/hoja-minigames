// Real loopback Go host + two Chromium seats, PhoneClient authorization
// fixture. No production endpoints or real ledger. Delay launch grant until
// actual host is playing to exercise the previously deadlocked ordering.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const bin=process.env.HOCKEY_HOST_BIN;if(!bin)throw Error('missing host');
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
async function poll(fn,label,ms=20000){const end=Date.now()+ms;while(Date.now()<end){const x=await fn();if(x)return x;await new Promise(r=>setTimeout(r,50))}throw Error('timeout '+label)}
const names=['phone-client.mjs','phone-launch-bridge.mjs','phone-admission-review.mjs','launch-driver.mjs','launch-contract.mjs','scoped-lobby-gate.mjs'];
const files=Object.fromEntries(await Promise.all(names.map(async n=>[n,await readFile(new URL('./'+n,import.meta.url),'utf8')])));
const html='<meta charset="utf-8"><link rel="stylesheet" href="/multiplayer/platform/character-picker.css"><link rel="stylesheet" href="/multiplayer/platform/hud.css"><link rel="stylesheet" href="/multiplayer/advanced/bubble-match.css"><link rel="stylesheet" href="/multiplayer/realtime-probe/match.css"><main id="scene"></main><script type="module" src="/__gc/page.mjs"></script>';
const pageSource=`
import {createPhoneClient,createPhoneClock} from './phone-client.mjs';
import {createPhoneLaunchBridge} from './phone-launch-bridge.mjs';
import {createLaunchDriver} from './launch-driver.mjs';
import {createAdmissionReview} from './phone-admission-review.mjs';
import {openScopedLobby} from './scoped-lobby-gate.mjs';
const c=await fetch('/__gc/config').then(r=>r.json());
const adapter=c.game==='bubble'?(await import('/multiplayer/advanced/bubble-adapter.mjs')).bubbleAdapter:(await import('/multiplayer/hockey-student/hockey-adapter.mjs')).hockeyAdapter;
const clock=createPhoneClock(()=>performance.now());let saved=null,lobby;
const driver=createLaunchDriver({journal:{load:()=>saved,save:x=>{saved=structuredClone(x)}},clock:clock.now});
const phone=createPhoneClient({transport:async(op,q)=>{const r=await fetch('/__gc/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(q)});if(!r.ok)throw Error('fixture');return r.json()}});
const bridge=createPhoneLaunchBridge({phone,driver,clock,monotonic:()=>performance.now()});
let barrier=false;
const review=createAdmissionReview({phone,bridge,driver,now:clock.now,openLobby:({admission})=>lobby=openScopedLobby({host:document.querySelector('#scene'),adapter,connect:'ws://'+location.host+'/match',admission,identity:()=>({number:c.number,name:c.name})}),verifyHostBarrier:async x=>({...x,ready:barrier})});
window.test={prepare:()=>review.prepare(c.selection),snapshot:()=>({...review.snapshot(),lobby:lobby?.snapshot()}),ready:()=>review.ready(),reconcile:()=>review.reconcile(),launch:()=>review.launch(),barrier:()=>{barrier=true},playing:()=>review.playing({attemptId:c.selection.attemptId,grantId:c.grantId}),dispose:()=>review.dispose(),journal:()=>JSON.stringify(saved)};
`;
async function run(game){
 const hockey=game==='hockey',dir=await mkdtemp(join(tmpdir(),'hoja-prestart-')),contexts=[],errors=[];
 const host=spawn(bin,[hockey?'serve-hockey-class':'serve'],{env:{...process.env,HOJA_HOST_GAME:hockey?'air-hockey':'puzzle-bubble',HOJA_HOST_SEATS:'2',HOJA_HOST_DURATION_MS:'30000',HOJA_HOCKEY_CLASS_LOOPBACK:'1',HOJA_HOCKEY_EMBEDDED_STUDENT_CANDIDATE:'1',HOJA_HOCKEY_LOOPBACK_CANDIDATE:'1',HOJA_RESULT_DIR:dir,HOJA_STUDENT_BIND:'',HOJA_POOL_CONFIG:'',HOJA_CONTROL_CONFIG:''},stdio:['ignore','pipe','pipe']});
 let stdout='',stderr='';host.stdout.on('data',d=>stdout+=d);host.stderr.on('data',d=>stderr+=d);
 try{
 const m=await poll(()=>{if(host.exitCode!==null)throw Error(stderr);return stdout.match(/GO_(?:HOCKEY_CLASS|HOST)_READY ([^ ]+) ([a-f0-9]+)\n/)},'host');
 const base='http://'+m[1],admin=m[2];
 const post=async(path,data={},auth=false)=>{const r=await fetch(base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+admin}:{})},body:JSON.stringify(data)});if(!r.ok)throw Error(path+' '+r.status);return r.json()};
 let inv=await post('admin/invitations',{},true);
 if(!hockey){await post('admin/setup',{sessionId:inv.sessionId,gameId:'puzzle-bubble',mode:'individual',durationMs:30000,expected:2,classes:[{label:'가상',capacity:2}]},true);inv=await post('admin/invitations',{},true)}
 const matchId='fixture-match',warningAt=Date.now()+240000,stopAt=warningAt+30000,seat=[],pages=[];let release=false;
 for(let i=0;i<2;i++){
  const number=i+1,name='가상'+number,ad=await post('join',{entryToken:inv.classes[0].entryToken,number,name}),attemptId='attempt-'+i,grantId='grant-'+i;
  const selection={requestId:'request-'+i,attemptId,gameId:game,mode:'friends',roomId:'fixture-room'};
  seat.push({ad,selection,number,name,grantId,requests:0,started:0});
  const ctx=await browser.newContext({viewport:{width:1024,height:768}});contexts.push(ctx);const p=await ctx.newPage();pages.push(p);p.on('pageerror',e=>errors.push(e.message));
  await p.route(base+'/__gc/**',async route=>{
   const k=new URL(route.request().url()).pathname.split('/').at(-1),s=seat[i];
   if(k==='index.html')return route.fulfill({contentType:'text/html',body:html});
   if(k==='page.mjs'||Object.hasOwn(files,k))return route.fulfill({contentType:'text/javascript',body:k==='page.mjs'?pageSource:files[k]});
   const ready={version:1,state:'ready',attemptId,admissionId:String(i+1).repeat(48),matchId,gameId:hockey?'air-hockey':'puzzle-bubble',expiresAt:warningAt};
   let v;
   if(k==='config')v={game,number,name,selection,grantId};
   else if(k==='getContext')v={version:1,self:{number,displayName:name},coinBalance:40,available:true,reason:null,policyRevision:'fixture',serverNowMs:Date.now(),warningAt,stopAt,quotes:[{gameId:game,mode:'friends',coins:3}]};
   else if(k==='getAdmissionPreparation')v=ready;
   else if(k==='admission')v={version:1,state:'ready',attemptId,admissionId:ready.admissionId,matchId,sessionId:ad.sessionId,playerToken:ad.playerToken};
   else if(k==='requestStart'){s.requests++;v={state:'pending',attemptId}}
   else if(k==='getAttempt')v=release?{state:'granted',grant:{attemptId,gameId:game,mode:'friends',grantId,matchId,startBy:warningAt-1000,warningAt,stopAt,payment:'committed'}}:{state:'pending',attemptId};
   else if(k==='started'){s.started++;v={ok:true}}
   else throw Error('unexpected fixture route '+k);
   return route.fulfill({json:v});
  });
  await p.goto(base+'/__gc/index.html');await p.waitForFunction(()=>!!window.test);await p.evaluate(()=>test.prepare());
  await p.locator('[data-character=HOJA]').click();await poll(()=>p.locator('.picker-status').textContent().then(s=>s.includes('현재 선택:')&&!s.includes('랜덤')),'choice ack');
  assert.equal(await p.locator('.hoja-game-viewport').count(),0);
 }
 for(const p of pages){assert.equal((await p.evaluate(()=>test.snapshot())).lobby.connected,true);await p.evaluate(()=>test.ready());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'authorizing')}
 assert.deepEqual(seat.map(s=>s.requests),[1,1]);await post('admin/prepare',{delayMs:500},true);
 // Actual host starts, but no grant has arrived. No engine/canvas allowed.
 await new Promise(r=>setTimeout(r,1500));
 for(const p of pages){assert.equal(await p.locator('.hoja-game-viewport').count(),0);assert.equal((await p.evaluate(()=>test.snapshot())).phase,'authorizing')}
 release=true;
 for(const p of pages){await p.evaluate(()=>test.reconcile());await p.evaluate(()=>test.launch());assert.equal(await p.locator('.hoja-game-viewport').count(),0);await p.evaluate(()=>test.barrier());await p.evaluate(()=>test.launch());await poll(()=>p.evaluate(()=>test.snapshot().lobby.playing),'live view');await p.evaluate(()=>test.playing());assert.equal((await p.evaluate(()=>test.snapshot())).phase,'playing');await p.locator(hockey?'canvas[aria-label="에어하키 경기장"]':'.bubble-match-canvas').waitFor();assert.ok(!(await p.evaluate(()=>test.journal())).includes(seat[pages.indexOf(p)].ad.playerToken))}
 assert.deepEqual(seat.map(s=>s.started),[1,1]);for(const p of pages){await p.evaluate(()=>test.dispose());assert.equal(await p.locator('.hoja-game-viewport').count(),0)}
 assert.deepEqual(errors,[]);console.log('PHONE_PRESTART_REAL_HOST_PASS '+game+' two Chromium seats, original picker, live view buffered before grant, barrier, actual renderer, cleanup');
 }finally{for(const c of contexts)await c.close();if(host.exitCode===null){const stopped=new Promise(r=>host.once('exit',r));host.kill();await stopped}await rm(dir,{recursive:true,force:true})}
}
try{for(const game of ['bubble','hockey'])await run(game)}finally{await browser.close()}

// Isolated loopback integration; no APK, real roster, real ledger or production routes.
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const bin=process.env.HOCKEY_HOST_BIN;if(!bin)throw Error('set HOCKEY_HOST_BIN');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function poll(fn,label,ms=20000){const deadline=Date.now()+ms;while(Date.now()<deadline){const v=await fn();if(v)return v;await sleep(50)}throw Error('timeout '+label)}
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const v05=process.argv.includes('--v05');
const files={'review.html':'./review.html','review.css':'./review.css','review.mjs':'./review.mjs','launch-driver.mjs':'../launch-driver.mjs','launch-contract.mjs':'../launch-contract.mjs',...(v05?{'review-v05.html':'./review-v05.html','review-v05.mjs':'./review-v05.mjs','center-v05.css':'./center-v05.css','engine-v05.css':'./engine-v05.css'}:{})};
const source=Object.fromEntries(await Promise.all(Object.entries(files).map(async([k,p])=>[k,await readFile(new URL(p,import.meta.url),'utf8')])));
async function run(game,scenario='normal'){
 const hockey=game==='hockey',dir=await mkdtemp(join(tmpdir(),'hoja-center-link-')),contexts=[],errors=[];
 const host=spawn(bin,[hockey?'serve-hockey-class':'serve'],{env:{...process.env,HOJA_HOST_GAME:hockey?'air-hockey':'puzzle-bubble',HOJA_HOST_SEATS:'2',HOJA_HOST_DURATION_MS:'10000',HOJA_HOCKEY_CLASS_LOOPBACK:'1',HOJA_HOCKEY_EMBEDDED_STUDENT_CANDIDATE:'1',HOJA_HOCKEY_LOOPBACK_CANDIDATE:'1',HOJA_RESULT_DIR:dir,HOJA_STUDENT_BIND:'',HOJA_POOL_CONFIG:'',HOJA_CONTROL_CONFIG:''},stdio:['ignore','pipe','pipe']});
 let stdout='',stderr='',dead=false;host.once('exit',()=>{dead=true});host.stdout.on('data',d=>stdout+=d);host.stderr.on('data',d=>stderr+=d);
 try{
 const m=await poll(()=>{if(dead||host.exitCode!==null)throw Error(stderr);return stdout.match(/GO_(?:HOCKEY_CLASS|HOST)_READY ([^ ]+) ([a-f0-9]+)\n/)},'host');
 const base='http://'+m[1],admin=m[2];
 async function killHost(){if(dead)return;const exit=new Promise(r=>host.once('exit',r));host.kill('SIGKILL');await exit;assert.equal(dead,true)}
 async function post(path,data={},auth=false){const r=await fetch(base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+admin}:{})},body:JSON.stringify(data),signal:AbortSignal.timeout(6000)});const j=await r.json();if(!r.ok)throw Error(path+' '+JSON.stringify(j));return j}
 let invitations=await post('admin/invitations',{},true);
 if(v05&&!hockey){await post('admin/setup',{sessionId:invitations.sessionId,gameId:'puzzle-bubble',mode:'individual',durationMs:scenario==='deadline'?90000:10000,expected:2,classes:[{label:'가상 5학년 2반',capacity:2}]},true);invitations=await post('admin/invitations',{},true)}
 const inv=invitations.classes;
 const seats=[{balance:50,number:1},{balance:50,number:2}],pages=[];
 let startCount=0,chargeCount=0,record=null,ackPromise=null,preparePromise=null,chargePromise=null,refundCount=0,settleCalls=0,deadAt=null;
 const recordFor=async session=>poll(async()=>{const rows=(await post('admin/results',{},true)).results;return rows.find(r=>r.sessionId===session)},'durable result '+game,180000);
 async function fixtureRoute(i,kind,data){
  const s=seats[i];
  if(kind==='config')return {fixture:true,game,seat:i,recoverMs:2000,omitEndSignal:scenario==='missing-end'};
  if(kind==='admit'){
   assert.equal(data.game,game);assert.ok(!s.attempt);
   s.attempt=data.attemptId;
   s.admission=await post('join',{entryToken:inv[hockey||v05?0:i].entryToken,number:hockey||v05?i+1:1,name:i?'가상나':'가상가'});
   return s.admission;
  }
  assert.equal(data.attemptId,s.attempt);
  if(kind==='ready'){
   assert.ok(s.admission&&!s.ready);assert.ok(['HOJA','SUMAKSAE','NAHANSANG','random'].includes(data.choice));
   s.ready=true;
   if(seats.every(x=>x.ready)&&!chargePromise){chargePromise=Promise.resolve().then(()=>{for(const x of seats){x.balance-=5;chargeCount++}})}
   await poll(()=>!!chargePromise,'both ready');await chargePromise;
   return {grantId:'grant-'+i,matchId:s.admission.sessionId,balance:s.balance,startMs:scenario==='deadline'?4000:15000,warningMs:scenario==='deadline'?5000:240000};
  }
  assert.equal(data.matchId,s.admission.sessionId);
  if(kind==='armed'){
   assert.ok(s.ready&&s.balance===45);s.armed=true;
   if(seats.every(x=>x.armed)&&!preparePromise){if(scenario==='start-loss'){preparePromise=killHost().then(()=>{deadAt=Date.now()})}else{startCount++;preparePromise=post('admin/prepare',{delayMs:600},true)}}
   await poll(()=>!!preparePromise,'both armed');await preparePromise;return {ok:true};
  }
  if(kind==='status'){
   if(dead)return {hostDead:true,result:null};let rows;try{rows=(await post('admin/results',{},true)).results}catch{return {hostDead:dead,result:null}}const found=rows.find(r=>r.sessionId===s.admission.sessionId);if(!found)return {hostDead:false,result:null};record=found;assert.equal(found.gameId,hockey?'air-hockey':'puzzle-bubble');assert.ok(found.digest&&found.resultId);s.result=found;return {hostDead:false,result:{matchId:found.sessionId,reason:found.result?.decision==='pending'?'server-fault':'normal'}};
  }
  if(kind==='result'){
   assert.equal(startCount,1);record=await recordFor(s.admission.sessionId);
   assert.equal(record.gameId,hockey?'air-hockey':'puzzle-bubble');assert.ok(record.digest&&record.resultId);
   const reason=record.result?.decision==='pending'?'server-fault':'normal';
   s.result=record;return {matchId:record.sessionId,reason};
  }
  if(kind==='settle'){
   settleCalls++;s.settleReason=data.reason;
   if(s.receipt)return s.receipt;
   // Test-only coordinator: never infer a refund solely from a client report.
   // For killed hosts, verify process exit and absence of the persisted result in its actual directory.
   if(!s.result&&!dead){let rows;try{rows=(await post('admin/results',{},true)).results}catch{return {pending:true}}const found=rows.find(r=>r.sessionId===s.admission.sessionId);if(found){record=found;s.result=found}}
   if(s.result){
    const refund=s.result.result?.decision==='pending';if(refund){s.balance+=5;refundCount++}s.receipt={receiptId:s.result.resultId,status:refund?'refunded':'settled',balance:s.balance};
    if(seats.every(x=>x.receipt)&&!ackPromise)ackPromise=post('admin/results/ack',{resultId:s.result.resultId,digest:s.result.digest},true);
    return s.receipt;
   }
   if(!dead||deadAt===null||Date.now()-deadAt<1500||!['server-fault','start-failure','time-limit'].includes(data.reason))return {pending:true};
   assert.ok(!(await readdir(dir)).some(n=>n===s.admission.sessionId+'-1.json'),'durable result exists; no blind refund');
   // Scheduled-stop refund is a fixture value only, not a product decision.
   if(!s.receipt){s.balance+=5;refundCount++;s.receipt={receiptId:'fixture-refund-'+i,status:'refunded',balance:s.balance}}
   return s.receipt;
  }
  throw Error('unknown fixture route');
 }
 for(let i=0;i<2;i++){
  const ctx=await browser.newContext({viewport:{width:1024,height:768},hasTouch:false});contexts.push(ctx);const page=await ctx.newPage();pages.push(page);
  page.on('pageerror',e=>errors.push('PAGEERROR '+e.message));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push('HTTPERROR '+r.status()+' '+r.url())});
  await page.route(base+'/__gc/**',async route=>{
   const kind=new URL(route.request().url()).pathname.split('/').at(-1);
   if(Object.hasOwn(source,kind))return route.fulfill({status:200,contentType:kind.endsWith('.html')?'text/html':kind.endsWith('.css')?'text/css':'text/javascript',body:source[kind],headers:{'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws://"+m[1]+"; media-src 'self' data: blob:"}});
   try{const data=route.request().method()==='POST'?route.request().postDataJSON():{};return route.fulfill({json:await fixtureRoute(i,kind,data)})}
   catch(e){errors.push('FIXTURE '+e.message);return route.fulfill({status:400,json:{error:e.message}})}
  });
  await page.goto(base+'/__gc/'+(v05?'review-v05.html':'review.html'));
 if(v05){const card=page.locator('[data-game="'+game+'"]');await card.waitFor({state:'visible'});assert.equal(await page.locator('[data-game="'+(hockey?'bubble':'hockey')+'"]').isVisible(),false);assert.equal(await page.locator('#joinRoom').isDisabled(),true);await card.click();assert.equal(await page.locator('#joinRoom').isDisabled(),true);await page.locator('#roomList .room-row').click();await page.locator('#joinRoom').click();}
 else await page.getByRole('button',{name:hockey?'에어하키':'퍼즐버블',exact:true}).click();
  await page.waitForSelector('[data-character=HOJA]');const character=i?'SUMAKSAE':'HOJA';await page.click('[data-character='+character+']');
  await poll(()=>page.locator('.picker-status').textContent().then(s=>s.includes('현재 선택:')&&!s.includes('랜덤')),'character ACK');
 }
 assert.deepEqual(seats.map(x=>x.balance),[50,50]);assert.equal(chargeCount,0);
 await Promise.all(pages.map(p=>p.getByRole('button',{name:'준비 완료',exact:true}).click()));
 if(scenario!=='start-loss')for(const p of pages)await poll(()=>p.evaluate(()=>document.body.dataset.phase==='playing'),'playing');
 assert.equal(startCount,scenario==='start-loss'?0:1);assert.equal(chargeCount,2);assert.deepEqual(seats.map(x=>x.balance),[45,45]);
 const x=pages[0];if(scenario==='host-kill'){await killHost();deadAt=Date.now();for(const p of pages)await poll(()=>p.evaluate(()=>['recovering','settling'].includes(document.body.dataset.phase)),'loss detected');}
 else if(scenario==='deadline'){for(const p of pages)await p.locator('#recessWarning').waitFor({state:'visible',timeout:10000});const warned=Date.now();for(const p of pages)await poll(()=>p.evaluate(()=>document.body.dataset.phase==='settling'),'deadline',38000);assert.ok(Date.now()-warned>=28500,'early shutdown');for(const p of pages)assert.equal(await p.locator('.hoja-game-viewport').count(),0);assert.ok(seats.every(s=>!s.receipt),'no client-only settlement');await killHost();deadAt=Date.now();}
 else if(scenario==='start-loss'){}
 else if(hockey){const canvas=x.locator('canvas[aria-label="에어하키 경기장"]');await canvas.waitFor();const b=await canvas.boundingBox();await x.mouse.move(b.x+b.width*.2,b.y+b.height*.3);await sleep(300);assert.ok(Number(await canvas.getAttribute('data-tick'))>0)}
 else{const c=x.locator('.bubble-match-canvas');await c.focus();await x.keyboard.press('ArrowRight');await x.keyboard.press('ArrowUp')}
 for(const p of pages)await poll(()=>p.evaluate(()=>document.body.dataset.phase==='result'),'result '+game,180000);
 assert.ok(seats.every(x=>x.receipt));
 if(['host-kill','start-loss','deadline'].includes(scenario)){assert.equal(refundCount,2);assert.deepEqual(seats.map(x=>x.balance),[50,50]);assert.ok(settleCalls>=2);for(let i=0;i<2;i++){const s=seats[i],before=s.balance;const again=await fixtureRoute(i,'settle',{attemptId:s.attempt,matchId:s.admission.sessionId,reason:s.settleReason});assert.equal(again.receiptId,s.receipt.receiptId);assert.equal(s.balance,before)}assert.equal(refundCount,2)}
 else{assert.ok(record);await ackPromise;assert.ok((await post('admin/results',{},true)).results.find(x=>x.resultId===record.resultId).acked);assert.deepEqual(seats.map(x=>x.balance),[45,45])}
 for(const p of pages){await p.getByRole('button',{name:'게임센터로 돌아가기',exact:true}).click();await poll(()=>p.evaluate(()=>document.body.dataset.phase==='center'),'return');assert.equal(await p.locator('#scene').evaluate(e=>e.childElementCount),0);assert.equal(await p.locator('#error').textContent(),'');if(v05){assert.equal(await p.locator('#joinRoom').isDisabled(),true);assert.equal(await p.locator('#centerStyle').evaluate(e=>e.disabled),false);assert.equal(await p.locator('#balance').textContent(),seats[pages.indexOf(p)].balance+' 코인')}}
 assert.equal(startCount,scenario==='start-loss'?0:1);assert.equal(chargeCount,2);assert.ok(!errors.length,errors.join('\n'));
 console.log('GAME_CENTER_RESILIENCE_PASS '+scenario+' '+game+' selection, original picker, actual Go host, durable result ACK, fixture settlement, return '+JSON.stringify(seats.map(x=>x.receipt.status)));
 }finally{for(const c of contexts)await c.close();if(!dead&&host.exitCode===null){const stopped=new Promise(r=>host.once('exit',r));host.kill();await stopped}await rm(dir,{recursive:true,force:true})}
}
try{for(const [game,scenario] of [['bubble','missing-end'],['bubble','host-kill'],['hockey','host-kill'],['bubble','start-loss'],['bubble','deadline'],['hockey','normal']])await run(game,scenario)}finally{await browser.close()}

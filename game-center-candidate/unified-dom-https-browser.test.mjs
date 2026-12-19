import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const [base,scenario]=process.argv.slice(2),fee=scenario==='zero'?0:3;
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const ctx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1280,height:800},hasTouch:true}),p=await ctx.newPage(),errors=[],ownerErrors=[],originalRequests=[],expectedRequests=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('request',r=>{const m=new URL(r.url()).pathname.match(/^\/original-([a-z]+)\.html$/);if(m)originalRequests.push(m[1])});
 await p.goto(base+'/lab');await p.waitForFunction(()=>!!window.lab);
 const s=()=>p.evaluate(()=>lab.snapshot());
 assert.equal(await p.locator('#balance').textContent(),'40 코인');
 assert.equal((await s()).frames,0);assert.deepEqual(originalRequests,[]);
 let count=0;const receipts=new Set();
 for(const game of ['stairs','shop','bubble','hockey','dance']){
 count++;
 await p.getByRole('button',{name:'혼자 하기',exact:true}).click();
 const card=p.locator('[data-game='+game+']');
 if(!await card.isVisible()){const tabs=p.locator('#categoryTabs button');for(let i=0;i<await tabs.count();i++){await tabs.nth(i).click();if(await card.isVisible())break}}
 assert.ok(await card.isVisible(),'game category missing: '+game);await card.click();
 assert.ok((await p.locator('#price').textContent()).includes(fee+'코인'));
 await p.locator('#soloStart:enabled').click();await p.locator('#consent:enabled').waitFor();assert.equal((await s()).phase,'preparing');assert.equal((await s()).mounts,count-1);
 assert.equal((await s()).frames,0);assert.deepEqual(originalRequests,expectedRequests);
 if(scenario==='paid'&&count===1){
  // A failed selected-engine HTTP load must not debit or mount anything.
  await p.route('**/original-stairs.html',route=>route.fulfill({status:503,contentType:'text/html',body:'<html><body>unavailable</body></html>'}),{times:1});
  expectedRequests.push(game);ownerErrors.push('SOLO_ENGINE_LOAD');
  await p.locator('#consent').click();
  await p.waitForFunction(()=>{const v=lab.snapshot();return !v.busy&&v.errors.length===1});
  const failed=await s();assert.equal(failed.phase,'preparing');assert.equal(failed.frames,0);assert.equal(failed.loads,1);assert.equal(failed.removals,1);assert.equal(failed.mounts,0);assert.deepEqual(failed.errors,ownerErrors);assert.equal(await p.evaluate(()=>lab.balance()),40);assert.deepEqual(originalRequests,expectedRequests);
  console.log('SELECTED_ENGINE_LOAD_FAILURE_NO_CHARGE_PASS');
 }
 expectedRequests.push(game);
 await p.locator('#consent').click();await p.waitForFunction(()=>{const s=lab.snapshot();return !s.busy&&s.phase!=='preparing'}).catch(async e=>{throw Error('consent '+game+' '+JSON.stringify(await s())+' '+e.message)});assert.ok(['authorizing','starting','playing'].includes((await s()).phase),JSON.stringify(await s()));
 if(scenario==='lost-charge'&&count===1)assert.equal((await s()).phase,'authorizing');
 const prep=await s();assert.equal(prep.frames,1);assert.equal(prep.loadedGame,game);assert.equal(prep.mounts,count-1);assert.equal(prep.engine.on,false);assert.deepEqual(originalRequests,expectedRequests);
 for(let i=0;i<8&&(await s()).phase!=='playing';i++){await p.evaluate(()=>lab.pulse());await p.waitForFunction(()=>!lab.snapshot().busy);const v=await s();assert.deepEqual(v.errors,ownerErrors,'owner error '+JSON.stringify(v));}
 assert.equal((await s()).phase,'playing',JSON.stringify(await s()));assert.equal((await s()).mounts,count);assert.equal(await p.evaluate(()=>lab.balance()),40-count*fee);
 assert.equal((await s()).frames,1);assert.equal((await s()).loads,expectedRequests.length);assert.equal((await s()).removals,expectedRequests.length-1);
 const f=p.frameLocator('#soloFrame');await p.locator('#soloFrame').scrollIntoViewIfNeeded();
 if(game==='stairs'){
 await f.locator('#stCanvas:visible').waitFor();await p.waitForFunction(()=>lab.snapshot().engine.phase==='run');
 const canvas=f.locator('#stCanvas');await canvas.scrollIntoViewIfNeeded();
 const stairFrame=p.frames().find(frame=>new URL(frame.url()).pathname==='/original-stairs.html');assert.ok(stairFrame);
 const move=async turn=>{
  // Wait for the original 45ms same-button debounce, not a retry.
  // Consecutive levels can legitimately require the same button.
  await stairFrame.waitForFunction(turn=>{const v=window.__soloOriginalPort.inputTarget(turn);return v?.ready&&v.top==='stCanvas'},turn,{timeout:2000});
  const target=await canvas.evaluate((_,turn)=>window.__soloOriginalPort.inputTarget(turn),turn);
  assert.ok(target?.ready&&target.top==='stCanvas',JSON.stringify(target));
  await canvas.tap({position:{x:target.x,y:target.y},timeout:2000});
 };
 let v=await s();await move(v.engine.turn);await p.waitForFunction(()=>lab.snapshot().engine.score===1);
 await ctx.setOffline(true);await p.evaluate(()=>lab.disconnect());assert.equal((await s()).phase,'playing');v=await s();await move(v.engine.turn);await p.waitForFunction(()=>lab.snapshot().engine.score===2,{},{timeout:2000}).catch(async e=>{throw Error('STAIRS_SECOND_INPUT '+JSON.stringify(await s()),{cause:e})});
 v=await s();await move(!v.engine.turn);await p.waitForFunction(()=>lab.snapshot().phase==='settling');assert.equal((await s()).stops,count);

 }
 else if(game==="shop"){
await f.locator('#shCanvas:visible').waitFor();
 await p.waitForFunction(()=>lab.snapshot().engine.phase==='day',{},{timeout:10000});
 const canvas=f.locator('#shCanvas');await canvas.scrollIntoViewIfNeeded();
 // Resolve an actual visible canvas hit, not a viewport coordinate read before
 // the iframe has finished scrolling/layout. Locator.tap sends native touch,
 // includes the frame offset and checks event reception; no retries on a miss.
 const input=()=>canvas.evaluate(()=>window.__soloOriginalPort.inputTarget());
 const target=await input();assert.ok(target,'mold target');assert.equal(target.hit,target.key,JSON.stringify(target));assert.equal(target.top,'shCanvas',JSON.stringify(target));
 const trace=()=>canvas.evaluate(()=>window.__soloOriginalPort.inputTrace());
 try{
  await canvas.tap({position:{x:target.x,y:target.y},timeout:5000});
  await p.waitForFunction(()=>lab.snapshot().engine.active,{},{timeout:5000});
  const actual=await trace();assert.equal(actual.document.id,'shCanvas');assert.equal(actual.engine.allowed,true);assert.equal(actual.engine.hit,target.key);
  console.log('SHOP_NATIVE_TOUCH_PASS '+JSON.stringify({target,actual}));
 }catch(e){throw Error('SHOP_INPUT_FAILURE '+JSON.stringify({target,after:await input(),trace:await trace(),state:await s()}),{cause:e})}
 const t=(await s()).engine.time;await p.evaluate(()=>lab.retry());assert.equal((await s()).engine.phase,'day');assert.ok((await s()).engine.time>=t);
 await ctx.setOffline(true);await p.evaluate(()=>lab.disconnect());assert.equal((await s()).phase,'playing');await p.waitForFunction(t=>lab.snapshot().engine.time>t+.1,t);
 await p.evaluate(()=>lab.expire());assert.equal((await s()).phase,'settling');assert.equal((await s()).engine.on,false);assert.equal((await s()).stops,count);

 }
else if(game==="bubble"){
await f.locator('#bField0:visible').waitFor();
 await p.waitForFunction(()=>lab.snapshot().engine.phase==='playing',{},{timeout:10000});
 const b=await f.locator('#bField0').boundingBox();await p.touchscreen.tap(b.x+b.width*.5,b.y+b.height*.25);await p.waitForFunction(()=>lab.snapshot().engine.shot||lab.snapshot().engine.score>0);await p.waitForFunction(()=>!lab.snapshot().engine.shot);await f.locator('#bField0').focus();await p.keyboard.press('KeyW');await p.waitForFunction(()=>lab.snapshot().engine.shot);
 const t=(await s()).engine.time;await p.evaluate(()=>lab.retry());assert.equal((await s()).engine.phase,'playing');assert.ok((await s()).engine.time>=t);
 await ctx.setOffline(true);await p.evaluate(()=>lab.disconnect());assert.equal((await s()).phase,'playing');await p.waitForFunction(t=>lab.snapshot().engine.time>t+.1,t);
 await p.evaluate(()=>lab.expire());assert.equal((await s()).phase,'settling');assert.equal((await s()).engine.on,false);assert.equal((await s()).stops,count);

 }
else if(game==="hockey"){
await f.locator('#rink:visible').waitFor();
 await p.waitForFunction(()=>lab.snapshot().engine.phase==='playing',{},{timeout:10000});
 const b=await f.locator('#rink').boundingBox();const before=(await s()).engine.target;await p.touchscreen.tap(b.x+b.width*.30,b.y+b.height*.30);await p.waitForFunction(v=>Math.abs(lab.snapshot().engine.target-v)>2,before);
 const t=(await s()).engine.time;await p.evaluate(()=>lab.retry());assert.ok((await s()).engine.time>=t);
 await ctx.setOffline(true);await p.evaluate(()=>lab.disconnect());assert.equal((await s()).phase,'playing');await p.waitForFunction(t=>lab.snapshot().engine.time>t+.1,t);
 await p.evaluate(()=>lab.expire());assert.equal((await s()).phase,'settling');assert.equal((await s()).engine.on,false);assert.equal((await s()).stops,count);

 }
else if(game==="dance"){
 await f.locator('.da-song').first().tap();await p.waitForFunction(()=>lab.snapshot().engine.phase==='playing');for(let i=0;i<5&&(await s()).engine.score===0;i++){await p.waitForFunction(()=>{const n=lab.snapshot().engine.until;return n!==null&&n>=0&&n<.08});await f.locator('.da-key-a').tap()}assert.ok((await s()).engine.score>0);
 const t=(await s()).engine.time;await p.evaluate(()=>lab.retry());assert.equal((await s()).engine.phase,'playing');assert.ok((await s()).engine.time>=t);
 await ctx.setOffline(true);await p.evaluate(()=>lab.disconnect());assert.equal((await s()).phase,'playing');await p.waitForFunction(t=>lab.snapshot().engine.time>t+.1,t);
 await p.evaluate(()=>lab.expire());assert.equal((await s()).phase,'settling');assert.equal((await s()).engine.on,false);assert.equal((await s()).stops,count);

 }

 else throw Error('unknown game');
 assert.equal((await s()).stops,count);
 await p.waitForFunction(()=>lab.snapshot().frames===0,{},{timeout:2000});
 const stopped=await s();assert.equal(stopped.loadedGame,null);assert.equal(stopped.retiring,null);assert.equal(stopped.removals,expectedRequests.length);
 if(game==='stairs'){const retired=stopped.retirements.at(-1);assert.equal(retired.game,'stairs');console.log('STAIRS_TOUCH_RETIREMENT '+JSON.stringify(retired));}
 assert.deepEqual(originalRequests,expectedRequests);
 await ctx.setOffline(false);for(let i=0;i<5&&(await s()).phase!=='result';i++)await p.evaluate(()=>lab.pulse());
 await p.locator('#returnCenter:enabled').waitFor();const receipt=(await s()).receipt;assert.equal(receipt.status,'settled');
 const persisted=await p.evaluate(()=>lab.journalState());assert.ok(receipt.id);assert.equal(persisted.active.receipt.id,receipt.id);assert.ok(!receipts.has(receipt.id));receipts.add(receipt.id);
 if(count===5){
  // Result reload: a valid storage projection alone is not authority.
  const storageKey='hoja.gc.center.recovery.v1';
  const raw=await p.evaluate(key=>localStorage.getItem(key),storageKey);
  await p.route('**/candidate/v1/getSettlement',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({state:'pending',attemptId:persisted.active.attemptId})}),{times:1});
  await p.reload();await p.locator('#recoveryHold').waitFor();
  assert.equal(await p.evaluate(()=>!!window.lab),false);assert.equal(await p.locator('#returnCenter').count(),0);
  assert.equal(await p.evaluate(key=>localStorage.getItem(key),storageKey),raw);
  assert.deepEqual(originalRequests,expectedRequests);
  // Against the real authenticated endpoint, an altered receipt must fail.
  await p.evaluate(({key,raw})=>{const x=JSON.parse(raw);x.state.active.receipt.id='tampered-receipt';localStorage.setItem(key,JSON.stringify(x))},{key:storageKey,raw});
  await p.reload();await p.locator('#recoveryHold').waitFor();
  assert.equal(await p.evaluate(()=>!!window.lab),false);assert.equal(await p.locator('#returnCenter').count(),0);
  await p.evaluate(({key,raw})=>localStorage.setItem(key,raw),{key:storageKey,raw});
  const received=p.waitForResponse(r=>new URL(r.url()).pathname==='/candidate/v1/getSettlement'&&r.status()===200);
  await p.reload();await received;await p.waitForFunction(()=>!!window.lab);
  assert.equal((await s()).phase,'result');assert.deepEqual((await s()).receipt,receipt);
  assert.equal((await s()).mounts,0);assert.equal((await s()).frames,0);assert.deepEqual(originalRequests,expectedRequests);
  console.log('RELOADED_TERMINAL_RECEIPT_PASS '+scenario+' pending locked, tamper locked, actual server receipt verified, no reload of engine');
  ownerErrors.length=0;
 }
 await p.locator('#returnCenter').click();await p.waitForFunction(()=>{const s=lab.snapshot();return s.phase==='center'&&!s.busy});assert.equal(await p.locator('#balance').textContent(),(40-count*fee)+' 코인');assert.equal(await p.evaluate(()=>lab.balance()),40-count*fee);
 assert.equal((await s()).mounts,count===5?0:count);assert.equal((await s()).frames,0);assert.deepEqual((await s()).errors,ownerErrors);assert.deepEqual(errors,[]);assert.deepEqual(originalRequests,expectedRequests);
 console.log('SELECTED_ENGINE_LIFECYCLE_PASS '+game+' '+scenario+' zero before consent, exactly one inert prepared frame, one mount, zero after end');
 console.log('UNIFIED_DOM_HTTPS_PASS '+game+' '+scenario+' actual registered center DOM, visible consent, real original input/offline end, exact settlement and return');
 }
 assert.equal(receipts.size,5);console.log('MULTI_SOLO_SESSION_PASS');
 // Sixth attempt: paid/zero mount a live engine. lost-charge loses the
 // sixth reply after the actual server commits; it must never mount.
 await p.getByRole('button',{name:'혼자 하기',exact:true}).click();
 await p.locator('[data-game=stairs]').click();await p.locator('#soloStart:enabled').click();
 expectedRequests.push('stairs');await p.locator('#consent:enabled').click();
 await p.waitForFunction(()=>!lab.snapshot().busy&&lab.snapshot().phase!=='preparing');
 if(scenario==='lost-charge')assert.equal((await s()).phase,'authorizing');
 else{
  for(let i=0;i<8&&(await s()).phase!=='playing';i++)await p.evaluate(()=>lab.pulse());
  assert.equal((await s()).phase,'playing');assert.equal((await s()).mounts,1);
 }
 const before=await p.evaluate(()=>lab.journalState());assert.equal(await p.evaluate(()=>lab.balance()),40-6*fee);
 assert.deepEqual(originalRequests,expectedRequests);
 await p.reload();await p.waitForFunction(()=>!!window.lab);
 const restored=await p.evaluate(()=>lab.journalState());
 assert.equal(restored.phase,'settling');assert.equal(restored.active.attemptId,before.active.attemptId);assert.equal(restored.active.ended.reason,'unconfirmed');
 assert.deepEqual(restored.active.grant,before.active.grant);assert.deepEqual((await s()).errors,[]);
 for(let i=0;i<3;i++)await p.evaluate(()=>lab.pulse());
 assert.equal((await s()).phase,'settling');assert.equal((await s()).mounts,0);assert.equal((await s()).loads,0);assert.equal((await s()).frames,0);
 assert.equal(await p.locator('#returnCenter').isVisible(),false);assert.equal(await p.locator('#center').isVisible(),false);
 assert.equal(await p.evaluate(()=>lab.balance()),40-6*fee);assert.deepEqual(originalRequests,expectedRequests);assert.deepEqual((await s()).errors,[]);assert.deepEqual(errors,[]);
 console.log('RELOAD_PENDING_NO_RESTART_NO_RECHARGE_PASS '+scenario+' unresolved remains locked; no automatic refund');
 await ctx.close();
}finally{await browser.close()}

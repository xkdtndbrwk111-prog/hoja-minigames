import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const [base,scenario,game]=process.argv.slice(2);
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const ctx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1280,height:720},hasTouch:true,isMobile:true});
 const page=await ctx.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/lab#solo-original-lab');
 await page.waitForFunction(()=>!!window.__soloOriginalPort);
 await page.evaluate(async game=>{
  const {createLaunchDriver}=await import('/launch-driver.mjs');
  const {createSoloRuntime,createSoloDeadlineClock}=await import('/solo-runtime.mjs');
  const {createPhoneClient,createPhoneClock}=await import('/phone-client.mjs');
  const {createPhoneLaunchBridge}=await import('/phone-launch-bridge.mjs');
  const {createSameOriginPhoneTransport}=await import('/phone-https-transport.mjs');
  const phone=createPhoneClient({transport:createSameOriginPhoneTransport()});
  const mono=()=>performance.now(),clock=createPhoneClock(mono);
  let offset=0;const deadline=createSoloDeadlineClock({phoneNow:clock.now,wallNow:()=>Date.now()+offset});
  const {acquireSoloJournal}=await import("/solo-browser-journal.mjs");
  const journal=await acquireSoloJournal({scope:"a".repeat(64)});
  let mounts=0,stops=0,runtime;
  const driver=createLaunchDriver({journal,clock:deadline.now});
  const bridge=createPhoneLaunchBridge({phone,driver,clock,monotonic:mono});
  runtime=createSoloRuntime({driver,bridge,engine:{mount:o=>{mounts++;const x=window.__soloOriginalPort.mount({...o,tick:()=>runtime.tick(),onEnd:()=>runtime.end('normal')});return {stop:()=>{stops++;x.stop()}}}}});
  window.lab={select:()=>runtime.select({attemptId:'solo-actual-a1',gameId:game,mode:'solo',requestId:'solo-actual-r1'}),consent:()=>runtime.consent(),pulse:()=>runtime.pulse(),disconnect:()=>runtime.disconnect(),retry:()=>window.__soloOriginalPort.retry(),state:()=>({runtime:driver.snapshot().phase,engine:window.__soloOriginalPort.state(),mounts,stops,receipt:driver.snapshot().active?.receipt?.status??null}),balance:async()=> (await phone.getContext()).coinBalance,expire:()=>{offset+=100000;runtime.tick()},journalState:()=>journal.load()};
 },game);
 const state=()=>page.evaluate(()=>lab.state());
 const fee=scenario==='zero'?0:3;
 assert.equal((await state()).engine.on,false);
 await page.evaluate(()=>lab.select());
 await page.evaluate(()=>lab.consent());
 assert.equal((await state()).mounts,0);
 if(scenario==='lost-charge')assert.equal((await state()).runtime,'authorizing');
 for(let i=0;i<4&&(await state()).runtime!=='playing';i++)await page.evaluate(()=>lab.pulse());
 assert.equal((await state()).runtime,'playing');assert.equal((await state()).mounts,1);
 assert.equal(await page.evaluate(()=>lab.balance()),40-fee);
 const p=page;
 if(game==='stairs'){
 await p.waitForFunction(()=>lab.state().engine.phase==='run',{},{timeout:10000});
 const move=async(turn)=>{const b=await p.locator('#stCanvas').boundingBox();assert.ok(b);await p.touchscreen.tap(b.x+b.width*(turn?725:1195)/1920,b.y+b.height*.88)};
 let s=await state();await move(s.engine.turn);await p.waitForFunction(()=>lab.state().engine.score===1);
 await ctx.setOffline(true);await p.evaluate(()=>lab.disconnect());s=await state();assert.equal(s.runtime,'playing');
 await move(s.engine.turn);await p.waitForFunction(()=>lab.state().engine.score===2);
 s=await state();await move(!s.engine.turn);await p.waitForFunction(()=>lab.state().runtime==='settling');

 }
 else if(game==="shop"){
await p.locator('#shCanvas:visible').waitFor();
 await p.waitForFunction(()=>lab.state().engine.phase==='day',{},{timeout:10000});
 const pt=await p.evaluate(()=>lab.state().engine.point);assert.ok(pt,'mold target');const b=await p.locator('#shCanvas').boundingBox();await p.touchscreen.tap(b.x+b.width*pt[0],b.y+b.height*pt[1]);await p.waitForFunction(()=>lab.state().engine.active);
 const t=(await state()).engine.time;await p.evaluate(()=>lab.retry());assert.equal((await state()).engine.phase,'day');assert.ok((await state()).engine.time>=t);
 await ctx.setOffline(true);await p.evaluate(()=>lab.disconnect());assert.equal((await state()).runtime,'playing');await p.waitForFunction(t=>lab.state().engine.time>t+.1,t);
 await p.evaluate(()=>lab.expire());assert.equal((await state()).runtime,'settling');assert.equal((await state()).engine.on,false);assert.equal((await state()).stops,1);

 }
else if(game==="bubble"){
await p.locator('#bField0:visible').waitFor();
 await p.waitForFunction(()=>lab.state().engine.phase==='playing',{},{timeout:10000});
 const b=await p.locator('#bField0').boundingBox();await p.touchscreen.tap(b.x+b.width*.5,b.y+b.height*.25);await p.waitForFunction(()=>lab.state().engine.shot||lab.state().engine.score>0);await p.waitForFunction(()=>!lab.state().engine.shot);await p.keyboard.press('KeyW');await p.waitForFunction(()=>lab.state().engine.shot);
 const t=(await state()).engine.time;await p.evaluate(()=>lab.retry());assert.equal((await state()).engine.phase,'playing');assert.ok((await state()).engine.time>=t);
 await ctx.setOffline(true);await p.evaluate(()=>lab.disconnect());assert.equal((await state()).runtime,'playing');await p.waitForFunction(t=>lab.state().engine.time>t+.1,t);
 await p.evaluate(()=>lab.expire());assert.equal((await state()).runtime,'settling');assert.equal((await state()).engine.on,false);assert.equal((await state()).stops,1);

 }
else if(game==="hockey"){
await p.locator('#rink:visible').waitFor();
 await p.waitForFunction(()=>lab.state().engine.phase==='playing',{},{timeout:10000});
 const b=await p.locator('#rink').boundingBox();const before=(await state()).engine.target;await p.touchscreen.tap(b.x+b.width*.30,b.y+b.height*.30);await p.waitForFunction(v=>Math.abs(lab.state().engine.target-v)>2,before);
 const t=(await state()).engine.time;await p.evaluate(()=>lab.retry());assert.ok((await state()).engine.time>=t);
 await ctx.setOffline(true);await p.evaluate(()=>lab.disconnect());assert.equal((await state()).runtime,'playing');await p.waitForFunction(t=>lab.state().engine.time>t+.1,t);
 await p.evaluate(()=>lab.expire());assert.equal((await state()).runtime,'settling');assert.equal((await state()).engine.on,false);assert.equal((await state()).stops,1);

 }
else if(game==="dance"){
 await p.locator('.da-song').first().tap();await p.waitForFunction(()=>lab.state().engine.phase==='playing');for(let i=0;i<5&&(await state()).engine.score===0;i++){await p.waitForFunction(()=>{const n=lab.state().engine.until;return n!==null&&n>=0&&n<.08});await p.locator('.da-key-a').tap()}assert.ok((await state()).engine.score>0);
 const t=(await state()).engine.time;await p.evaluate(()=>lab.retry());assert.equal((await state()).engine.phase,'playing');assert.ok((await state()).engine.time>=t);
 await ctx.setOffline(true);await p.evaluate(()=>lab.disconnect());assert.equal((await state()).runtime,'playing');await p.waitForFunction(t=>lab.state().engine.time>t+.1,t);
 await p.evaluate(()=>lab.expire());assert.equal((await state()).runtime,'settling');assert.equal((await state()).engine.on,false);assert.equal((await state()).stops,1);

 }
 else throw Error('unknown game');
 assert.equal((await state()).stops,1);await page.evaluate(()=>lab.retry());assert.equal((await state()).engine.on,false);
 await ctx.setOffline(false);
 for(let i=0;i<4&&(await state()).runtime!=='result';i++)await page.evaluate(()=>lab.pulse());
 const s=await state();assert.equal(s.runtime,'result');assert.equal(s.receipt,'settled');assert.equal(s.mounts,1);assert.equal(s.stops,1);
 assert.equal(await page.evaluate(()=>lab.balance()),40-fee);assert.deepEqual(errors,[]);
 const persisted=await page.evaluate(()=>lab.journalState());assert.equal(persisted.phase,'result');assert.equal(persisted.active.receipt.status,'settled');assert.deepEqual(persisted.outbox,[]);
 await page.reload();await page.waitForFunction(()=>!!window.__soloOriginalPort);
 const restored=await page.evaluate(async()=>{const {acquireSoloJournal}=await import('/solo-browser-journal.mjs');const j=await acquireSoloJournal({scope:'a'.repeat(64)});try{return {state:j.load(),engine:window.__soloOriginalPort.state()}}finally{await j.close()}});
 assert.equal(restored.state.active.receipt.id,persisted.active.receipt.id);assert.equal(restored.state.phase,'result');assert.equal(restored.engine.on,false);
 console.log('SOLO_HTTPS_ORIGINAL_PASS '+game+' '+scenario);
 await ctx.close();
}finally{await browser.close()}

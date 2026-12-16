import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const [base,scenario]=process.argv.slice(2),fee=scenario==='zero'?0:3;
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const ctx=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1280,height:800},hasTouch:true}),p=await ctx.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base+'/lab');await p.waitForFunction(()=>!!window.lab);
 const s=()=>p.evaluate(()=>lab.snapshot());
 assert.equal(await p.locator('#balance').textContent(),'40 코인');
 let count=0;const receipts=new Set();
 for(const game of ['stairs','shop','bubble','hockey','dance']){
 count++;
 await p.getByRole('button',{name:'혼자 하기',exact:true}).click();
 const card=p.locator('[data-game='+game+']');
 if(!await card.isVisible()){const tabs=p.locator('#categoryTabs button');for(let i=0;i<await tabs.count();i++){await tabs.nth(i).click();if(await card.isVisible())break}}
 assert.ok(await card.isVisible(),'game category missing: '+game);await card.click();
 assert.ok((await p.locator('#price').textContent()).includes(fee+'코인'));
 await p.locator('#soloStart:enabled').click();await p.locator('#consent:enabled').waitFor();assert.equal((await s()).phase,'preparing');assert.equal((await s()).mounts,count-1);
 await p.locator('#consent').click();await p.waitForFunction(()=>{const s=lab.snapshot();return !s.busy&&s.phase!=='preparing'}).catch(async e=>{throw Error('consent '+game+' '+JSON.stringify(await s())+' '+e.message)});assert.ok(['authorizing','starting','playing'].includes((await s()).phase),JSON.stringify(await s()));
 if(scenario==='lost-charge'&&count===1)assert.equal((await s()).phase,'authorizing');
 for(let i=0;i<8&&(await s()).phase!=='playing';i++){await p.evaluate(()=>lab.pulse());await p.waitForFunction(()=>!lab.snapshot().busy);const v=await s();assert.deepEqual(v.errors,[],'owner error '+JSON.stringify(v));}
 assert.equal((await s()).phase,'playing',JSON.stringify(await s()));assert.equal((await s()).mounts,count);assert.equal(await p.evaluate(()=>lab.balance()),40-count*fee);
 const f=p.frameLocator('#soloFrame');await p.locator('#soloFrame').scrollIntoViewIfNeeded();
 if(game==='stairs'){
 await f.locator('#stCanvas:visible').waitFor();await p.waitForFunction(()=>lab.snapshot().engine.phase==='run');
 const move=async turn=>{const b=await f.locator('#stCanvas').boundingBox();await p.touchscreen.tap(b.x+b.width*(turn?725:1195)/1920,b.y+b.height*.88)};
 let v=await s();await move(v.engine.turn);await p.waitForFunction(()=>lab.snapshot().engine.score===1);
 await ctx.setOffline(true);await p.evaluate(()=>lab.disconnect());assert.equal((await s()).phase,'playing');v=await s();await move(v.engine.turn);await p.waitForFunction(()=>lab.snapshot().engine.score===2);
 v=await s();await move(!v.engine.turn);await p.waitForFunction(()=>lab.snapshot().phase==='settling');assert.equal((await s()).stops,count);

 }
 else if(game==="shop"){
await f.locator('#shCanvas:visible').waitFor();
 await p.waitForFunction(()=>lab.snapshot().engine.phase==='day',{},{timeout:10000});
 const pt=await p.evaluate(()=>lab.snapshot().engine.point);assert.ok(pt,'mold target');const b=await f.locator('#shCanvas').boundingBox();await p.touchscreen.tap(b.x+b.width*pt[0],b.y+b.height*pt[1]);await p.waitForFunction(()=>lab.snapshot().engine.active);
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
 await ctx.setOffline(false);for(let i=0;i<5&&(await s()).phase!=='result';i++)await p.evaluate(()=>lab.pulse());
 await p.locator('#returnCenter:enabled').waitFor();const receipt=(await s()).receipt;assert.equal(receipt.status,'settled');
 const persisted=await p.evaluate(()=>lab.journalState());assert.ok(receipt.id);assert.equal(persisted.active.receipt.id,receipt.id);assert.ok(!receipts.has(receipt.id));receipts.add(receipt.id);
 await p.locator('#returnCenter').click();await p.waitForFunction(()=>{const s=lab.snapshot();return s.phase==='center'&&!s.busy});assert.equal(await p.locator('#balance').textContent(),(40-count*fee)+' 코인');assert.equal(await p.evaluate(()=>lab.balance()),40-count*fee);
 assert.equal((await s()).mounts,count);assert.deepEqual((await s()).errors,[]);assert.deepEqual(errors,[]);
 console.log('UNIFIED_DOM_HTTPS_PASS '+game+' '+scenario+' actual registered center DOM, visible consent, real original input/offline end, exact settlement and return');
 }
 assert.equal(receipts.size,5);console.log('MULTI_SOLO_SESSION_PASS');
 await ctx.close();
}finally{await browser.close()}

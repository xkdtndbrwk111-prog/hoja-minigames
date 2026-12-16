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
 await p.getByRole('button',{name:'혼자 하기',exact:true}).click();
 await p.locator('[data-game=stairs]').click();
 assert.ok((await p.locator('#price').textContent()).includes(fee+'코인'));
 await p.locator('#soloStart:enabled').click();await p.locator('#consent:enabled').waitFor();assert.equal((await s()).phase,'preparing');assert.equal((await s()).mounts,0);
 await p.locator('#consent').click();await p.waitForFunction(()=>{const s=lab.snapshot();return !s.busy&&['authorizing','starting'].includes(s.phase)});
 if(scenario==='lost-charge')assert.equal((await s()).phase,'authorizing');
 for(let i=0;i<8&&(await s()).phase!=='playing';i++){await p.evaluate(()=>lab.pulse());await p.waitForFunction(()=>!lab.snapshot().busy);const v=await s();assert.deepEqual(v.errors,[],'owner error '+JSON.stringify(v));}
 assert.equal((await s()).phase,'playing',JSON.stringify(await s()));assert.equal((await s()).mounts,1);assert.equal(await p.evaluate(()=>lab.balance()),40-fee);
 const f=p.frameLocator('#soloFrame');await f.locator('#stCanvas:visible').waitFor();await p.waitForFunction(()=>lab.snapshot().engine.phase==='run');
 const move=async turn=>{const b=await f.locator('#stCanvas').boundingBox();await p.touchscreen.tap(b.x+b.width*(turn?725:1195)/1920,b.y+b.height*.88)};
 let v=await s();await move(v.engine.turn);await p.waitForFunction(()=>lab.snapshot().engine.score===1);
 await ctx.setOffline(true);await p.evaluate(()=>lab.disconnect());assert.equal((await s()).phase,'playing');v=await s();await move(v.engine.turn);await p.waitForFunction(()=>lab.snapshot().engine.score===2);
 v=await s();await move(!v.engine.turn);await p.waitForFunction(()=>lab.snapshot().phase==='settling');assert.equal((await s()).stops,1);
 await ctx.setOffline(false);for(let i=0;i<5&&(await s()).phase!=='result';i++)await p.evaluate(()=>lab.pulse());
 await p.locator('#returnCenter:enabled').waitFor();const receipt=(await s()).receipt;assert.equal(receipt.status,'settled');
 const persisted=await p.evaluate(()=>lab.journalState());assert.equal(persisted.active.receipt.id,receipt.id);
 await p.locator('#returnCenter').click();await p.waitForFunction(()=>{const s=lab.snapshot();return s.phase==='center'&&!s.busy});assert.equal(await p.locator('#balance').textContent(),(40-fee)+' 코인');assert.equal(await p.evaluate(()=>lab.balance()),40-fee);
 assert.equal((await s()).mounts,1);assert.deepEqual((await s()).errors,[]);assert.deepEqual(errors,[]);
 console.log('UNIFIED_DOM_HTTPS_PASS '+scenario+' actual registered center DOM, visible consent, real original input/offline end, exact settlement and return');
 await ctx.close();
}finally{await browser.close()}

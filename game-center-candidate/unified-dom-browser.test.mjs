import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const names=['unified-dom-lab.html','unified-dom-lab.mjs','center-dom.mjs','center-owner.mjs','game-registry.mjs','launch-contract.mjs','launch-driver.mjs','solo-runtime.mjs','phone-lobby-review.css','engine-link/center-v05.css'];
const files=Object.fromEntries(await Promise.all(names.map(async n=>[n,await readFile(new URL('./'+n,import.meta.url))])));
files['original.html']=await readFile(process.argv[2]);
const srv=createServer((req,res)=>{const p=req.url.slice(1);if(!Object.hasOwn(files,p)){res.writeHead(404);res.end();return}res.setHeader('Content-Type',p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.css')?'text/css':'text/javascript');res.end(files[p])});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const ctx=await browser.newContext({viewport:{width:1280,height:800},hasTouch:true}),p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://127.0.0.1:'+srv.address().port+'/unified-dom-lab.html');await p.waitForFunction(()=>!!window.lab);
 const s=()=>p.evaluate(()=>lab.snapshot());
 await p.locator('[data-game=stairs]').click();await p.locator('#createRoom:enabled').click();assert.ok(await p.getByRole('button',{name:'혼자 하기',exact:true}).isDisabled());await p.locator('#leaveRoom').click();
 await p.getByRole('button',{name:'혼자 하기',exact:true}).click();assert.equal(await p.locator('#createRoom').isVisible(),false);await p.locator('[data-game=stairs]').click();assert.ok((await p.locator('#price').textContent()).includes('3코인'));
 assert.equal((await s()).charges,0);await p.locator('#soloStart:enabled').click();await p.locator('#consent:enabled').waitFor();assert.equal((await s()).phase,'preparing');assert.equal((await s()).mounts,0);
 await p.locator('#consent').click();await p.waitForFunction(()=>lab.snapshot().phase==='starting');assert.equal((await s()).charges,1);
 await p.evaluate(()=>lab.pulse());assert.equal((await s()).phase,'playing');assert.equal((await s()).mounts,1);const f=p.frameLocator('#soloFrame');await f.locator('#stCanvas:visible').waitFor();await p.waitForFunction(()=>lab.snapshot().engine.phase==='run');
 const before=await s(),b=await f.locator('#stCanvas').boundingBox();await p.touchscreen.tap(b.x+b.width*(before.engine.turn?725:1195)/1920,b.y+b.height*.88);await p.waitForFunction(()=>lab.snapshot().engine.score===1);
 await p.evaluate(()=>lab.offer());const count=(await s()).teacherPolls;await p.evaluate(()=>lab.pulse());assert.equal((await s()).teacherPolls,count);assert.equal((await s()).mounts,1);
 await p.evaluate(()=>lab.expire());await p.evaluate(()=>lab.pulse());await p.locator('#returnCenter:enabled').waitFor();assert.equal((await s()).stops,1);
 await p.locator('#returnCenter').click();await p.waitForFunction(()=>lab.snapshot().phase==='center');assert.equal(await p.locator('#balance').textContent(),'37 코인');
 await p.evaluate(()=>lab.pulse());assert.equal((await s()).offer.offerId,'t1');assert.ok(await p.locator('#soloStart').isDisabled());assert.deepEqual((await s()).errors,[]);assert.deepEqual(errors,[]);
 console.log('UNIFIED_DOM_SOLO_PASS: existing center UI, friend-room fence, visible paid consent, actual stairs touch, no paid preemption, settlement/return and teacher priority');
 await ctx.close();
}finally{await browser.close();await new Promise(r=>srv.close(r))}

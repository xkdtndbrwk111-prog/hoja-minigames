import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {fileURLToPath} from 'node:url';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const html=await readFile(process.argv[2]);
const files=Object.fromEntries(await Promise.all(['solo-runtime.mjs','launch-driver.mjs','launch-contract.mjs'].map(async n=>[n,await readFile(new URL('./'+n,import.meta.url))])));
const server=createServer((req,res)=>{res.setHeader('Cache-Control','no-store');if(req.url==='/lab'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html)}else if(Object.hasOwn(files,req.url.slice(1))){res.setHeader('Content-Type','text/javascript');res.end(files[req.url.slice(1)])}else{res.writeHead(404);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 for(const touch of [false,true]){
 const ctx=await browser.newContext({viewport:{width:1280,height:720},hasTouch:touch,isMobile:touch}),p=await ctx.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://127.0.0.1:'+server.address().port+'/lab#solo-original-lab');
 await p.waitForFunction(()=>!!window.__soloOriginalPort);
 await p.evaluate(async()=>{
  const {createLaunchDriver}=await import('/launch-driver.mjs'),{createSoloRuntime}=await import('/solo-runtime.mjs');
  let now=1000,saved=null,mounts=0,stops=0,requests=0,online=true;
  const driver=createLaunchDriver({journal:{load:()=>saved,save:x=>saved=x},clock:()=>now});
  const grant={attemptId:'a1',gameId:'stairs',mode:'solo',grantId:'g1',matchId:'m1',startBy:3000,warningAt:4000,stopAt:34000,payment:'committed'};
  const bridge={select:async q=>driver.ui({type:'select',...q}),ready:async()=>{requests++;driver.engine({type:'engine-ready',attemptId:'a1'})},reconcile:async()=>{if(!online)return;const s=driver.snapshot();if(s.phase==='authorizing')driver.authority({type:'grant',attemptId:'a1',grant});else if(s.phase==='settling')driver.authority({type:'settlement',attemptId:'a1',matchId:'m1',receiptId:'receipt1',status:'settled'})},started:async()=>{}};
  let runtime;runtime=createSoloRuntime({driver,bridge,engine:{mount:o=>{mounts++;const x=window.__soloOriginalPort.mount({...o,tick:()=>runtime.tick(),onEnd:()=>runtime.end('normal')});return {stop:()=>{stops++;x.stop()}}}}});
  window.lab={select:()=>runtime.select({attemptId:'a1',gameId:'stairs',mode:'solo',requestId:'r1'}),consent:()=>runtime.consent(),pulse:()=>runtime.pulse(),state:()=>({runtime:driver.snapshot().phase,engine:window.__soloOriginalPort.state(),mounts,stops,requests}),retry:()=>window.__soloOriginalPort.retry(),disconnect:()=>{online=false;runtime.disconnect()},reconnect:()=>{online=true},expire:()=>{now=34000;runtime.tick()}};
 });
 const state=()=>p.evaluate(()=>lab.state());
 // Actual browser input, not engine/debug invocation. Original solo canvas
 // has centered 430px turn/climb buttons at x=725 and 1195 of 1920.
 const move=async(turn)=>{if(!touch)return p.keyboard.press(turn?'KeyA':'KeyD');const b=await p.locator('#stCanvas').boundingBox();assert.ok(b);await p.touchscreen.tap(b.x+b.width*(turn?725:1195)/1920,b.y+b.height*.88)};
 assert.equal((await state()).engine.on,false);assert.equal(await p.locator('#menuScreen').isVisible(),false);
 await p.evaluate(()=>lab.select());await p.evaluate(()=>lab.consent());assert.equal((await state()).mounts,0);
 await p.evaluate(()=>lab.pulse());assert.equal((await state()).mounts,0);
 await p.evaluate(()=>lab.pulse());assert.equal((await state()).runtime,'playing');await p.locator('#stCanvas:visible').waitFor();
 await p.waitForFunction(()=>lab.state().engine.phase==='run',{},{timeout:10000});
 let x=await state();assert.equal(x.engine.n,1);
 await move(x.engine.turn);await p.waitForFunction(()=>lab.state().engine.score===1);
 await p.evaluate(()=>lab.retry());assert.equal((await state()).engine.score,1);
 await p.keyboard.press('Escape');assert.equal((await state()).engine.phase,'run');assert.equal(await p.locator('#stOverlay').isVisible(),false);
 await ctx.setOffline(true);await p.evaluate(()=>lab.disconnect());x=await state();assert.equal(x.runtime,'playing');await move(x.engine.turn);await p.waitForFunction(()=>lab.state().engine.score===2);
 if(touch){x=await state();await move(!x.engine.turn);await p.waitForFunction(()=>lab.state().runtime==='settling')}else await p.evaluate(()=>lab.expire());x=await state();assert.equal(x.runtime,'settling');assert.equal(x.engine.on,false);assert.equal(x.stops,1);assert.equal(await p.locator('#stCanvas').isVisible(),false);
 await p.evaluate(()=>lab.retry());assert.equal((await state()).engine.on,false);await p.evaluate(()=>lab.pulse());assert.equal((await state()).runtime,'settling');
 await ctx.setOffline(false);await p.evaluate(()=>lab.reconnect());await p.evaluate(()=>lab.pulse());x=await state();assert.equal(x.runtime,'result');assert.equal(x.mounts,1);assert.equal(x.stops,1);assert.equal(x.requests,1);assert.deepEqual(errors,[]);
 console.log(touch?'ORIGINAL_STAIRS_TOUCH_NORMAL_END_PASS: real touch, offline wrong step, single settlement, no restart':'ORIGINAL_STAIRS_SOLO_PASS: original canvas and keyboard input, no restart, offline current run, deadline stop, single grant and settlement');
 await ctx.close();
 }
}finally{await browser.close();await new Promise(r=>server.close(r))}

import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const html=await readFile(process.argv[2]);
const files=Object.fromEntries(await Promise.all(['solo-runtime.mjs','launch-driver.mjs','launch-contract.mjs'].map(async n=>[n,await readFile(new URL('./'+n,import.meta.url))])));
const server=createServer((req,res)=>{res.setHeader('Cache-Control','no-store');if(req.url==='/lab'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(html)}else if(Object.hasOwn(files,req.url.slice(1))){res.setHeader('Content-Type','text/javascript');res.end(files[req.url.slice(1)])}else{res.writeHead(404);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const ctx=await browser.newContext({viewport:{width:1280,height:720},hasTouch:true,isMobile:true}),p=await ctx.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 await p.goto('http://127.0.0.1:'+server.address().port+'/lab#solo-original-lab');
 await p.waitForFunction(()=>!!window.__soloOriginalPort);
 await p.evaluate(async()=>{
  const {createLaunchDriver}=await import('/launch-driver.mjs'),{createSoloRuntime}=await import('/solo-runtime.mjs');
  let now=1000,saved=null,mounts=0,stops=0,requests=0,online=true;
  const driver=createLaunchDriver({journal:{load:()=>saved,save:x=>saved=x},clock:()=>now});
  const grant={attemptId:'a1',gameId:'bubble',mode:'solo',grantId:'g1',matchId:'m1',startBy:3000,warningAt:4000,stopAt:34000,payment:'committed'};
  const bridge={select:async q=>driver.ui({type:'select',...q}),ready:async()=>{requests++;driver.engine({type:'engine-ready',attemptId:'a1'})},reconcile:async()=>{if(!online)return;const s=driver.snapshot();if(s.phase==='authorizing')driver.authority({type:'grant',attemptId:'a1',grant});else if(s.phase==='settling')driver.authority({type:'settlement',attemptId:'a1',matchId:'m1',receiptId:'receipt1',status:'settled'})},started:async()=>{}};
  let runtime;runtime=createSoloRuntime({driver,bridge,engine:{mount:o=>{mounts++;const x=window.__soloOriginalPort.mount({...o,tick:()=>runtime.tick(),onEnd:()=>runtime.end('normal')});return {stop:()=>{stops++;x.stop()}}}}});
  window.lab={select:()=>runtime.select({attemptId:'a1',gameId:'bubble',mode:'solo',requestId:'r1'}),consent:()=>runtime.consent(),pulse:()=>runtime.pulse(),state:()=>({runtime:driver.snapshot().phase,engine:window.__soloOriginalPort.state(),mounts,stops,requests}),retry:()=>window.__soloOriginalPort.retry(),disconnect:()=>{online=false;runtime.disconnect()},reconnect:()=>{online=true},expire:()=>{now=34000;runtime.tick()}};
 });
 const state=()=>p.evaluate(()=>lab.state());
 assert.equal((await state()).engine.on,false);await p.evaluate(()=>lab.retry());assert.equal((await state()).engine.on,false);
 await p.evaluate(()=>lab.select());await p.evaluate(()=>lab.consent());await p.evaluate(()=>lab.pulse());assert.equal((await state()).mounts,0);
 await p.evaluate(()=>lab.pulse());assert.equal((await state()).runtime,'playing');await p.locator('#bField0:visible').waitFor();
 await p.waitForFunction(()=>lab.state().engine.phase==='playing',{},{timeout:10000});
 const b=await p.locator('#bField0').boundingBox();await p.touchscreen.tap(b.x+b.width*.5,b.y+b.height*.25);await p.waitForFunction(()=>lab.state().engine.shot||lab.state().engine.score>0);await p.waitForFunction(()=>!lab.state().engine.shot);await p.keyboard.press('KeyW');await p.waitForFunction(()=>lab.state().engine.shot);
 const t=(await state()).engine.time;await p.evaluate(()=>lab.retry());assert.equal((await state()).engine.phase,'playing');assert.ok((await state()).engine.time>=t);
 await ctx.setOffline(true);await p.evaluate(()=>lab.disconnect());assert.equal((await state()).runtime,'playing');await p.waitForFunction(t=>lab.state().engine.time>t+.1,t);
 await p.evaluate(()=>lab.expire());assert.equal((await state()).runtime,'settling');assert.equal((await state()).engine.on,false);assert.equal((await state()).stops,1);
 await p.evaluate(()=>lab.retry());await p.keyboard.press('KeyW');assert.equal((await state()).engine.on,false);await p.evaluate(()=>lab.pulse());assert.equal((await state()).runtime,'settling');
 await ctx.setOffline(false);await p.evaluate(()=>lab.reconnect());await p.evaluate(()=>lab.pulse());const x=await state();assert.equal(x.runtime,'result');assert.equal(x.mounts,1);assert.equal(x.requests,1);assert.deepEqual(errors,[]);
 console.log('ORIGINAL_BUBBLE_SOLO_PASS: original touch, offline continuation, deadline, no restart, single settlement fixture');
 await ctx.close();
}finally{await browser.close();await new Promise(r=>server.close(r))}

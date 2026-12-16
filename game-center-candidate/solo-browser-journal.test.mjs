import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const files=Object.fromEntries(await Promise.all(['solo-browser-journal.mjs','launch-driver.mjs','launch-contract.mjs'].map(async n=>[n,await readFile(new URL('./'+n,import.meta.url))])));
const server=createServer((req,res)=>{res.setHeader('Cache-Control','no-store');if(req.url==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>journal lab</title>')}else if(Object.hasOwn(files,req.url.slice(1))){res.setHeader('Content-Type','text/javascript');res.end(files[req.url.slice(1)])}else{res.writeHead(404);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 const context=await browser.newContext(),base='http://127.0.0.1:'+server.address().port;
 const p=await context.newPage(),q=await context.newPage();
 await p.goto(base);await q.goto(base);
 const scope='a'.repeat(64);
 const open=(page,s=scope)=>page.evaluate(async scope=>{
  const {acquireSoloJournal}=await import('/solo-browser-journal.mjs');
  window.j=await acquireSoloJournal({scope});
  const {createLaunchDriver}=await import('/launch-driver.mjs');
  let now=1000;window.driver=createLaunchDriver({journal:j,clock:()=>now});
  return driver.snapshot();
 },s);
 assert.equal((await open(p)).phase,'center');
 await assert.rejects(()=>open(q),/SOLO_JOURNAL_BUSY/);
 await p.evaluate(()=>{
  driver.ui({type:'select',attemptId:'a1',gameId:'stairs',mode:'solo'});
  driver.engine({type:'engine-ready',attemptId:'a1'});
  driver.authority({type:'grant',attemptId:'a1',grant:{attemptId:'a1',gameId:'stairs',mode:'solo',grantId:'g1',matchId:'m1',startBy:3000,warningAt:4000,stopAt:34000,payment:'committed'}});
  driver.engine({type:'engine-started',attemptId:'a1',grantId:'g1'});
 });
 // Actual navigation releases the old document lock; reopening must never replay start.
 await p.reload();
 let restored=await open(p);assert.equal(restored.phase,'playing');assert.equal(restored.active.grant.matchId,'m1');
 assert.deepEqual(await p.evaluate(()=>driver.effects()),[]);
 await assert.rejects(()=>p.evaluate(()=>driver.tick()),/RECOVERY_REQUIRED/);
 restored=await p.evaluate(()=>driver.restart());
 assert.equal(restored.phase,'settling');assert.equal(restored.active.ended.reason,'unconfirmed');
 assert.ok(restored.outbox.every(e=>e.kind==='reconcile'));
 await p.evaluate(()=>driver.authority({type:'settlement',attemptId:'a1',matchId:'m1',receiptId:'receipt1',status:'refunded'}));
 await p.evaluate(()=>j.close());
 await assert.rejects(()=>open(q,'b'.repeat(64)),/SOLO_JOURNAL_LOCKED/);
 restored=await open(q);assert.equal(restored.phase,'result');assert.equal(restored.active.receipt.id,'receipt1');
 await q.evaluate(()=>driver.ui({type:'return',attemptId:'a1'}));
 await assert.rejects(()=>q.evaluate(()=>driver.ui({type:'select',attemptId:'a1',gameId:'stairs',mode:'solo'})),/BAD_ATTEMPT/);
 await q.evaluate(()=>j.close());
 // Bad or foreign data does not initialize a new empty journal.
 await q.evaluate(()=>localStorage.setItem('hoja.gc.solo.recovery.v1','{broken'));
 await assert.rejects(()=>open(q));
 await context.close();
 console.log('SOLO_BROWSER_JOURNAL_PASS: single writer, actual reload, no replay, recovery receipt, namespace isolation, corrupt storage denied');
}finally{await browser.close();await new Promise(r=>server.close(r))}

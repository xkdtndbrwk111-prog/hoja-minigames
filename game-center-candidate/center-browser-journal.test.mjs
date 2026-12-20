import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const files=Object.fromEntries(await Promise.all(['center-browser-journal.mjs','launch-driver.mjs','launch-contract.mjs'].map(async f=>[f,await readFile(new URL('./'+f,import.meta.url))])));
const server=http.createServer((req,res)=>{
 const p=req.url.slice(1);if(p===''){res.writeHead(200,{'Content-Type':'text/html'});return res.end('<!doctype html><meta charset=utf-8><title>Isolated journal test</title>')}
 if(req.method!=='GET'||!Object.hasOwn(files,p)){res.writeHead(404);return res.end()}
 res.writeHead(200,{'Content-Type':'text/javascript','Cache-Control':'no-store'});res.end(files[p]);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch({headless:true,args:['--no-sandbox'],...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 const ctx=await browser.newContext(),p=await ctx.newPage(),other=await ctx.newPage(),url='http://127.0.0.1:'+server.address().port;
 await p.goto(url);await other.goto(url);
 await p.evaluate(async()=>{
  const {acquireCenterJournal,acquireRegisteredCenterJournal,projectCenterRecovery}=await import('/center-browser-journal.mjs');
  const {createLaunchDriver}=await import('/launch-driver.mjs');
  const check=(v,m)=>{if(!v)throw Error(m)};
  const scope='a'.repeat(64),key='hoja.gc.center.recovery.v1';
  let reads=0;
  const rotated={getRecoveryScope:async()=>({version:1,scope:reads++===0?scope:'b'.repeat(64)})};
  try{await acquireRegisteredCenterJournal({phone:rotated});throw Error('rotated session accepted')}catch(e){check(e.message==='CENTER_JOURNAL_LOCKED','rotation rejection')}
  check(localStorage.getItem(key)===null,'rotation modified journal');
  const authenticated={getRecoveryScope:async()=>({version:1,scope})};
  const bound=await acquireRegisteredCenterJournal({phone:authenticated});check(bound.scope===scope,'scope mismatch');
  let j=bound.journal,time=1000,d=createLaunchDriver({journal:j,clock:()=>time});
  check(j.load()===null,'empty');
  for(const mode of ['solo','friends','teacher']){
   const teacher=mode==='teacher',attemptId='attempt-'+mode,offerId='offer-test';
   if(teacher)d.authority({type:'teacher-offer',offerId,gameId:'stairs'});
   d.ui({type:'select',attemptId,gameId:'stairs',mode,...(teacher?{offerId}:{})});
   d.engine({type:teacher?'teacher-ready':'engine-ready',attemptId});
   const grantId='grant-'+mode,matchId='match-'+mode;
   d.authority({type:'grant',attemptId,grant:{attemptId,gameId:'stairs',mode,grantId,matchId,payment:teacher?'free':'committed',startBy:time+500,warningAt:time+1000,stopAt:time+1000+(teacher?0:30000)}});
   d.engine({type:'engine-started',attemptId,grantId});
   if(mode==='friends')d.link({type:'disconnect',attemptId,recoverBy:time+500});
   const raw=JSON.parse(localStorage.getItem(key));
   check(raw.state.active.mode===mode,'mode missing');
   check(raw.state.teacherOffer===null&&raw.state.outbox.length===0,'durable signal/effect');
   check(mode!=='friends'||raw.state.phase==='recovering'&&raw.state.active.recoverBy===time+500,'recovery window');
   const injected=d.snapshot();injected.active.playerToken='private-test-token';injected.active.grant.playerToken='private-test-token';
   check(!JSON.stringify(projectCenterRecovery(injected)).includes('private-test-token'),'credential projected');
   const invalid=d.snapshot();invalid.active.grant.payment=teacher?'committed':'free';
   try{projectCenterRecovery(invalid);throw Error('bad payment accepted')}catch(e){check(e.message==='CENTER_JOURNAL_LOCKED','bad payment rejection')}
   await j.close();j=await acquireCenterJournal({scope});time++;
   d=createLaunchDriver({journal:j,clock:()=>time});
   check(d.effects().length===0,'recovery replay');
   try{d.tick();throw Error('unreconciled driver used')}catch(e){check(e.message==='RECOVERY_REQUIRED','missing restart fence')}
   d.restart();check(d.snapshot().phase==='settling'&&d.snapshot().active.ended.reason==='unconfirmed','restart not reconciliation');
   check(d.effects().length===1&&d.effects()[0].kind==='reconcile','unexpected recovery effect');
   // Test-owned, mode-correct terminal receipt, not real payment authority.
   d.authority({type:'settlement',attemptId,matchId,receiptId:'receipt-'+mode,status:teacher?'free':'refunded'});
   await j.close();j=await acquireCenterJournal({scope});time++;
   d=createLaunchDriver({journal:j,clock:()=>time});
   check(d.snapshot().active.receipt.id==='receipt-'+mode&&d.snapshot().phase==='result','durable receipt');
   d.ui({type:'return',attemptId});check(d.snapshot().phase==='center','return');
  }
  window.journalTest=j;
 });
 await assert.rejects(()=>other.evaluate(async()=>{const {acquireCenterJournal}=await import('/center-browser-journal.mjs');return acquireCenterJournal({scope:'a'.repeat(64)})}),/CENTER_JOURNAL_BUSY/);
 await p.evaluate(()=>journalTest.close());
 await assert.rejects(()=>other.evaluate(async()=>{const {acquireCenterJournal}=await import('/center-browser-journal.mjs');return acquireCenterJournal({scope:'b'.repeat(64)})}),/CENTER_JOURNAL_LOCKED/);
 await p.evaluate(()=>localStorage.setItem('hoja.gc.solo.recovery.v1','legacy-test-only'));
 await assert.rejects(()=>other.evaluate(async()=>{const {acquireCenterJournal}=await import('/center-browser-journal.mjs');return acquireCenterJournal({scope:'a'.repeat(64)})}),/CENTER_JOURNAL_LOCKED/);
 assert.equal(await p.evaluate(()=>localStorage.getItem('hoja.gc.solo.recovery.v1')),'legacy-test-only');
 console.log('CENTER_JOURNAL_THREE_MODE_PASS: actual browser Web Locks, persisted exact receipts, restart reconciliation only, no credentials, cross-scope and legacy migration blocked');
 await ctx.close();
}finally{await browser?.close();await new Promise(r=>server.close(r))}

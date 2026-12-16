import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const [base,foreign]=process.argv.slice(2);
assert.ok(base.startsWith('https://127.0.0.1:')&&foreign.startsWith('https://127.0.0.1:'));
// Self-signed loopback cert only; do not use this setting in a real deployment.
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const contexts=[];
async function open(path){const ctx=await browser.newContext({ignoreHTTPSErrors:true});contexts.push(ctx);const p=await ctx.newPage();await p.goto(base+path);await p.waitForFunction(()=>!!window.phone);return {ctx,p}}
try{
 const a=await open('/__test/a'),b=await open('/__test/b'),anon=await open('/__test/anonymous');
 for(const [item,n] of [[a,7],[b,12]]){
  const boot=await item.p.evaluate(()=>phone.bootstrap());assert.equal(boot.registration,'registered');assert.equal(boot.self.number,n);
  const context=await item.p.evaluate(()=>phone.getContext());assert.equal(context.self.number,n);assert.equal(context.coinBalance,40);
  assert.ok(!(await item.p.evaluate(()=>document.cookie)).includes('__Host-hoja-student'));
  const cookies=await item.ctx.cookies();assert.equal(cookies.length,1);assert.ok(cookies[0].httpOnly&&cookies[0].secure&&cookies[0].sameSite==='Strict');
 }
 await assert.rejects(()=>anon.p.evaluate(()=>phone.bootstrap()),/PHONE_UNKNOWN/);
 await assert.rejects(()=>a.p.evaluate(()=>wire('registrationConfirm',{version:1})),/PHONE_WIRE_UNAVAILABLE/);
 await assert.rejects(()=>a.p.evaluate(()=>wire('../admin/snapshot',{version:1})),/PHONE_WIRE_UNAVAILABLE/);
 await assert.rejects(()=>a.p.evaluate(()=>wire('bootstrap',{version:2})),/PHONE_WIRE_UNAVAILABLE/);
 // A real foreign document cannot use this client's transport to reach the
 // target origin. A browser cross-origin POST is blocked by CORS/origin gate.
 const cross=await a.ctx.newPage();await cross.goto(foreign);
 assert.equal(await cross.evaluate(async target=>{try{await fetch(target+'/candidate/v1/getContext',{method:'POST',credentials:'include',headers:{'Content-Type':'application/json'},body:'{"version":1}'});return false}catch{return true}},base),true);
 await cross.close();
 assert.equal(await a.p.evaluate(async()=> (await fetch('/__test/revoke',{method:'POST'})).status),204);
 await assert.rejects(()=>a.p.evaluate(()=>phone.bootstrap()),/PHONE_UNKNOWN/);
 await assert.rejects(()=>a.p.evaluate(()=>phone.getContext()),/PHONE_UNKNOWN/);
 assert.equal((await b.p.evaluate(()=>phone.bootstrap())).self.number,12);
 console.log('REAL_HTTPS_COOKIE_WIRE_PASS: two actual browser cookies, same-origin fetch, no request interception, no cookie JS access, missing/revoked/cross-origin denied');
}finally{for(const c of contexts)await c.close();await browser.close()}

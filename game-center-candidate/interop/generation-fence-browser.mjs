// Isolated real-browser HTTPS stale-document test, no real students/rooms.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const base=process.argv[2];
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--no-proxy-server']});
try{
 const ctx=await browser.newContext({ignoreHTTPSErrors:true});
 const a=await ctx.newPage(),b=await ctx.newPage();
 await a.goto(base+'/fixture/seat');
 await a.waitForFunction(()=>!!window.fenceTest);
 await b.goto(base+'/fixture/doc');
 await b.waitForFunction(()=>!!window.fenceTest);
 await assert.rejects(()=>a.evaluate(()=>fenceTest.context()),/PHONE_WIRE_UNAVAILABLE/);
 const old=await a.evaluate(()=>fenceTest.scope());
 assert.match(old.scope,/^[a-f0-9]{64}$/);
 assert.deepEqual(await b.evaluate(()=>fenceTest.scope()),old);
 assert.equal((await a.evaluate(()=>fenceTest.context())).self.number,7);
 assert.equal(await a.evaluate(()=>fetch('/fixture/rotate',{method:'POST'}).then(r=>r.status)),204);
 const cookieCheck=await ctx.cookies(base);
 assert.equal(cookieCheck.filter(c=>c.name==='__Host-hoja-student'&&c.secure&&c.httpOnly).length,1);
 // Use mutation as the first old-tab request with the new automatic cookie.
 const denied=a.waitForResponse(r=>new URL(r.url()).pathname==='/candidate/v1/createRoom');
 await assert.rejects(()=>a.evaluate(()=>fenceTest.createRoom()),/PHONE_WIRE_UNAVAILABLE/);
 assert.equal((await denied).status(),401);
 // No rediscovery or rebinding even if stale application code asks for the scope.
 let count=0;a.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/candidate/v1/'))count++});
 await assert.rejects(()=>a.evaluate(()=>fenceTest.scope()),/PHONE_WIRE_UNAVAILABLE/);
 await assert.rejects(()=>a.evaluate(()=>fenceTest.context()),/PHONE_WIRE_UNAVAILABLE/);
 assert.equal(count,0);
 // A second stale tab whose first post-rotation request is scope discovery is
 // also rejected by the server rather than latching the replacement.
 const deniedScope=b.waitForResponse(r=>new URL(r.url()).pathname==='/candidate/v1/getRecoveryScope');
 await assert.rejects(()=>b.evaluate(()=>fenceTest.scope()),/PHONE_WIRE_UNAVAILABLE/);
 assert.equal((await deniedScope).status(),401);
 const fresh=await ctx.newPage();await fresh.goto(base+'/fixture/doc');await fresh.waitForFunction(()=>!!window.fenceTest);
 const now=await fresh.evaluate(()=>fenceTest.scope());assert.notEqual(now.scope,old.scope);
 assert.equal((await fresh.evaluate(()=>fenceTest.context())).self.number,7);
 console.log('GENERATION_FENCE_REAL_CHROMIUM_PASS same cookie jar, two stale tabs rejected, fresh document admitted');
}finally{await browser.close()}

// Static loopback review only, no live API. Test the actual existing V0.5-derived DOM.
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const files=['phone-lobby-review.html','phone-lobby-review.css','phone-lobby-review.mjs','phone-client.mjs','phone-lobby.mjs','scoped-game-map.mjs','phone-lobby-fixture.mjs','phone-api-v01-fixtures.json','engine-link/center-v05.css'];
const content=Object.fromEntries(await Promise.all(files.map(async f=>[f,await readFile(new URL('./'+f,import.meta.url))])));
const types={html:'text/html; charset=utf-8',css:'text/css',mjs:'text/javascript',json:'application/json'};
const server=http.createServer((req,res)=>{const p=req.url.slice(1);if(req.method!=='GET'||!Object.hasOwn(content,p)){res.writeHead(404);res.end();return}res.writeHead(200,{'Content-Type':types[p.split('.').at(-1)],'Cache-Control':'no-store'});res.end(content[p])});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});const page=await browser.newPage({viewport:{width:1024,height:768}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port+'/phone-lobby-review.html');
 await page.locator('body[data-phase=enroll]').waitFor();await page.locator('#enrollAction').click();
 await page.locator('body[data-phase=choose]').waitFor();assert.equal(await page.locator('#choices button').count(),2);
 await page.locator('#choices button').filter({hasText:'7번'}).click();await page.locator('body[data-phase=confirm]').waitFor();assert.ok((await page.locator('#enrollmentText').textContent()).includes('7번'));
 await page.locator('#enrollAction').click();await page.locator('body[data-phase=center]').waitFor();assert.equal(await page.locator('#who').textContent(),'7번 가상학생');assert.equal(await page.locator('#balance').textContent(),'42 코인');
 await page.locator('[data-game=bubble]').click();await page.locator('#createRoom:enabled').waitFor();await page.locator('#createRoom').click();
 await page.locator('#readyRoom:enabled').waitFor();assert.ok((await page.locator('#members').textContent()).includes('7번'));assert.ok(await page.locator('#startRoom').isDisabled());
 await page.locator('#readyRoom').click();await page.locator('#readyRoom[aria-pressed=true]').waitFor();assert.equal(await page.locator('#balance').textContent(),'42 코인');
 await page.locator('#leaveRoom').click();await page.locator('#createRoom:enabled').waitFor();assert.equal(await page.locator('#members .room-row').count(),0);
 await page.locator('[data-game=hockey]').click();await page.locator('#createRoom:enabled').waitFor();assert.ok((await page.locator('#price').textContent()).includes('0코인'));assert.ok(await page.locator('#startRoom').isDisabled());assert.deepEqual(errors,[]);
 console.log('PHONE_LOBBY_BROWSER_PASS: original shell, 2-step registration, create/ready/leave, zero-fee quote, locked engine');
}finally{await browser?.close();await new Promise(r=>server.close(r))}

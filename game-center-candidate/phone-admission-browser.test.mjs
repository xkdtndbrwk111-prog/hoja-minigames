import assert from 'node:assert/strict';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,extname} from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=fileURLToPath(new URL('../',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2'};
const server=http.createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://127.0.0.1');let p=url.pathname;
 if(p.startsWith('/art/'))p='/src/assets/'+p.slice(5);
 if(p.startsWith('/shared/'))p='/src/shared/'+p.slice(8);
 if(req.method!=='GET'||!['/game-center-candidate/','/multiplayer/','/src/shared/','/src/assets/'].some(x=>p.startsWith(x)))throw Error('blocked');
 const f=resolve(root,'.'+p);if(!f.startsWith(root)||!Object.hasOwn(types,extname(f)))throw Error('blocked');
 const buf=await readFile(f);res.writeHead(200,{'Content-Type':types[extname(f)],'Cache-Control':'no-store'});res.end(buf)
 }catch{res.writeHead(404);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});const page=await browser.newPage({viewport:{width:1024,height:768}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port+'/game-center-candidate/phone-admission-browser-review.html');
 const phase=x=>page.locator('body[data-phase='+x+']').waitFor();
 for(const game of ['bubble','hockey']){
  await phase('center');await page.selectOption('#game',game);await page.locator('#prepare').click();await phase('preparing');
  assert.equal(await page.locator('#mockRenderer').count(),0);assert.equal(await page.locator('body').getAttribute('data-requests'),'0');
  await page.locator('[data-character=HOJA]').click();await page.locator('#ready:enabled').waitFor();
  await page.locator('#ready').click();await phase('starting');assert.equal(await page.locator('body').getAttribute('data-requests'),'1');
  await page.locator('#launch').click();assert.equal(await page.locator('#mockRenderer').count(),0);
  await page.locator('#barrier').click();await page.locator('#launch').click();await page.locator('#mockRenderer').waitFor();
  assert.equal(await page.locator('body').getAttribute('data-mounts'),'1');assert.ok(await page.locator('#launch').isDisabled());assert.equal(await page.locator('.hoja-character-picker').count(),0);
  await page.locator('#playing').click();await phase('playing');assert.equal(await page.locator('body').getAttribute('data-started'),'1');
  await page.locator('#end').click();await phase('result');assert.equal(await page.locator('#mockRenderer').count(),0);
  await page.locator('#return').click();await phase('center');
 }
 assert.deepEqual(errors,[]);assert.ok(!(await page.content()).includes('fixture-token-only'));
 console.log('PHONE_ADMISSION_BROWSER_PASS: original Bubble/Hockey pickers, grant + mock host gate, renderer cleanup, return; no live engine');
}finally{await browser?.close();await new Promise(r=>server.close(r))}

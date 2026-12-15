// Actual loopback Go host and two isolated Chromium student contexts.
import {spawn} from 'node:child_process';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const hostBin=process.env.HOCKEY_HOST_BIN;if(!hostBin)throw Error('set HOCKEY_HOST_BIN');
const dir=await mkdtemp(join(tmpdir(),'hoja-browser-'));let host,browser;const out=[];
function start(cmd,args,env,regex){return new Promise((resolve,reject)=>{const p=spawn(cmd,args,{env:{...process.env,...env},stdio:['ignore','pipe','pipe']});let data='';p.stdout.on('data',d=>{data+=d;const m=data.match(regex);if(m)resolve({p,m});});p.stderr.on('data',d=>out.push(String(d)));p.on('exit',code=>reject(Error('process exited '+code+' '+out.join('').slice(-3000))));});}
async function pollPage(page,predicate,arg,options={}){const end=Date.now()+(options.timeout??30000);while(Date.now()<end){if(await page.evaluate(predicate,arg))return;await new Promise(r=>setTimeout(r,50));}throw Error('page predicate timed out: '+predicate.toString());}
async function post(base,path,body,token){const r=await fetch(base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});const j=await r.json();if(!r.ok)throw Error(path+': '+JSON.stringify(j));return j;}
try{
 const classMode=true;let h=await start(hostBin,[classMode?'serve-hockey-class':'serve'],{HOJA_HOCKEY_CLASS_LOOPBACK:'1',HOJA_HOCKEY_EMBEDDED_STUDENT_CANDIDATE:'1',HOJA_HOST_GAME:'air-hockey',HOJA_HOST_SEATS:'2',HOJA_HOCKEY_LOOPBACK_CANDIDATE:'1',HOJA_RESULT_DIR:dir,HOJA_STUDENT_BIND:'',HOJA_POOL_CONFIG:'',HOJA_CONTROL_CONFIG:''},/GO_(?:HOCKEY_CLASS|HOST)_READY ([^ ]+) ([a-f0-9]+)\n/);host=h.p;const base='http://'+h.m[1],admin=h.m[2];
 const front=base;
 const inv=(await post(base,'admin/invitations',{},admin)).classes[0];browser=await chromium.launch({headless:true,...(process.env.CHROME_BIN?{executablePath:process.env.CHROME_BIN}:{}),args:['--no-sandbox']});
 const contexts=await Promise.all([{width:1024,height:768},{width:768,height:1024}].map(viewport=>browser.newContext({viewport,hasTouch:false,deviceScaleFactor:1}))); const pages=await Promise.all(contexts.map(c=>c.newPage()));for(const page of pages){page.on('pageerror',e=>out.push('PAGEERROR '+e.stack));page.on('response',r=>{if(r.status()>=400&&r.url().startsWith(front)&&!r.url().endsWith('/favicon.ico'))out.push('HTTPERROR '+r.status()+' '+r.url());});page.on('console',m=>{if(m.type()==='error'&&/Content Security Policy/.test(m.text()))out.push('CSPERROR '+m.text());});await page.addInitScript(()=>{const Native=window.WebSocket;window.WebSocket=class extends Native{constructor(...a){super(...a);window.testSocket=this;}send(raw){const m=JSON.parse(raw);if(m.type==='input'&&m.input?.s?.length)window.testSamples=(window.testSamples||[]).concat(m.input.s);if(m.type==='input'&&m.input?.up!=null)window.testReleases=(window.testReleases||0)+1;return super.send(raw);}};});}
 for(let i=0;i<2;i++){const page=pages[i];await page.goto(front+'/#entry='+inv.entryToken);await page.waitForSelector('#joinForm:not([hidden])');await page.selectOption('#number',String(i+1));await page.fill('#name',i?'학생나':'학생가');await page.click('#join');await page.waitForSelector('[data-character=HOJA]');await page.click('[data-character='+(i?'SUMAKSAE':'HOJA')+']');}
 await post(base,'admin/prepare',{delayMs:600},admin);for(const page of pages)await page.waitForSelector('canvas[aria-label="에어하키 경기장"]');
 const read=page=>page.locator('canvas').evaluate(e=>({state:e.dataset.state,side:+e.dataset.side,m:JSON.parse(e.dataset.mallets),tick:+e.dataset.tick}));
 await pollPage(pages[0],()=>document.querySelector('canvas')?.dataset.state==='live');assert.deepEqual((await Promise.all(pages.map(read))).map(x=>x.side),[0,1]);
 for(let pass=0;pass<2;pass++)for(let i=0;i<2;i++){
  const page=pages[i],rotated=pass===0?i===1:i===0;
  if(pass){await page.setViewportSize(rotated?{width:768,height:1024}:{width:1024,height:768});await pollPage(page,expected=>document.querySelector('.hoja-game-landscape').dataset.rotated===String(expected),rotated);}
  const box=await page.locator('canvas').boundingBox(),fx=pass?.3:.2,fy=pass?.7:.25;
  const x=box.x+box.width*(rotated?1-fy:fx),y=box.y+box.height*(rotated?fx:fy);
  const count=await page.evaluate(()=>window.testSamples?.length||0);
  await page.mouse.move(x,y);
  await pollPage(page,n=>(window.testSamples?.length||0)>n,count);const sample=await page.evaluate(()=>window.testSamples.at(-1));
  const wx=fx*1512-36,wy=fy*832-36,expected=i?[1440-wx,760-wy]:[wx,wy];
  assert.ok(Math.abs(sample[1]-expected[0])<4,JSON.stringify({sample,expected,box}));assert.ok(Math.abs(sample[2]-expected[1])<4,JSON.stringify({sample,expected,box}));
  // Observe the opposite seat, which has no local prediction for this mallet.
  // Hold the touch until the authoritative movement arrives; releasing after
  // 120 ms can legitimately stop the mallet before reaching a distant target.
  try{await pollPage(pages[1-i],({side,y})=>Math.abs(JSON.parse(document.querySelector('canvas').dataset.mallets)[side][1]-y)<45,{side:i,y:expected[1]},{timeout:5000});}
  finally{const releases=await page.evaluate(()=>window.testReleases||0);await page.mouse.move(1,1);await pollPage(page,n=>(window.testReleases||0)>n,releases,{timeout:5000});}
 }
 console.log('HOCKEY_MOUSE_HOVER_PASS: both seats, both orientations, authoritative mallet motion and leave release');
 if(out.some(s=>/PAGEERROR|HTTPERROR|CSPERROR/.test(s)))throw Error(out.join('\n'));
}finally{host?.kill();if(browser){for(const c of browser.contexts())await c.setOffline(false).catch(()=>{});await browser.close();}await rm(dir,{recursive:true,force:true});}

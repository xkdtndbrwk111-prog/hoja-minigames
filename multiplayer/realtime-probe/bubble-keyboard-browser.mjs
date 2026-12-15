import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const bin=process.env.HOCKEY_HOST_BIN;if(!bin)throw Error('set HOCKEY_HOST_BIN');
const dir=await mkdtemp(join(tmpdir(),'hoja-bubble-keyboard-'));let host,browser;const errors=[];
async function pollPage(page,predicate,arg){const end=Date.now()+15000;while(Date.now()<end){if(await page.evaluate(predicate,arg))return;await new Promise(r=>setTimeout(r,50));}throw Error('page predicate timed out: '+predicate.toString());}
async function post(base,path,body,token){const r=await fetch(base+'/api/admin/'+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});const j=await r.json();if(!r.ok)throw Error(path+': '+JSON.stringify(j));return j;}
try{
 host=spawn(bin,['serve'],{env:{...process.env,HOJA_HOST_GAME:'puzzle-bubble',HOJA_RESULT_DIR:dir,HOJA_STUDENT_BIND:'',HOJA_POOL_CONFIG:'',HOJA_CONTROL_CONFIG:''},stdio:['ignore','pipe','pipe']});
 const [_,addr,admin]=await new Promise((resolve,reject)=>{let s='';host.stdout.on('data',d=>{s+=d;let m=s.match(/GO_HOST_READY ([^ ]+) ([a-f0-9]+)\n/);if(m)resolve(m)});host.once('exit',c=>reject(Error('host exit '+c)));host.stderr.on('data',d=>errors.push(String(d)))});
 const base='http://'+addr,inv=(await post(base,'invitations',{},admin)).classes;
 assert.equal((await fetch(base+'/multiplayer/advanced/bubble-keyboard.mjs')).status,200);
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const pages=[];for(let i=0;i<2;i++){const ctx=await browser.newContext({viewport:{width:1024,height:768},hasTouch:false});const page=await ctx.newPage();pages.push(page);
 page.on('pageerror',e=>errors.push('PAGEERROR '+e.message));page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push('HTTPERROR '+r.status()+' '+r.url())});
 await page.addInitScript(()=>{window.testInputs=[];window.testAcks=[];const Native=window.WebSocket;window.WebSocket=class extends Native{constructor(...args){super(...args);this.addEventListener('message',e=>{try{const m=JSON.parse(e.data);if(m.type==='ack')window.testAcks.push(m)}catch{}})}send(raw){const m=JSON.parse(raw);if(m.type==='input')window.testInputs.push(m);return super.send(raw)}}});
 await page.goto(base+'/#entry='+inv[i].entryToken);await page.waitForSelector('#joinForm:not([hidden])');await page.selectOption('#number','1');await page.fill('#name',i?'학생나':'학생가');await page.click('#join');await page.waitForSelector('[data-character=HOJA]');await page.click('[data-character=HOJA]');}
 await post(base,'prepare',{delayMs:600},admin);
 for(const p of pages){await p.waitForSelector('.bubble-match-canvas');await p.locator('.bubble-match-canvas').focus();}
 const x=pages[0];await x.keyboard.down('ArrowRight');await x.waitForTimeout(260);await x.keyboard.up('ArrowRight');await x.keyboard.press('ArrowUp');
 await pollPage(x,()=>window.testInputs.some(m=>m.action==='fire'&&window.testAcks.some(a=>a.requestId===m.requestId&&a.accepted===true)));
 const first=await x.evaluate(()=>window.testInputs.find(m=>m.action==='fire'));assert.ok(first.angle>.1&&first.angle<1.37,JSON.stringify(first));assert.equal(await pages[1].evaluate(()=>window.testInputs.length),0);
 // A held fire key cannot generate extra shots via repeat; use the actual browser repeat path.
 await x.keyboard.down('ArrowUp');await x.keyboard.down('ArrowUp');await x.keyboard.up('ArrowUp');
 await x.waitForTimeout(100);const inputs=await x.evaluate(()=>window.testInputs);assert.ok(inputs.filter(m=>m.action==='fire').length<=2);
 const before=await post(base,'status',{},admin);assert.equal(before.fault,null);
 if(errors.some(e=>/PAGEERROR|HTTPERROR/.test(e)))throw Error(errors.join('\n'));
 console.log('BUBBLE_KEYBOARD_REAL_HOST_PASS: desktop key aim, fire ACK, isolated second seat, repeat guard');
}finally{await browser?.close();host?.kill();await rm(dir,{recursive:true,force:true})}

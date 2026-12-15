// Actual embedded Go host and two isolated Chromium contexts; synthetic students only.
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const bin=process.env.HOCKEY_HOST_BIN;if(!bin)throw Error('set HOCKEY_HOST_BIN');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function poll(fn,label,ms=15000){const end=Date.now()+ms;while(Date.now()<end){const v=await fn();if(v)return v;await sleep(20)}throw Error('timeout '+label)}
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
async function run(game){
 const dir=await mkdtemp(join(tmpdir(),'hoja-extra-keyboard-')),errors=[],contexts=[];
 const host=spawn(bin,['serve'],{env:{...process.env,HOJA_HOST_GAME:game,HOJA_HOST_SEATS:'2',HOJA_RESULT_DIR:dir,HOJA_STUDENT_BIND:'',HOJA_POOL_CONFIG:'',HOJA_CONTROL_CONFIG:''},stdio:['ignore','pipe','pipe']});
 let output='';host.stdout.on('data',d=>output+=d);host.stderr.on('data',d=>errors.push(String(d)));
 try{
 const m=await poll(()=>output.match(/GO_HOST_READY ([^ ]+) ([a-f0-9]+)\n/),'host');const base='http://'+m[1],admin=m[2];
 async function post(path,body){const r=await fetch(base+'/api/admin/'+path,{method:'POST',headers:{Authorization:'Bearer '+admin,'Content-Type':'application/json'},body:JSON.stringify(body)});assert.equal(r.status,200,path);return r.json()}
 const inv=(await post('invitations',{})).classes[0];const pages=[];
 for(let i=0;i<2;i++){
 const ctx=await browser.newContext({viewport:{width:1024,height:768},hasTouch:false});contexts.push(ctx);const p=await ctx.newPage();pages.push(p);
 p.on('pageerror',e=>errors.push('PAGEERROR '+e.message));p.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))errors.push('HTTPERROR '+r.status()+' '+r.url())});
 await p.addInitScript(()=>{window.inputs=[];window.acks=[];window.latest=null;const Native=window.WebSocket;window.WebSocket=class extends Native{constructor(...a){super(...a);this.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.view?.state&&(!window.latest||m.view.revision>=window.latest.revision))window.latest=m.view;if(m.type==='ack')window.acks.push(m)})}send(raw){const m=JSON.parse(raw);if(m.type==='input')window.inputs.push(m);return super.send(raw)}}});
 await p.goto(base+'/#entry='+inv.entryToken);await p.waitForSelector('#number option',{state:'attached'});await p.selectOption('#number',String(i+1));await p.fill('#name','가상'+(i?'나':'가'));await p.click('#join');await poll(()=>p.evaluate(()=>document.querySelector('#entry').hidden),'join');
 }
 await post('prepare',{delayMs:300});for(const p of pages){await p.waitForSelector('.probe-game');await poll(()=>p.evaluate(()=>window.latest?.phase==='playing'),'playing')}
 const [x,y]=pages,view=p=>p.evaluate(()=>window.latest),count=p=>p.evaluate(()=>window.inputs.length);
 const ack=async(p,n)=>poll(()=>p.evaluate(n=>{const i=window.inputs[n];return i&&window.acks.find(a=>a.requestId===i.requestId&&a.accepted===true)},n),'authoritative ACK');
 if(game==='infinite-stairs'){
  const v=await view(x),key=v.state.path[0]===v.state.dir?'KeyD':'KeyA';const press=key==='KeyD'?'d':'a';
  // Focus the opposite action button to prove keyboard actions do not also trigger a click.
  await x.getByRole('button',{name:press==='d'?'방향 전환':'직진',exact:true}).focus();
  await x.keyboard.down(press);await x.keyboard.down(press);await x.keyboard.up(press);await ack(x,0);
  await poll(()=>y.evaluate(()=>window.latest.position?.rows?.some(r=>r.floor===1)),'peer sees floor');
  assert.equal(await count(x),1);assert.equal(await count(y),0);
  await sleep(100);const s=(await view(x)).state;await x.getByRole('button',{name:s.path[0]===s.dir?'직진':'방향 전환',exact:true}).click();await ack(x,1);
  await poll(()=>y.evaluate(()=>window.latest.position?.rows?.some(r=>r.floor===2)),'pointer regression');
  console.log('STAIRS_KEYBOARD_REAL_HOST_PASS: keyboard + repeat gate + pointer + authoritative peer floor');
 }else if(game==='dance'){
  const v=await view(x),owner=pages[v.state.event.owner],other=pages[1-v.state.event.owner],event=v.state.next;
  // The non-owner key is consumed but never submitted.
  await other.keyboard.press('Space');assert.equal(await count(other),0);
  await owner.getByRole('button',{name:'박자 누르기',exact:true}).focus();
  await poll(()=>owner.evaluate(n=>window.latest.state.next===n&&window.latest.state.event.at-window.latest.state.time<=.06&&window.latest.state.event.at-window.latest.state.time>=-.06,event),'beat timing');
  await owner.keyboard.down('Space');await owner.keyboard.down('Space');await owner.keyboard.up('Space');await ack(owner,0);
  assert.equal(await count(owner),1);assert.equal(await count(other),0);
  await poll(()=>other.evaluate(n=>window.latest.state.next>n,event),'shared beat');
  console.log('DANCE_KEYBOARD_REAL_HOST_PASS: non-owner blocked, focused button no duplicate, authoritative beat ACK');
 }else{
  // Unchanged bakery pointer path must still work through shared submit.
  const p=pages[0];await p.getByRole('button',{name:'팥 반죽',exact:true}).click();await ack(p,0);
  await poll(()=>y.evaluate(()=>window.latest.state.raw.includes(0)),'shared dough');
  console.log('BAKERY_POINTER_REGRESSION_PASS');
 }
 if(errors.some(e=>/PAGEERROR|HTTPERROR/.test(e)))throw Error(errors.join('\n'));
 }finally{for(const c of contexts)await c.close();if(host.exitCode===null){const exited=new Promise(r=>host.once('exit',r));host.kill();await exited}await rm(dir,{recursive:true,force:true})}
}
try{for(const game of ['infinite-stairs','dance','fish-bread'])await run(game)}finally{await browser.close()}

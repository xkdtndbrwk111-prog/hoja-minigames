import assert from 'node:assert/strict';import {spawn} from 'node:child_process';
const wait=n=>new Promise(r=>setTimeout(r,n));
const driver=spawn('chromedriver',['--port=19516','--allowed-ips=127.0.0.1'],{stdio:'ignore'});
const sessions=[];
async function wd(path,method='GET',body){const r=await fetch('http://127.0.0.1:19516'+path,{method,headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});const j=await r.json();if(!r.ok||j.value?.error)throw Error(JSON.stringify(j.value));return j.value;}
async function until(fn){let last;for(let i=0;i<160;i++){try{if(await fn())return;}catch(e){last=e;}await wait(100);}throw Error('timeout '+(last||''));}
const exec=(id,script)=>wd('/session/'+id+'/execute/sync','POST',{script,args:[]});
const nav=(id,url)=>wd('/session/'+id+'/url','POST',{url});
async function browser(){const id=(await wd('/session','POST',{capabilities:{alwaysMatch:{browserName:'chrome','goog:chromeOptions':{args:['--headless=new','--no-sandbox','--disable-dev-shm-usage','--window-size=1024,768']}}}})).sessionId;sessions.push(id);return id;}
async function game(game,stage,port,check){
 const base='http://127.0.0.1:'+port;const child=spawn(process.execPath,['multiplayer/suite/server.mjs'],{env:{...process.env,PORT:String(port),HOJA_GAME:game,HOJA_STAGE:stage},stdio:['ignore','pipe','pipe']});
 let admin,log='';child.stdout.on('data',b=>{log+=b;admin=log.match(/Bearer ([a-f0-9]{48})/)?.[1]||admin;});
 async function req(path,key,body={}){const res=await fetch(base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},body:JSON.stringify(body)});const j=await res.json();if(!res.ok)throw Error(JSON.stringify(j));return j;}
 try{
  await until(()=>!!admin);
  const a=sessions[0],b=sessions[1];await Promise.all([nav(a,base),nav(b,base)]);
  await until(async()=>await exec(a,'return document.querySelector("#field").textContent.includes("입장하세요")')&&await exec(b,'return document.querySelector("#field").textContent.includes("입장하세요")'));
  await exec(a,'document.querySelector("#join").click()');await until(async()=>await exec(a,'return document.querySelector("#hud").textContent.startsWith("001")'));
  await exec(b,'document.querySelector("#join").click()');await until(async()=>await exec(b,'return document.querySelector("#hud").textContent.startsWith("002")'));
  await Promise.all([exec(a,'document.querySelector("#ready").click()'),exec(b,'document.querySelector("#ready").click()')]);
  await until(async()=>await exec(a,'return document.querySelector("#hud").textContent.includes("2/2")'));
  await req('start',admin);await until(async()=>await exec(a,'return document.querySelector("#status").textContent==="경기 진행 중"')&&await exec(b,'return document.querySelector("#status").textContent==="경기 진행 중"'));
  const key=async id=>JSON.parse(await exec(id,'return sessionStorage.getItem("hoja-suite-seat-v1")')).key;
  await check({a,b,req,key,base});console.log('PASS two-browser',game);
 }finally{child.kill();}
}
try{
 await until(async()=> (await wd('/status')).ready);await browser();await browser();
 await game('gomoku','std',17901,async({a,b,req,key,base})=>{
  await until(async()=>await exec(a,'return document.querySelector(".hoja-hud-duel:not([hidden])")?.textContent.includes("0")'));await exec(a,'document.querySelector(".grid button").click()');
  await until(async()=> (await req('view',await key(a))).state.board[0]===1);
  await until(async()=> await exec(b,'return document.querySelectorAll(".grid .p1").length===1'));
  await exec(b,'document.querySelectorAll(".grid button")[1].focus();document.querySelectorAll(".grid button")[1].click()');
  await until(async()=> (await req('view',await key(b))).state.board[1]===2);
  const old=await key(a);await nav(a,base);await until(async()=>await exec(a,'return document.querySelectorAll(".grid .p2").length===1'));assert.equal(await key(a),old);
 });
 await game('calc','add',17902,async({a,b,req,key})=>{
  const k=await key(a),v=await req('view',k),[x,y]=v.state.question.text.split(' + ').map(Number),answer=String(x+y);
  await exec(a,'[...document.querySelectorAll(".choices button")].find(b=>b.textContent==='+JSON.stringify(answer)+').click()');await until(async()=> (await req('view',k)).state.score===1);assert.equal((await req('view',await key(b))).state.score,0);await until(async()=>await exec(a,'return document.querySelector(".hoja-hud-score:not([hidden]) .own strong")?.textContent==="1점"'));
 });
 await game('paint','s20',17903,async({a,b,req,key})=>{
  const k=await key(a),other=await key(b);await exec(a,'const c=document.querySelector("canvas");const r=c.getBoundingClientRect();c.dispatchEvent(new PointerEvent("pointerdown",{pointerId:1,clientX:r.left+r.width*.5,clientY:r.top+r.height*.5,bubbles:true}));');
  await until(async()=> (await req('view',k)).state.scores[0]>0);
  await until(async()=> (await req('view',other)).state.scores[0]>0);
  assert.ok(await exec(b,'return !!document.querySelector("canvas")'));
 });
}finally{for(const id of sessions)await wd('/session/'+id,'DELETE').catch(()=>{});driver.kill();}

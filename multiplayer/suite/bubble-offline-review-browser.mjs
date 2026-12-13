// Test the exact offline artifact from file://, including original image assets and actual firing.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {writeFile} from 'node:fs/promises';
const port=19549,wait=ms=>new Promise(r=>setTimeout(r,ms)),driver=spawn('chromedriver',['--port='+port,'--allowed-ips=127.0.0.1'],{stdio:'ignore'});
async function wd(path,method='GET',body){const res=await fetch('http://127.0.0.1:'+port+path,{method,headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});const j=await res.json();if(!res.ok||j.value?.error)throw Error(JSON.stringify(j.value));return j.value;}
async function until(fn){let last;for(let i=0;i<100;i++){try{if(await fn())return;}catch(e){last=e;}await wait(100);}throw Error('offline review timeout '+(last??''));}
let id;try{
 await until(async()=> (await wd('/status')).ready);id=(await wd('/session','POST',{capabilities:{alwaysMatch:{browserName:'chrome','goog:chromeOptions':{args:['--headless=new','--no-sandbox','--disable-dev-shm-usage','--window-size=1280,800']}}}})).sessionId;
 const api=(p,m='GET',b)=>wd('/session/'+id+p,m,b),exec=script=>api('/execute/sync','POST',{script,args:[]});
 await api('/url','POST',{url:pathToFileURL(resolve(process.argv[2])).href});await until(()=>exec('return !!window.__reviewDiagnostics && !!document.querySelector("[data-character=NAHANSANG]")'));
 await until(()=>exec('return [...document.querySelectorAll(".picker-portrait")].length>0&&[...document.querySelectorAll(".picker-portrait")].every(i=>i.complete&&i.naturalWidth>0)'));
 await exec('document.querySelector("[data-character=NAHANSANG]").click()');await until(()=>exec('return __reviewDiagnostics().view.selection.choice==="NAHANSANG"'));
 await exec('document.querySelector("#review-start").click()');await until(()=>exec('return document.querySelectorAll(".survival-marker").length===25&&__reviewDiagnostics().opponentShots>0'));
 const point=await exec('const r=document.querySelector(".bubble-match-canvas").getBoundingClientRect();return {x:Math.round(r.left+r.width*.5),y:Math.round(r.top+r.height*.45)}');
 await api('/actions','POST',{actions:[{type:'pointer',id:'finger',parameters:{pointerType:'mouse'},actions:[{type:'pointerMove',duration:0,x:point.x,y:point.y,origin:'viewport'},{type:'pointerDown',button:0},{type:'pointerUp',button:0}]}]});
 await until(()=>exec('return __reviewDiagnostics().view.field.nextInputSeq>0'));
 assert.equal(await exec('return __reviewDiagnostics().view.field.character'),'NAHANSANG');
 await writeFile(resolve(process.argv[3]),Buffer.from(await api('/screenshot'),'base64'));console.log('PASS portable HTML, original portraits, 25-player HUD, local opponents and actual player shot');
}finally{if(id)await wd('/session/'+id,'DELETE').catch(()=>{});driver.kill();}

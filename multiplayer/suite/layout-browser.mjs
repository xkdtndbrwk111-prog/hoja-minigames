// Real Chromium DOM geometry/input smoke. No production server or external dependencies.
import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';
const wait=n=>new Promise(r=>setTimeout(r,n));
const port=17945,driverPort=19545;
const server=createServer(async(req,res)=>{try{
 if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');return res.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="stylesheet" href="/hud.css"><body style="background:#26313d"><script type="module">import {mountLandscapeGame} from "/landscape-game.mjs";import {mountHud} from "/hud-renderer.mjs";window.releases=[];window.changes=0;window.host=mountLandscapeGame({layout:{axis:"vertical",gameWidth:360,gameHeight:640,slots:{left:{min:60,ideal:120,required:true},right:{min:60,ideal:140,required:true}}},releaseInputs:r=>releases.push(r),onGeometryChange:()=>changes++});const b=document.createElement("button");b.textContent="native";b.style.cssText="position:absolute;left:20%;top:20%;width:40%;height:25%";window.clicks=0;b.onclick=()=>clicks++;host.game.append(b);window.button=b;window.surv=mountHud(host.slots.right,{kind:"survival"});window.snap={round:1,phase:"playing",selfId:"p0",asOf:0,eventSeq:0,events:[],players:Array.from({length:150},(_,i)=>({id:"p"+i,classId:"c"+i%5,classLabel:(i%5+1)+"반",number:Math.floor(i/5)+1,color:"#3779ca",status:"alive"}))};surv.update(snap);window.ready=true;</script>');}
 if(!['/game-layout.mjs','/landscape-game.mjs','/hud-model.mjs','/hud-renderer.mjs','/survival-hud-model.mjs','/survival-hud-renderer.mjs','/hud.css'].includes(req.url)){res.writeHead(404);return res.end();}res.setHeader('Content-Type',req.url.endsWith('.css')?'text/css':'text/javascript');res.end(await readFile(new URL('../platform'+req.url,import.meta.url)));
 }catch(e){res.writeHead(500);res.end(String(e));}});
 await new Promise(r=>server.listen(port,'127.0.0.1',r));
const driver=spawn('chromedriver',['--port='+driverPort,'--allowed-ips=127.0.0.1'],{stdio:'ignore'});
async function wd(path,method='GET',body){const r=await fetch('http://127.0.0.1:'+driverPort+path,{method,headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});const j=await r.json();if(!r.ok||j.value?.error)throw Error(JSON.stringify(j.value));return j.value;}
async function until(fn){let last;for(let i=0;i<100;i++){try{if(await fn())return;}catch(e){last=e;}await wait(100);}throw Error('timeout '+(last||''));}
let id;
try{
 await until(async()=> (await wd('/status')).ready);
 id=(await wd('/session','POST',{capabilities:{alwaysMatch:{browserName:'chrome','goog:chromeOptions':{args:['--headless=new','--no-sandbox','--disable-dev-shm-usage','--window-size=1024,768']}}}})).sessionId;
 const api=(path,method='GET',body)=>wd('/session/'+id+path,method,body);
 const exec=script=>api('/execute/sync','POST',{script,args:[]});
 await api('/url','POST',{url:'http://127.0.0.1:'+port});await until(()=>exec('return window.ready===true'));
 for(const [width,height,rotated] of [[1024,768,false],[480,1000,true],[1100,650,false]]){
  await api('/window/rect','POST',{width,height});await until(()=>exec('host.refresh();return host.geometry.rotated==='+rotated));
  const d=await exec('const r=button.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,p=host.toGamePoint({clientX:x,clientY:y});return {x,y,p,hit:document.elementFromPoint(x,y)===button,rotated:host.geometry.rotated,changes,releases:[...releases],w:host.game.clientWidth,h:host.game.clientHeight,scroll:document.documentElement.style.overflow};');
  assert.ok(d.hit);assert.ok(Math.abs(d.p.x-144)<1&&Math.abs(d.p.y-208)<1);assert.equal(d.rotated,rotated);assert.equal(d.scroll,'hidden');
  await api('/actions','POST',{actions:[{type:'pointer',id:'finger',parameters:{pointerType:'mouse'},actions:[{type:'pointerMove',duration:0,x:Math.round(d.x),y:Math.round(d.y),origin:'viewport'},{type:'pointerDown',button:0},{type:'pointerUp',button:0}]}]});
  assert.ok(await exec('return clicks>0'));
  await until(()=>exec('return !!surv.element.querySelector(".survival-marker.own")'));
  const hud=await exec('const b=surv.element,r=host.slots.right,body=b.querySelector(".survival-body");return {summary:b.querySelector(".survival-summary").textContent,own:!!b.querySelector(".survival-marker.own"),count:b.querySelectorAll(".survival-marker").length,diameter:Number(b.dataset.diameter),markerWidth:b.querySelector(".survival-marker").offsetWidth,within:b.clientWidth<=r.clientWidth&&b.clientHeight<=r.clientHeight,scroll:body.scrollHeight<=body.clientHeight+1};');
  assert.ok(hud.summary.includes('150/150'));assert.ok(hud.own&&hud.within&&hud.scroll&&hud.count<=150&&hud.count>0&&hud.diameter>=16&&hud.markerWidth===hud.diameter);
 }
 assert.ok(await exec('return clicks===3&&releases.filter(x=>x==="geometry").length>=2'));
 const density=await exec('const all=snap.players;snap.players=all.slice(0,10);surv.update(snap);const small=Number(surv.element.dataset.diameter);snap.players=all;surv.update(snap);return {small,dense:Number(surv.element.dataset.diameter),count:surv.element.querySelectorAll(".survival-marker").length};');
 assert.ok(density.dense<density.small);assert.ok(density.count>10);
 const evt=await exec('const p=snap.players[0];p.status="support";snap.asOf=1;snap.eventSeq=1;snap.events=[{round:1,seq:1,type:"eliminate",id:p.id}];surv.update(snap);return {fall:surv.element.querySelectorAll(".survival-fall").length,state:surv.element.querySelector(".survival-marker.own:not(.survival-fall)")?.dataset.status};');
 assert.equal(evt.state,'support');assert.equal(evt.fall,1);
 const defense=await exec('snap.asOf=2;snap.eventSeq=2;snap.events.push({round:1,seq:2,type:"defense",target:"p1",helper:"p0",attackId:1});surv.update(snap);surv.update(snap);return surv.element.querySelector(".survival-notice").textContent;');assert.ok(defense.includes('방어 성공'));
 assert.equal(await exec('surv.destroy();host.destroy();return document.querySelector(".hoja-game-viewport")===null&&document.documentElement.style.overflow===""'),true);
 console.log('PASS landscape shell, rotated native click and inverse canvas mapping, resize/release, teardown');
}finally{if(id)await wd('/session/'+id,'DELETE').catch(()=>{});driver.kill();await new Promise(r=>server.close(r));}

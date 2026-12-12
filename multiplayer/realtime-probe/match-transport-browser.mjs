import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {createMatchServer} from './match-server.mjs';import {bubbleGame} from '../advanced/bubble-game.mjs';
const wait=n=>new Promise(r=>setTimeout(r,n)),dp=19548;const app=createMatchServer({game:bubbleGame({mode:'class',durationMs:30000})}),addr=await app.start(),base='http://127.0.0.1:'+addr.port;
const driver=spawn('chromedriver',['--port='+dp,'--allowed-ips=127.0.0.1'],{stdio:'ignore'}),ids=[];
async function wd(path,method='GET',body){const r=await fetch('http://127.0.0.1:'+dp+path,{method,headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});const j=await r.json();if(!r.ok||j.value?.error)throw Error(JSON.stringify(j.value));return j.value;}
async function until(fn){let last;for(let i=0;i<140;i++){try{if(await fn())return;}catch(e){last=e;}await wait(100);}throw Error('timeout '+(last||''));}
const exec=(id,script)=>wd('/session/'+id+'/execute/sync','POST',{script,args:[]});
function lobbyCheck(){const page=document.querySelector('main'),picker=document.querySelector('.hoja-character-picker'),board=document.querySelector('.match-lobby-presence'),hero=document.querySelector('.picker-hero'),strip=document.querySelector('.picker-grid');return !!(page?.dataset.landscapePage==='true'&&page.clientWidth>=page.clientHeight&&picker&&!picker.hidden&&board&&!board.hidden&&picker.offsetTop===board.offsetTop&&board.offsetLeft>picker.offsetLeft&&hero.offsetTop<strip.offsetTop&&getComputedStyle(hero).gridTemplateColumns.split(' ').length===2);}
async function browser(inv,w,h){const id=(await wd('/session','POST',{capabilities:{alwaysMatch:{browserName:'chrome','goog:chromeOptions':{args:['--headless=new','--no-sandbox','--disable-dev-shm-usage','--window-size='+w+','+h]}}}})).sessionId;ids.push(id);await wd('/session/'+id+'/url','POST',{url:base+'/#entry='+inv.entryToken});await until(()=>exec(id,'return !document.querySelector("#joinForm").hidden&&document.querySelector("#main").dataset.landscapePage==="true"&&document.querySelector("#main").clientWidth>=document.querySelector("#main").clientHeight'));await exec(id,'const n=document.querySelector("#number");if(n.value!==""||!document.querySelector("#join").disabled)throw Error("implicit identity");n.value=[...n.options].find(o=>!o.disabled).value;n.dispatchEvent(new Event("change"));document.querySelector("#name").value="학생";document.querySelector("#join").click()');await until(()=>exec(id,'return !!document.querySelector("[data-character=HOJA]")'));return id;}
try{await until(async()=> (await wd('/status')).ready);const [a,b]=app.room.invitations(),x=await browser(a,1024,768),y=await browser(b,480,1000);
 await until(()=>exec(x,'return document.querySelector(".lobby-counts")?.textContent==="1명 접속 중"'));
 const extra=await browser(a,1024,768);await until(()=>exec(x,'return document.querySelector(".lobby-counts")?.textContent==="2명 접속 중"&&document.querySelectorAll(".lobby-student").length===2'));
 assert.equal(await exec(y,'return document.querySelector(".lobby-counts").textContent'),'1명 접속 중');
 const extraSeat=app.room.roster().find(p=>p.classId==='A'&&p.number===2);assert.ok(extraSeat);
 await wd('/session/'+extra,'DELETE');ids.splice(ids.indexOf(extra),1);
 await until(()=>exec(x,'return document.querySelector(".lobby-counts")?.textContent==="1명 접속 중"&&document.querySelector(".lobby-student[data-online=no]")?.textContent==="2번"'));
 const rel=await fetch(base+'/api/admin/release',{method:'POST',headers:{Authorization:'Bearer '+app.admin,'Content-Type':'application/json'},body:JSON.stringify({sessionId:app.room.sessionId,id:extraSeat.id})});assert.equal(rel.status,200);
 await until(()=>exec(x,'return document.querySelectorAll(".lobby-student").length===1'));
 console.log('LOBBY_LIVE_PRESENCE_PASS same class join, disconnect, release, other class excluded');
 for(const id of [x,y])await until(()=>exec(id,'return ('+lobbyCheck.toString()+')()'));
 // Click a thumbnail through actual transformed browser hit testing, not DOM click().
 const thumb=await exec(y,'const r=document.querySelector("[data-character=NAHANSANG]").getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}');
 await wd('/session/'+y+'/actions','POST',{actions:[{type:'pointer',id:'lobby-finger',parameters:{pointerType:'mouse'},actions:[{type:'pointerMove',duration:0,x:thumb.x,y:thumb.y,origin:'viewport'},{type:'pointerDown',button:0},{type:'pointerUp',button:0}]}]});
 await until(()=>exec(y,'return document.querySelector(".picker-status").textContent.includes("나한상")'));
 for(const [width,height,rotated] of [[1100,650,false],[480,1000,true],[700,460,false]]){await wd('/session/'+y+'/window/rect','POST',{width,height});await until(()=>exec(y,'return document.querySelector("#main").dataset.rotated==="'+rotated+'"&&('+lobbyCheck.toString()+')()&&document.querySelector("[data-character=NAHANSANG]").getAttribute("aria-pressed")==="true"'));}
 await wd('/session/'+y+'/window/rect','POST',{width:480,height:1000});
 await until(()=>exec(y,'return document.querySelector("#main").dataset.rotated==="true"'));
 console.log('LANDSCAPE_ONLY_LOBBY_PASS native and rotated landscape, fixed side panel, thumbnail pointer, choice preserved');
 await exec(x,'document.querySelector("[data-character=NAHANSANG]").click()');await until(()=>exec(x,'return document.querySelector(".picker-status").textContent.includes("나한상")'));
 const resp=await fetch(base+'/api/admin/prepare',{method:'POST',headers:{Authorization:'Bearer '+app.admin,'Content-Type':'application/json'},body:JSON.stringify({delayMs:400})});assert.equal(resp.status,200);
 for(const id of ids)await until(()=>exec(id,'return !!document.querySelector(".bubble-match-canvas")&&!!document.querySelector(".survival-marker.own")'));
 assert.equal(await exec(x,'return document.querySelector(".bubble-character").alt'),'나한상');assert.equal(await exec(y,'return document.querySelector(".hoja-game-landscape").dataset.rotated'),'true');
 const point=await exec(y,'const r=document.querySelector("canvas").getBoundingClientRect();return {x:Math.round(r.left+r.width*.5),y:Math.round(r.top+r.height*.5)}');await wd('/session/'+y+'/actions','POST',{actions:[{type:'pointer',id:'finger',parameters:{pointerType:'mouse'},actions:[{type:'pointerMove',duration:0,x:point.x,y:point.y,origin:'viewport'},{type:'pointerDown',button:0},{type:'pointerUp',button:0}]}]});
 const seat=app.room.roster().find(p=>p.classId==='B');await until(()=>app.room.view(seat.id).field.nextInputSeq===1);
 await wd('/session/'+x+'/refresh','POST',{});await until(()=>exec(x,'return document.querySelector(".bubble-character")?.alt==="나한상"'));assert.equal(app.room.roster().length,2);console.log('PASS two actual browser students, class invitation, teacher start, portrait fire, reload reconnect');
}finally{for(const id of ids)await wd('/session/'+id,'DELETE').catch(()=>{});driver.kill();await app.close();}

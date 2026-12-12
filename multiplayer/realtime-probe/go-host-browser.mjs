import assert from 'node:assert/strict';import {spawn} from 'node:child_process';
const wait=n=>new Promise(r=>setTimeout(r,n)),dp=19549;const proc=spawn(new URL('../go-engine-probe/engine-linux-amd64',import.meta.url).pathname,['serve'],{stdio:['ignore','pipe','inherit']});let output='';const ready=new Promise((resolve,reject)=>{proc.stdout.on('data',d=>{output+=d;const m=output.match(/GO_HOST_READY ([^ ]+) ([a-f0-9]+)\n/);if(m)resolve(m);});proc.once('exit',c=>reject(Error('host exited '+c)));});const [,addr,admin]=await Promise.race([ready,wait(10000).then(()=>{throw Error('host startup timeout');})]),base='http://'+addr;async function teacher(path,data={}){const r=await fetch(base+'/api/admin/'+path,{method:'POST',headers:{Authorization:'Bearer '+admin,'Content-Type':'application/json'},body:JSON.stringify(data)});assert.equal(r.status,200);return r.json();}
const driver=spawn('chromedriver',['--port='+dp,'--allowed-ips=127.0.0.1'],{stdio:'ignore'}),ids=[];
async function wd(path,method='GET',body){const r=await fetch('http://127.0.0.1:'+dp+path,{method,headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});const j=await r.json();if(!r.ok||j.value?.error)throw Error(JSON.stringify(j.value));return j.value;}
async function until(fn){let last;for(let i=0;i<300;i++){try{if(await fn())return;}catch(e){last=e;}await wait(100);}throw Error('timeout '+(last||''));}
const exec=(id,script)=>wd('/session/'+id+'/execute/sync','POST',{script,args:[]});
async function browser(inv,w,h){const id=(await wd('/session','POST',{capabilities:{alwaysMatch:{browserName:'chrome','goog:chromeOptions':{args:['--headless=new','--no-sandbox','--disable-dev-shm-usage','--window-size='+w+','+h]}}}})).sessionId;ids.push(id);await wd('/session/'+id+'/url','POST',{url:base+'/#entry='+inv.entryToken});await until(()=>exec(id,'return !document.querySelector("#joinForm").hidden'));await exec(id,'document.querySelector("#name").value="학생";document.querySelector("#join").click()');await until(()=>exec(id,'return !!document.querySelector("[data-character=HOJA]")'));return id;}
try{await until(async()=> (await wd('/status')).ready);let teach=(await wd('/session','POST',{capabilities:{alwaysMatch:{browserName:'chrome','goog:chromeOptions':{args:['--headless=new','--no-sandbox','--disable-dev-shm-usage','--window-size=1000,900']}}}})).sessionId;ids.push(teach);
 await wd('/session/'+teach+'/url','POST',{url:base+'/teacher.html'});
 await exec(teach,'document.querySelector("#token").value='+JSON.stringify(admin)+';document.querySelector("#auth button").click()');
 await until(()=>exec(teach,'return document.querySelector("#connection").textContent.includes("연결됨")&&document.querySelectorAll("#invites a").length===2'));
 await exec(teach,'document.querySelector("#mode").value="class";document.querySelector("#duration").value=20;document.querySelector("#seats1").value=2;document.querySelector("#seats2").value=1;document.querySelector("#expected").value=3;document.querySelector("#linked1").value="1,학생가\\n3,학생나";document.querySelector("#setup button").click()');
 await until(()=>exec(teach,'return document.querySelector("#roster-summary").textContent.includes("목표 3명")'));
 const [a,b]=(await teacher('invitations')).classes,x=await browser(a,1024,768),y=await browser(b,480,1000);
 await until(()=>exec(teach,'return document.querySelector("#roster-summary").textContent.includes("2명 입장")&&document.querySelector("#roster").textContent.includes("학생가")'));
 await until(()=>exec(x,'return !document.querySelector("#editSeat").hidden&&document.querySelector("#identity").textContent.includes("학생가")'));
 await exec(x,'document.querySelector("#editSeat").click()');
 await until(()=>exec(x,'return !document.querySelector("#entry").hidden&&!document.querySelector("#joinForm").hidden&&document.querySelector("#nameLabel").hidden&&document.querySelector("#number").value==="1"'));
 await exec(x,'document.querySelector("#number").value="3";document.querySelector("#join").click()');
 await until(()=>exec(x,'return document.querySelector("#entry").hidden&&document.querySelector("#identity").textContent.includes("학생나")'));
 await until(()=>exec(y,'return !document.querySelector("#editSeat").hidden'));
 await exec(y,'document.querySelector("#editSeat").click()');
 await until(()=>exec(y,'return !document.querySelector("#entry").hidden&&!document.querySelector("#nameLabel").hidden&&document.querySelector("#name").value==="학생"'));
 await exec(y,'document.querySelector("#name").value="수정";document.querySelector("#join").click()');
 await until(()=>exec(y,'return document.querySelector("#entry").hidden&&document.querySelector("#identity").textContent.includes("수정")'));
 await until(()=>exec(teach,'return document.querySelector("#roster").textContent.includes("학생나")&&document.querySelector("#roster").textContent.includes("수정")&&!document.querySelector("#roster").textContent.includes("학생가")'));
 assert.equal((await fetch(base+'/api/admin/teacher-status',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})).status,403);
 assert.ok(!(await teacher('status')).roster.some(p=>'name' in p));
 assert.equal((await fetch(base+'/api/admin/setup',{method:'POST',headers:{Authorization:'Bearer '+admin,'Content-Type':'application/json'},body:JSON.stringify({sessionId:(await teacher('teacher-status')).sessionId,mode:'individual',classes:[{label:'1반',capacity:3}],durationMs:10000,expected:null})})).status,400);
 await exec(x,'document.querySelector("[data-character=NAHANSANG]").click()');await until(()=>exec(x,'return document.querySelector(".picker-status").textContent.includes("나한상")'));
 await exec(teach,'document.querySelector("#start").click()');
 for(const id of [x,y])await until(()=>exec(id,'return !!document.querySelector(".bubble-match-canvas")&&!!document.querySelector(".survival-marker.own")'));
 assert.equal(await exec(x,'return document.querySelector(".bubble-character").alt'),'나한상');assert.equal(await exec(y,'return document.querySelector(".hoja-game-landscape").dataset.rotated'),'true');
 const before=(await teacher('teacher-status'));assert.equal(before.phase,'playing');assert.ok(before.scoreboard.remainingMs>0);assert.equal(before.scoreboard.players.length,2);assert.ok(before.scoreboard.players.every(p=>Number.isFinite(p.score)&&p.status==='alive'));
 // Teacher browser is gone for the student's real pointer input; no teacher heartbeat or ownership.
 await wd('/session/'+teach,'DELETE');ids.splice(ids.indexOf(teach),1);
 await exec(y,'const original=WebSocket.prototype.send;WebSocket.prototype.send=function(raw){const m=JSON.parse(raw);if(m.type==="input"){window.testInput=m;this.addEventListener("message",function onAck(e){const r=JSON.parse(e.data);if(r.type==="ack"&&r.requestId===m.requestId){window.testAck=r;this.removeEventListener("message",onAck);}});}return original.call(this,raw);};');
 const point=await exec(y,'const r=document.querySelector("canvas").getBoundingClientRect();return {x:Math.round(r.left+r.width*.5),y:Math.round(r.top+r.height*.5)}');await wd('/session/'+y+'/actions','POST',{actions:[{type:'pointer',id:'finger',parameters:{pointerType:'mouse'},actions:[{type:'pointerMove',duration:0,x:point.x,y:point.y,origin:'viewport'},{type:'pointerDown',button:0},{type:'pointerUp',button:0}]}]});
 await until(()=>exec(y,'return window.testAck?.accepted===true&&window.testInput?.action==="fire"'));
 await wait(1500);
 const after=await teacher('teacher-status');assert.equal(after.sessionId,before.sessionId);assert.equal(after.round,before.round);assert.equal(after.phase,'playing');assert.ok(after.scoreboard.remainingMs<before.scoreboard.remainingMs-1000);assert.equal(after.connected,2);
 teach=(await wd('/session','POST',{capabilities:{alwaysMatch:{browserName:'chrome','goog:chromeOptions':{args:['--headless=new','--no-sandbox','--disable-dev-shm-usage','--window-size=1000,900']}}}})).sessionId;ids.push(teach);
 await wd('/session/'+teach+'/url','POST',{url:base+'/teacher.html'});
 await exec(teach,'document.querySelector("#token").value='+JSON.stringify(admin)+';document.querySelector("#auth button").click()');
 await until(()=>exec(teach,'return document.querySelector("#phase").textContent.includes("남은 시간")&&document.querySelector("#roster").textContent.includes("학생나")&&document.querySelector("#roster").textContent.includes("점")'));
 console.log('TEACHER_DISCONNECT_PASS teacher browser closed, actual student fire ACK, same session and round, countdown advanced, new teacher browser recovered scoreboard');
 await wd('/session/'+x+'/refresh','POST',{});await until(()=>exec(x,'return document.querySelector(".bubble-character")?.alt==="나한상"'));assert.equal((await teacher('status')).roster.length,2);await until(()=>exec(teach,'return document.querySelector("#result-status").textContent.includes("1개 저장 결과")&&document.querySelector("#results").textContent.includes("미정산")'));assert.equal((await teacher('results')).results[0].acked,false);console.log('GO_HOST_BROWSER_PASS mixed linked/manual admission correction, teacher roster, start below target, rotated fire ACK, reload reconnect, durable read-only result');
}finally{for(const id of ids)await wd('/session/'+id,'DELETE').catch(()=>{});driver.kill();proc.kill();}

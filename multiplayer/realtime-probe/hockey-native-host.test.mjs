// Actual goja host + WebSocket, loopback only. No P5/LAN capability.
import {spawn} from 'node:child_process';import assert from 'node:assert/strict';import {WebSocket} from 'ws';import {mkdtemp,rm,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {fileURLToPath} from 'node:url';
const dir=await mkdtemp(join(tmpdir(),'hoja-hockey-')),bin=fileURLToPath(new URL('../go-engine-probe/engine-linux-amd64',import.meta.url)),wait=ms=>new Promise(r=>setTimeout(r,ms)),clients=[];
const p=spawn(bin,['serve'],{env:{...process.env,HOJA_HOST_GAME:'air-hockey',HOJA_HOST_SEATS:'2',HOJA_HOCKEY_LOOPBACK_CANDIDATE:'1',HOJA_RESULT_DIR:dir,HOJA_STUDENT_BIND:'',HOJA_POOL_CONFIG:'',HOJA_CONTROL_CONFIG:''},stdio:['ignore','pipe','pipe']});let out='',err='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);
async function until(fn,stage,ms=20000){const end=Date.now()+ms;while(Date.now()<end){if(p.exitCode!==null)throw Error('host exit: '+err.slice(-2000));const v=await fn();if(v)return v;await wait(40)}throw Error('timeout '+stage+' '+err.slice(-1000))}
let base,admin;
async function post(path,body={},auth=false){const r=await fetch(base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+admin}:{})},body:JSON.stringify(body)});return {status:r.status,body:await r.json()}}
async function must(path,body,auth=false){const r=await post(path,body,auth);assert.equal(r.status,200,path);return r.body}
function peer(cred){const q={view:null,acks:new Map(),ws:new WebSocket(base.replace('http:','ws:')+'/match',{origin:base})};clients.push(q);q.ws.on('open',()=>q.ws.send(JSON.stringify({type:'hello',version:1,sessionId:cred.sessionId,playerToken:cred.playerToken})));q.ws.on('error',()=>{});q.ws.on('message',d=>{const v=JSON.parse(d);if(v.view)q.view=v.view;if(v.type==='welcome')q.welcome=v;if(v.type==='ack')q.acks.set(v.requestId,v.accepted)});return q}
const send=(q,id,input)=>q.ws.send(JSON.stringify({type:'input',requestId:id,round:1,input}));
try{
 const m=await until(()=>out.match(/GO_HOST_READY ([^ ]+) ([a-f0-9]+)\n/),'ready');base='http://'+m[1];admin=m[2];
 assert.equal((await fetch(base+'/')).status,503);assert.equal((await post('admin/invitations')).status,403);
 const inv=(await must('admin/invitations',{},true)).classes[0],a=await must('join',{entryToken:inv.entryToken,number:1,name:'가'}),b=await must('join',{entryToken:inv.entryToken,number:2,name:'나'});
 let x=peer(a),y=peer(b);await until(()=>x.view?.phase==='waiting'&&y.view?.phase==='waiting','waiting');
 x.ws.send(JSON.stringify({type:'choice',requestId:1,round:1,character:'HOJA'}));y.ws.send(JSON.stringify({type:'choice',requestId:1,round:1,character:'SUMAKSAE'}));
 await until(()=>x.acks.get(1)&&y.acks.get(1),'choice');await must('admin/prepare',{delayMs:300},true);
 await until(()=>x.view?.phase==='playing'&&y.view?.phase==='playing','playing');assert.deepEqual(x.view.meta.characters,['HOJA','SUMAKSAE']);assert.equal(x.view.meta.w,1440);assert.equal(x.view.side,0);assert.equal(y.view.side,1);assert.equal(x.welcome.inputSequenceStart,0);assert.equal(x.view.meta.presentationVersion,2);assert.equal(x.view.field.state.gc.length,2);assert.ok('sa' in x.view.field.state&&'ss' in x.view.field.state&&'phd' in x.view.field.state);
 const initial=x.view.field.state.m[0][1];send(x,2,{seq:0,s:[[performance.now(),200,100]]});await until(()=>x.acks.has(2),'input ACK');assert.equal(x.acks.get(2),true);await until(()=>Math.abs(x.view.field.state.m[0][1]-initial)>20,'authoritative mallet motion');
 send(x,3,{seq:0,s:[[performance.now(),100,100]]});await until(()=>x.acks.has(3),'replay ACK');assert.equal(x.acks.get(3),false);
 const priorX=x;x=peer(a);await until(()=>x.welcome&&x.view?.phase==='playing','active socket replacement');assert.equal(x.welcome.inputSequenceStart,0);assert.equal(x.view.field.state.st,'live');assert.equal(x.view.selfId,a.id);
 send(x,1,{seq:0,s:[[0,230,330]]});await until(()=>x.acks.has(1),'replacement reset ACK');assert.equal(x.acks.get(1),true);await until(()=>priorX.ws.readyState===WebSocket.CLOSED,'previous socket fenced');
 y.ws.terminate();await until(()=>x.view.field.state.st==='paused','paused');const clock=x.view.field.state.cl;await wait(250);assert.equal(x.view.field.state.cl,clock);
 y=peer(b);await until(()=>y.view?.field?.state?.st==='resume','reconnect countdown');assert.equal(y.view.selfId,b.id);await until(()=>x.view.field.state.st==='live','resumed',8000);
 send(y,1,{seq:0,s:[[performance.now(),1300,650]]});await until(()=>y.acks.has(1),'reset sequence');assert.equal(y.acks.get(1),true);
 y.ws.terminate();await until(()=>x.view?.phase==='finished','pending timeout',22000);
 const rs=(await must('admin/results',{},true)).results;assert.equal(rs.length,1);const r=rs[0];assert.equal(r.result.decision,'pending');assert.equal(r.result.winnerId,null);assert.ok(r.result.rows.every(v=>v.outcome==='undecided'));assert.equal(JSON.parse(await readFile(join(dir,r.resultId+'.json'),'utf8')).digest,r.digest);
 await must('admin/results/ack',{resultId:r.resultId,digest:r.digest},true);assert.equal((await must('admin/results',{},true)).results[0].acked,true);
 console.log('HOCKEY_NATIVE_LOOPBACK_PASS actual canonical goja, 2 WS seats, choice, input, replay, reconnect, timeout pending, durable ACK');
}finally{for(const c of clients)c.ws.terminate();if(p.exitCode===null){const exited=new Promise(r=>p.once('exit',r));p.kill();await exited}await rm(dir,{recursive:true,force:true})}

// Single HTTP listener, one class entry, 20 real WS clients, 10 isolated duels.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {WebSocket} from 'ws';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=await mkdtemp(join(tmpdir(),'hoja-hockey-class-')),wait=ms=>new Promise(r=>setTimeout(r,ms));
const p=spawn(fileURLToPath(new URL('../go-engine-probe/engine-linux-amd64',import.meta.url)),['serve-hockey-class'],{env:{...process.env,HOJA_HOCKEY_CLASS_LOOPBACK:'1',HOJA_HOST_SEATS:'20',HOJA_RESULT_DIR:dir,HOJA_STUDENT_BIND:'',HOJA_POOL_CONFIG:'',HOJA_CONTROL_CONFIG:''},stdio:['ignore','pipe','pipe']});
let out='',err='',base,admin;const clients=[];p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);
async function until(fn,label,ms=25000){const end=Date.now()+ms;while(Date.now()<end){if(p.exitCode!==null)throw Error('host exit '+err.slice(-2000));const v=await fn();if(v)return v;await wait(25)}throw Error('timeout '+label+' '+err.slice(-2000))}
async function post(path,body={},auth=false,expected=200){const r=await fetch(base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+admin}:{})},body:JSON.stringify(body)});assert.equal(r.status,expected,path);return r.json()}
function peer(cred){const q={view:null,acks:new Map(),ws:new WebSocket(base.replace('http:','ws:')+'/match',{origin:base})};clients.push(q);q.ws.on('error',()=>{});q.ws.on('open',()=>q.ws.send(JSON.stringify({type:'hello',version:1,sessionId:cred.sessionId,playerToken:cred.playerToken})));q.ws.on('message',d=>{const v=JSON.parse(d);if(v.view)q.view=v.view;if(v.type==='fatal')q.fatal=true;if(v.type==='ack')q.acks.set(v.requestId,v.accepted)});return q}
try{
 const ready=await until(()=>out.match(/GO_HOCKEY_CLASS_READY ([^ ]+) ([a-f0-9]+)\n/),'ready');base='http://'+ready[1];admin=ready[2];
 const inv=(await post('admin/invitations',{},true)).classes[0],entryToken=inv.entryToken;
 assert.equal((await post('invitation',{entryToken})).numbers.length,20);await post('admin/prepare',{delayMs:600},true,400);
 const seats=await Promise.all(Array.from({length:20},(_,i)=>post('join',{entryToken,number:i+1,name:'T'+(i+1)})));
 assert.equal(new Set(seats.map(x=>x.sessionId)).size,10);
 for(let i=0;i<20;i+=2){assert.equal(seats[i].sessionId,seats[i+1].sessionId);assert.equal(seats[i].number,i+1)}
 await post('join',{entryToken,number:1,name:'dup'},false,400);
 await post('self',{sessionId:seats[2].sessionId,playerToken:seats[0].playerToken},false,400);
 const invalid=peer({...seats[0],sessionId:seats[2].sessionId});await until(()=>invalid.fatal,'wrong duel token');invalid.ws.terminate();
 const peers=seats.map(peer);await until(()=>peers.every(q=>q.view?.phase==='waiting'),'all seats connected');
 for(const q of peers)q.ws.send(JSON.stringify({type:'choice',requestId:1,round:1,character:'HOJA'}));
 await until(()=>peers.every(q=>q.acks.get(1)===true),'choice');
 await post('admin/prepare',{delayMs:600},true);
 await until(()=>peers.every(q=>q.view?.phase==='playing'),'all duels playing');
 for(let i=0;i<20;i++){const q=peers[i];assert.equal(q.view.selfId,seats[i].id);assert.equal(q.view.side,i%2);q.ws.send(JSON.stringify({type:'input',requestId:2,round:1,input:{seq:0,s:[[performance.now(),i%2?1200:200,200+i*10]]}}))}
 await until(()=>peers.every(q=>q.acks.get(2)===true),'all inputs');
 peers[19].ws.terminate();await until(()=>peers[18].view?.field?.state?.st==='paused','one pair paused');
 assert.ok(peers.slice(0,18).every(q=>q.view.field.state.st==='live'));
 const before=peers[0].view.field.state.t;await until(()=>peers[0].view.field.state.t>before+120,'other duels continue');
 await until(()=>peers[18].view?.phase==='finished','pair timeout',23000);
 const results=(await post('admin/results',{},true)).results;assert.equal(results.length,1);assert.equal(results[0].sessionId,seats[18].sessionId);assert.equal(results[0].result.decision,'pending');assert.deepEqual(results[0].result.rows.map(r=>r.number),[19,20]);
 await post('admin/results/ack',{resultId:results[0].resultId,digest:results[0].digest},true);assert.equal((await post('admin/results',{},true)).results[0].acked,true);
 assert.equal((await post('admin/teacher-status',{},true)).matches.length,10);
 console.log('HOCKEY_CLASS20_LOOPBACK_PASS one invitation, one listener, 20 students, 10 isolated duels, wrong-token rejection, independent pause, durable result/ACK');
}finally{for(const q of clients)q.ws.terminate();if(p.exitCode===null){const exited=new Promise(r=>p.once('exit',r));p.kill();await exited}await rm(dir,{recursive:true,force:true})}

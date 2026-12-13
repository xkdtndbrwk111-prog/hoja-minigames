// Real embedded Go host + independent WS clients; one loopback process per game.
// No P5 capability exposure or student LAN; all synthetic seats.
import {spawn} from 'node:child_process';import assert from 'node:assert/strict';import {WebSocket} from 'ws';import {mkdtemp,rm,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {fileURLToPath} from 'node:url';import {createMatchTransport} from '../platform/match-transport.mjs';
const bin=fileURLToPath(new URL('../go-engine-probe/engine-linux-amd64',import.meta.url)),wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,stage,ms=15000){const end=Date.now()+ms;while(Date.now()<end){if(await fn())return;await wait(40)}throw Error('timeout '+stage)}
async function run(game,n){
 const dir=await mkdtemp(join(tmpdir(),'hoja-extra-')),p=spawn(bin,['serve'],{env:{...process.env,HOJA_HOST_GAME:game,HOJA_HOST_SEATS:String(n),HOJA_RESULT_DIR:dir,HOJA_STUDENT_BIND:'',HOJA_POOL_CONFIG:'',HOJA_CONTROL_CONFIG:''},stdio:['ignore','pipe','pipe']}),clients=[];let stdout='',stderr='';p.stdout.on('data',b=>stdout+=b);p.stderr.on('data',b=>stderr+=b);
 let base,admin;
 async function post(path,body={},auth=false){const r=await fetch(base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+admin}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(6000)});return {status:r.status,body:await r.json()}}
 async function must(path,body,auth=false){const x=await post(path,body,auth);assert.equal(x.status,200,game+' '+path);return x.body}
 function connect(seat){const c={view:null,status:null,sockets:[]};class Captured extends WebSocket{constructor(url){super(url,{origin:base});c.sockets.push(this)}}c.transport=createMatchTransport({url:base.replace('http:','ws:')+'/match',sessionId:seat.sessionId,playerToken:seat.playerToken,WebSocket:Captured,onView:v=>c.view=v,onStatus:s=>c.status=s});clients.push(c);c.transport.start();return c}
 try{
  await until(()=>{if(p.exitCode!==null)throw Error(game+' early host exit');return /GO_HOST_READY ([^ ]+) ([a-f0-9]+)\n/.test(stdout)},'host');const m=stdout.match(/GO_HOST_READY ([^ ]+) ([a-f0-9]+)\n/);base='http://'+m[1];admin=m[2];
  assert.equal((await(await fetch(base+'/api/config')).json()).gameId,game);assert.match(await(await fetch(base+'/')).text(),/native-player.mjs/);assert.equal((await fetch(base+'/multiplayer/classroom-probe/native-player.mjs')).status,200);
  assert.equal((await post('admin/invitations')).status,403);assert.equal((await post('admin/setup',{},true)).status,400);
  const inv=(await must('admin/invitations',{},true)).classes;assert.equal(inv.length,1);
  const seats=[];for(let i=1;i<=n;i++)seats.push(await must('join',{entryToken:inv[0].entryToken,number:i,name:'가'+i}));assert.equal((await post('join',{entryToken:inv[0].entryToken,number:1,name:'나'})).status,400);
  const peers=seats.map(connect);await until(()=>peers.every(c=>c.view?.phase==='waiting'),'waiting');
  await must('admin/prepare',{delayMs:300},true);await until(()=>peers.every(c=>c.view?.phase==='playing'),'playing');
  const a=peers[0],b=peers.at(-1);let seq=0;
  if(game==='infinite-stairs'){const v=a.view.state;const value=v.path[0]===v.dir?'forward':'turn';assert.equal((await a.transport.input({round:1,seq:seq++,action:{value},score:99999})).accepted,true);await until(()=>a.view.state.score===1&&b.view.position.rows.some(r=>r.floor===1),'real floor');}
  if(game==='fish-bread'){assert.equal((await b.transport.input({round:1,seq:0,action:{type:'prep',fill:0}})).accepted,false);assert.equal((await a.transport.input({round:1,seq:seq++,action:{type:'prep',fill:0}})).accepted,true);await until(()=>b.view.state.raw.includes(0),'shared actual dough');}
  if(game==='dance'){const e=a.view.state.event;const owner=peers[e.owner];await until(()=>owner.view.state.time>=e.at-.035,'dance event',15000);const ack=await owner.transport.input({round:1,seq:0,action:{type:'tap',event:owner.view.state.next}});assert.equal(ack.accepted,true);}
  const rev=a.view.revision;a.sockets.at(-1).terminate();await until(()=>a.sockets.length>=2&&a.status==='connected'&&a.view.revision>rev,'reconnect');assert.equal(a.view.selfId,seats[0].id);
  await until(()=>peers.every(c=>c.view?.phase==='finished'),'complete',150000);
  const records=(await must('admin/results',{},true)).results;assert.equal(records.length,1);const r=records[0];assert.equal(r.gameId,game);assert.equal(r.result.gameId,game);assert.equal(r.result.rows.length,n);assert.equal(r.acked,false);if(game==='infinite-stairs'){assert.equal(r.result.rows[0].score,1);assert.equal(r.result.rows[0].rank,1)}else assert.ok(r.result.rows.every(x=>x.score===undefined&&x.rank===undefined));
  const saved=JSON.parse(await readFile(join(dir,r.resultId+'.json'),'utf8'));assert.equal(saved.digest,r.digest);await must('admin/results/ack',{resultId:r.resultId,digest:r.digest},true);assert.equal((await must('admin/results',{},true)).results[0].acked,true);
  console.log('EXTRA_NATIVE_PASS '+game+' seats='+n+' actual WS admission, inputs, reconnect and durable game outcome');
 }finally{for(const c of clients)c.transport.close();if(p.exitCode===null){const exited=new Promise(r=>p.once('exit',r));p.kill();await exited}await rm(dir,{recursive:true,force:true});}
}
await Promise.all([run('infinite-stairs',2),run('fish-bread',2),run('fish-bread',4),run('dance',2)]);

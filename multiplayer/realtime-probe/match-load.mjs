// Separate server process and real local HTTP/WebSocket peers, actual Bubble engine.
import {fork} from 'node:child_process';import {WebSocket} from 'ws';import assert from 'node:assert/strict';import {writeFile} from 'node:fs/promises';import {createRosterDecoder} from '../platform/match-wire.mjs';import {B_MAXANG} from '../../src/shared/bubble-rules.mjs';
const wait=ms=>new Promise(r=>setTimeout(r,ms)),duration=Number(process.env.LOAD_MS||5000),sizes=(process.env.LOAD_SIZES||'10,30,60,100,150').split(',').map(Number);
async function until(f,ms=15000){const end=performance.now()+ms;while(performance.now()<end){if(f())return;await wait(20);}throw Error('timeout');}
const pct=(a,p)=>a.length?a.slice().sort((a,b)=>a-b)[Math.min(a.length-1,Math.ceil(a.length*p)-1)]:null;
async function run(n,cache){
 const proc=fork(new URL('./match-load-worker.mjs',import.meta.url),[],{env:{...process.env,LOAD_N:String(n),LOAD_CACHE:cache?'1':'0'},stdio:['ignore','inherit','inherit','ipc']});const messages=new Map(),peers=[];proc.on('message',m=>messages.set(m.type,m));let exited=false;proc.on('exit',()=>exited=true);
 try{await until(()=>messages.has('ready')||exited);assert.ok(!exited);const {port,admin}=messages.get('ready'),base='http://127.0.0.1:'+port;
 async function post(path,data,teacher=false){const r=await fetch(base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(teacher?{Authorization:'Bearer '+admin}:{})},body:JSON.stringify(data)});const v=await r.json();assert.ok(r.ok,JSON.stringify(v));return v;}
 const inv=(await post('admin/invitations',{},true)).classes;
 // Controlled batches avoid OS HTTP connection limits becoming a fake game limit.
 const seats=[];for(let i=0;i<n;i+=15)seats.push(...await Promise.all(Array.from({length:Math.min(15,n-i)},(_,j)=>{const k=i+j;return post('join',{entryToken:inv[Math.floor(k/30)].entryToken,number:k%30+1,name:'학생'});})));
 for(const [i,seat] of seats.entries()){
  const ws=new WebSocket('ws://127.0.0.1:'+port+'/match',{origin:base}),decoder=createRosterDecoder(),p={ws,view:null,request:0,seq:0,sent:0,accepted:0,rejected:0,settled:0,lastField:0,ack:[],state:0,lastState:null,gaps:[],pending:null,closed:false,invalid:null};peers.push(p);
  ws.on('open',()=>ws.send(JSON.stringify({type:'hello',version:1,sessionId:seat.sessionId,playerToken:seat.playerToken,rosterCache:cache})));
  ws.on('error',e=>p.invalid=String(e));ws.on('close',()=>p.closed=true);
  ws.on('message',buf=>{try{const m=JSON.parse(buf);if(m.view){const v=decoder.decode(m.view);if(v.selfId!==seat.id)throw Error('seat mismatch');p.view=v;for(const e of v.field?.events??[])if(e.seq>p.lastField&&e.type==='settle')p.settled++;p.lastField=Math.max(p.lastField,v.field?.eventSeq??0);}
   if(m.type==='state'&&p.measuring){p.state++;const at=performance.now();if(p.lastState!==null)p.gaps.push(at-p.lastState);p.lastState=at;}
   if(m.type==='ack'&&p.pending&&m.requestId===p.pending.id){p.ack.push(performance.now()-p.pending.at);if(m.accepted)p.accepted++;else p.rejected++;p.pending=null;}
   if(m.type==='fatal')p.invalid='fatal';
  }catch(e){p.invalid=String(e);}});
 }
 await until(()=>peers.every(p=>p.view?.phase==='waiting'));await post('admin/prepare',{delayMs:100},true);await until(()=>peers.every(p=>p.view?.phase==='playing'));
 proc.send('begin');await until(()=>messages.has('begun'));for(const p of peers)p.measuring=true;const start=performance.now();let next=0;
 while(performance.now()-start<duration){const now=performance.now()-start;
  for(let i=0;i<peers.length;i++){const p=peers[i];if(p.closed||p.pending||p.view?.phase!=='playing'||p.view.field?.shot||now<(p.nextAt??i%20*9))continue;const id=++p.request;p.pending={id,at:performance.now()};p.sent++;p.nextAt=now+250;p.ws.send(JSON.stringify({type:'input',requestId:id,round:1,seq:p.seq++,action:'fire',angle:Math.sin((i+1)*1.7+p.seq*1.31)*B_MAXANG*.65}));}
  await wait(15);
 }
 await until(()=>peers.every(p=>!p.pending),3000);proc.send('end');await until(()=>messages.has('result'));const m=messages.get('result'),sum=k=>peers.reduce((a,p)=>a+p[k],0),all=k=>peers.flatMap(p=>p[k]);assert.equal(m.fault,null);assert.equal(m.connected,n);assert.ok(peers.every(p=>!p.invalid&&!p.closed&&p.accepted>0&&p.settled>0),JSON.stringify(peers.filter(p=>p.invalid||p.closed||!p.accepted||!p.settled).map(p=>({invalid:p.invalid,closed:p.closed,accepted:p.accepted,settled:p.settled}))));assert.equal(sum('sent'),sum('accepted')+sum('rejected'));
 return {n,mode:cache?'cached':'full',...m,sent:sum('sent'),accepted:sum('accepted'),rejected:sum('rejected'),settled:sum('settled'),ackP95Ms:pct(all('ack'),.95),ackP99Ms:pct(all('ack'),.99),stateGapP95Ms:pct(all('gaps'),.95),stateHzPerSeat:sum('state')/n/(m.elapsedMs/1000),stateBytesPerSec:m.stateBytes/(m.elapsedMs/1000),totalBytesPerSec:m.bytes/(m.elapsedMs/1000)};
 }finally{for(const p of peers)p.ws.terminate();if(!exited){proc.send('stop');await Promise.race([new Promise(r=>proc.once('exit',r)),wait(3000)]);if(!exited)proc.kill();}}
}
const results=[];for(const n of sizes)for(const cache of [false,true]){const row=await run(n,cache);results.push(row);console.log('LOAD_RESULT '+JSON.stringify(row));}
for(const n of sizes){const full=results.find(r=>r.n===n&&r.mode==='full'),cached=results.find(r=>r.n===n&&r.mode==='cached');const reduction=100*(1-cached.stateBytesPerSec/full.stateBytesPerSec);console.log('LOAD_COMPARE '+JSON.stringify({n,stateReductionPct:reduction,fullBps:full.stateBytesPerSec,cachedBps:cached.stateBytesPerSec,fullCPU:full.cpuPct,cachedCPU:cached.cpuPct}));assert.ok(reduction>20,'roster caching should reduce repeated state bytes');}
await writeFile('match-load-results.json',JSON.stringify({durationMs:duration,scope:'Linux CI loopback, isolated Node server process; no physical Wi-Fi or S25',results},null,2));

// Actual HTTP on loopback, 100 synthetic sessions, serial per-client 5 Hz.
import {spawn} from 'node:child_process';import {performance} from 'node:perf_hooks';import assert from 'node:assert/strict';
const count=100,rate=5,seconds=30,base='http://127.0.0.1:17888',wait=ms=>new Promise(r=>setTimeout(r,Math.max(0,ms)));
const child=spawn(process.execPath,['multiplayer/server.mjs'],{env:{...process.env,PORT:'17888',HOJA_HOST:'127.0.0.1',HOJA_CAPACITY:'100'},stdio:['ignore','pipe','pipe']});
let logs='',admin;child.stdout.on('data',x=>{logs+=x;admin=logs.match(/Bearer ([a-f0-9]{48})/)?.[1]||admin;});
async function req(path,key,body={}){const start=performance.now();const r=await fetch(base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(4000)});const raw=await r.text();if(!r.ok)throw Error('HTTP '+r.status);return {data:JSON.parse(raw),ms:performance.now()-start,bytes:Buffer.byteLength(raw)};}
try{
 for(let i=0;i<100&&!admin;i++)await wait(100);assert.ok(admin,'server startup');
 const players=await Promise.all(Array.from({length:count},async()=> (await req('join')).data));
 await Promise.all(players.map(p=>req('ready',p.key)));const {data:{startAt}}=await req('start',admin);
 await wait(startAt-Date.now()+200);
 const begin=performance.now(),stats=[],errors=[],missed=[];
 await Promise.all(players.map(async(p,i)=>{for(let n=0;n<seconds*rate;n++){
  const target=begin+i*2+n*200;await wait(target-performance.now());
  if(performance.now()-target>=200){missed.push(1);continue;}
  try{const tick=Math.min(7200,Math.floor((Date.now()-startAt)*.06));const s=await req('sync',p.key,{state:{seq:n,tick,y:.5+Math.sin(tick*.01+i)*.3,vy:0,score:0,dead:false}});assert.equal(s.data.total,count);assert.ok(s.data.rows.length<=15);stats.push(s);}catch(e){errors.push(String(e));}
 }}));
 const lat=stats.map(x=>x.ms).sort((a,b)=>a-b),p=q=>lat[Math.ceil(lat.length*q)-1],bytes=stats.reduce((s,x)=>s+x.bytes,0);
 const report={clients:count,rate,seconds,planned:count*rate*seconds,success:stats.length,missed:missed.length,errors:errors.length,p50:p(.5),p95:p(.95),p99:p(.99),max:lat.at(-1),responseBodyBytes:bytes,meanBodyBytes:bytes/stats.length};
 console.log(JSON.stringify(report));assert.equal(stats.length+missed.length+errors.length,report.planned);assert.ok(stats.length>=report.planned*.99,'loopback delivery below 99%');assert.equal(errors.length,0);
}finally{child.kill();}

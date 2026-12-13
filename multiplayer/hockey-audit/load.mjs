// N concurrent independent matches in one process: 120 Hz stepping + per-player view encoding at 60 or 30 Hz.
import {HockeyMatch} from './hockey-game.mjs';
import {rng} from './canonical-sim.mjs';
const CH=['HOJA','NAHANSANG','SUMAKSAE','CHILJIDO_ELDER','MURYEONG_KING','BANGASAYUSANG','GWANGGAETO_KING'],STAGES=['basic','posts','patrol','speed','items'];
const SECONDS=Number(process.env.SECONDS||30);
function make(i){const roster=[{id:'a'+i,classId:'A',number:1},{id:'b'+i,classId:'A',number:2}];
 const m=new HockeyMatch({roster,stage:STAGES[i%5],seed:i+1,bufferMs:50,profile:{device:'tablet',tabletH:760}});
 m.choose(roster[0].id,CH[i%7]);m.choose(roster[1].id,CH[(i+3)%7]);m.startRound(0);return {m,ids:roster.map(p=>p.id),r:rng(i+99),seq:[0,0],cur:[0,0],jit:[0,0]};}
function input(x,k){const c=x.m.sim.ctx,p=c.puck;
 for(const side of [0,1]){const me=c.mallets[side],dir=side?-1:1,own=side?p.x>c.midX:p.x<c.midX;if(k%30===0)x.jit[side]=(x.r()-.5)*60;
  const t=x.m.nowMs();let tx,ty;
  if(own){const behind=side?me.x>p.x+10:me.x<p.x-10;if(behind){tx=p.x+dir*140;ty=p.y+x.jit[side]*.3;}else{tx=p.x-dir*90;ty=p.y+(me.y<p.y?-70:70);}}
  else{tx=side?c.W-170:170;ty=c.H/2+(p.y-c.H/2)*.5+x.jit[side];}
  if(k%2===1)x.m.command(x.ids[side],{seq:x.seq[side]++,s:[[t-8.33,tx,ty],[t,tx,ty]]});}}
function run(N,hz){
 const ms=Array.from({length:N},(_,i)=>make(i)),every=120/hz,ticks=SECONDS*120,tickNs=[];let bytes=0,frames=0;
 global.gc&&gc();const mem0=process.memoryUsage().heapUsed,cpu0=process.cpuUsage(),w0=process.hrtime.bigint();
 for(let k=0;k<ticks;k++){const t0=process.hrtime.bigint();
  for(const x of ms){input(x,k);x.m.step();}
  if(k%every===0)for(const x of ms)for(const [s,id] of x.ids.entries()){const msg=JSON.stringify({type:'state',view:x.m.view(id,{fieldAfter:x.cur[s]})});x.cur[s]=x.m.eventSeq;bytes+=msg.length;frames++;}
  tickNs.push(Number(process.hrtime.bigint()-t0));}
 const cpu=process.cpuUsage(cpu0),cpuMs=(cpu.user+cpu.system)/1000;tickNs.sort((a,b)=>a-b);
 const mem=(process.memoryUsage().heapUsed-mem0)/1048576;
 return {N,hz,core:(cpuMs/SECONDS/10).toFixed(2),p50:(tickNs[ticks>>1]/1e3).toFixed(0),p99:(tickNs[Math.floor(ticks*.99)]/1e3).toFixed(0),max:(tickNs[ticks-1]/1e3).toFixed(0),
  kbps:(bytes/SECONDS/1024/(N*2)).toFixed(1),totalMbps:(bytes*8/SECONDS/1e6).toFixed(2),avgB:Math.round(bytes/frames),heap:mem.toFixed(1),finished:ms.filter(x=>x.m.phase==='finished').length};
}
console.log(`| 경기 수 | 전송 Hz | CPU (1코어 대비 %) | 틱 묶음 p50 µs | p99 µs | 최대 µs | 메시지 평균 B | 학생 1명 KB/s | 전체 Mbps | 힙 MiB |  (${SECONDS}s, node ${process.version}${process.execArgv.filter(a=>a!=='--expose-gc').join(' ')})`);
console.log('|---|---|---|---|---|---|---|---|---|---|');
for(const hz of [60,30])for(const N of [1,5,10,15,30]){const r=run(N,hz);console.log(`| ${r.N} | ${r.hz} | ${r.core} | ${r.p50} | ${r.p99} | ${r.max} | ${r.avgB} | ${r.kbps} | ${r.totalMbps} | ${r.heap} |`);}

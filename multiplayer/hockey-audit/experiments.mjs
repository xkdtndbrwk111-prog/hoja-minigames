// Latency/cadence sensitivity, device geometry divergence, per-match memory.
import {createSim,rng} from './canonical-sim.mjs';
import {digest} from './driver.mjs';
const ALL=['HOJA','NAHANSANG','SUMAKSAE','CHILJIDO_ELDER','MURYEONG_KING','BANGASAYUSANG','GWANGGAETO_KING'];
// Side-0 desired finger path is produced every tick (what the hand does at 120 Hz);
// the server only sees it through a cadence (every N ticks) + random burst jitter.
function run({seed,cadence=1,jitter=0,delay=0,device='board',ticks=120*60}){
 const sim=createSim({seed,choices:[ALL[seed%7],ALL[(seed+2)%7]],device});const c=sim.ctx,r=rng(seed^77),jr=rng(seed^991);
 sim.run('mallets[0].id=1');let jit=0,held=null,queue=[];let swings=[];
 for(let t=0;t<ticks&&c.phase!=='finished';t++){
  const p=c.puck,m=c.mallets[0];if(t%30===0)jit=(r()-.5)*60;
  let tx,ty;if(p.x<c.midX){if(m.x<p.x-10){tx=p.x+140;ty=p.y+jit*.3;}else{tx=p.x-90;ty=p.y+(m.y<p.y?-70:70);}}else{tx=170;ty=c.H/2+(p.y-c.H/2)*.5+jit;}
  if(t%cadence===0){const extra=jitter?Math.floor(jr()*jitter):0;queue.push({at:t+delay+extra,x:tx,y:ty});}
  queue.sort((a,b)=>a.at-b.at);while(queue.length&&queue[0].at<=t)held=queue.shift();
  if(held)c.setTarget(0,{x:held.x,y:held.y});
  c.step(1/120);swings.push(Math.hypot(m.svx,m.svy));
 }
 const peak=swings.sort((a,b)=>b-a)[Math.floor(swings.length*.01)];
 return {smash:c.stats[0].smash,score:c.scores.join(':'),p99swing:Math.round(peak),rally:c.rallyHits};
}
console.log('cadence/jitter vs side-0 smash count & 99th pct swing speed (60s, 8 seeds summed)');
for(const [label,o] of [['local 120Hz',{cadence:1}],['60Hz',{cadence:2}],['30Hz',{cadence:4}],['20Hz',{cadence:6}],['30Hz +0..50ms jitter',{cadence:4,jitter:6}],['60Hz +0..100ms jitter',{cadence:2,jitter:12}],['60Hz, buffered 25ms',{cadence:2,delay:3}]]){
 let sm=0,sw=0;for(let s=1;s<=8;s++){const x=run({seed:s,...o});sm+=x.smash;sw+=x.p99swing;}
 console.log(label.padEnd(24),'smash',String(sm).padStart(4),' p99 swing',Math.round(sw/8));}
// Geometry: board vs tablet heights give different physics for the same inputs.
const g=[['board',{device:'board'}],['tablet H=640',{device:'tablet',tabletH:640}],['tablet H=760',{device:'tablet',tabletH:760}]].map(([n,o])=>{const s=createSim({seed:5,...o});return n+' '+s.run('`W=${W} H=${H} R=${R} mallet=${MALLET_R} goalHalf=${GOAL_HALF}`');});
console.log(g.join('\n'));
// Memory: N independent canonical contexts (one per match, module-level state).
global.gc&&gc();const m0=process.memoryUsage().heapUsed;const keep=[];for(let i=0;i<20;i++)keep.push(createSim({seed:i}));global.gc&&gc();
console.log('heap per match context ~',((process.memoryUsage().heapUsed-m0)/20/1024/1024).toFixed(2),'MiB (node)');

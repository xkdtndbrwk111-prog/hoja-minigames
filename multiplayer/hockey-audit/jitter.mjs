// H2 jitter-buffer comparison on ONE recorded input trace per seed.
// Same trace is replayed under each network condition; only arrival times differ.
import {HockeyMatch,InputBuffer,TICK_MS} from './hockey-game.mjs';
import {rng,createSim} from './canonical-sim.mjs';
const roster=[{id:'a',classId:'A',number:1},{id:'b',classId:'A',number:2}];
const PROFILE={device:'tablet',tabletH:760},CH=['HOJA','NAHANSANG','SUMAKSAE','CHILJIDO_ELDER','MURYEONG_KING','BANGASAYUSANG','GWANGGAETO_KING'];
const mk=(seed,B)=>{const m=new HockeyMatch({roster,stage:'basic',seed,bufferMs:B,profile:PROFILE});m.choose('a',CH[seed%7]);m.choose('b',CH[(seed+3)%7]);m.startRound(0);return m;};
// Record: both sides scripted from the authoritative state; touch sampled 120 Hz, sent 60 Hz (2 samples per command).
function record(seed,ticks){
 const m=mk(seed,0),r=rng(seed*7+1),cmds=[[],[]],pend=[[],[]];let jit=[0,0];
 for(let k=0;k<ticks;k++){
  const c=m.sim.ctx,p=c.puck,t=m.nowMs();
  for(const side of [0,1]){
   const me=c.mallets[side],dir=side?-1:1,own=side?p.x>c.midX:p.x<c.midX,home=side?c.W-170:170;
   if(k%30===0)jit[side]=(r()-.5)*60;
   let tx,ty;
   if(own){const behind=side?me.x>p.x+10:me.x<p.x-10;if(behind){tx=p.x+dir*140;ty=p.y+jit[side]*.3;}else{tx=p.x-dir*90;ty=p.y+(me.y<p.y?-70:70);}}
   else{tx=home;ty=c.H/2+(p.y-c.H/2)*.5+jit[side];}
   pend[side].push([t,tx,ty]);
   m.command(side?'b':'a',{seq:k,s:[[t,tx,ty]]});
   if(pend[side].length===2){cmds[side].push({seq:cmds[side].length,s:pend[side]});pend[side]=[];}
  }
  m.step();
 }
 return cmds;
}
// Network models. ws: TCP in-order (head-of-line: a delayed frame holds later ones). dgram: independent delays, 1% loss.
function deliver(cmds,{J,mode,seed}){
 const r=rng(seed*13+J+(mode==='ws'?0:999)),out=[];
 if(mode==='ideal'){for(const [side,list] of cmds.entries()){let q=0;for(const cmd of list)for(const smp of cmd.s)out.push({at:smp[0],side,cmd:{seq:q++,s:[smp]}});}return out.sort((a,b)=>a.at-b.at||a.side-b.side);}
 for(const [side,list] of cmds.entries()){let prev=0;
  for(const cmd of list){if(mode==='dgram'&&r()<.01)continue;
   let at=cmd.s[cmd.s.length-1][0]+15+r()*J;if(mode==='ws'){at=Math.max(at,prev);prev=at;}out.push({at,side,cmd});}}
 return out.sort((a,b)=>a.at-b.at||a.side-b.side);
}
function kinematics(cmds,ticks,{J,B,mode,seed}){
 // Canonical mallet motion only (phase 'ready', fingers flagged off so no countdown): isolates input timing from puck chaos.
 const k=createSim({seed:1,aiLevel:0,...PROFILE}),bufs=[new InputBuffer(B),new InputBuffer(B)],arr=deliver(cmds,{J,mode,seed});let i=0,sw=0;const path=[];
 for(let t=0;t<ticks;t++){const now=t*TICK_MS;while(i<arr.length&&arr[i].at<=now){bufs[arr[i].side].push(arr[i].cmd,now);i++;}
  for(const s of [0,1])for(const it of bufs[s].due(now))if(!it.up)k.ctx.setTarget(s,{x:it.x,y:it.y});
  k.run('stepMallet(0,1/120,false);stepMallet(1,1/120,false)');
  const ms=k.ctx.mallets;path.push(ms.map(x=>[x.x,x.y]));for(const x of ms)if(Math.hypot(x.svx,x.svy)>=850)sw++;}
 return {path,sw};
}
function replay(seed,cmds,ticks,{J,B,mode}){
 const m=mk(seed,B),arr=deliver(cmds,{J,mode,seed});let i=0;const path=[],sw=[0,0];
 for(let k=0;k<ticks&&m.phase==='playing';k++){
  const now=m.nowMs();while(i<arr.length&&arr[i].at<=now){m.command(arr[i].side?'b':'a',arr[i].cmd);i++;}
  m.step();const c=m.sim.ctx;path.push(c.mallets.map(x=>[x.x,x.y]));
  c.mallets.forEach((x,s)=>{if(Math.hypot(x.svx,x.svy)>=850)sw[s]++;});
 }
 const c=m.sim.ctx,st=m.inputStats(),agg={};for(const v of Object.values(st))for(const[k,n]of Object.entries(v))agg[k]=(agg[k]||0)+n;
 return {path,sw:sw[0]+sw[1],smash:c.stats[0].smash+c.stats[1].smash,special:c.stats[0].special+c.stats[1].special,agg};
}
const SEEDS=[1,2,3,4,5,6],TICKS=120*60;
const traces=SEEDS.map(s=>record(s,TICKS));
const base=SEEDS.map((s,i)=>replay(s,traces[i],TICKS,{J:0,B:0,mode:'ideal'}));
const kbase=SEEDS.map((s,i)=>kinematics(traces[i],TICKS,{J:0,B:0,mode:'ideal',seed:s}));
// Path error: mallet position vs the ideal replay, best time-shift 0..20 ticks removed (pure delay is not distortion).
function pathErr(p,b){let best=Infinity,shift=0;for(let d=0;d<=20;d++){let e=0,n=0;for(let k=d;k<p.length&&k-d<b.length;k+=3){for(const s of [0,1]){e+=Math.hypot(p[k][s][0]-b[k-d][s][0],p[k][s][1]-b[k-d][s][1]);n++;}}if(n&&e/n<best){best=e/n;shift=d;}}return {err:best,shift};}
const rows=[];
for(const mode of ['ws','dgram'])for(const J of [0,50,100])for(const B of [0,25,50,75,100]){
 const acc={ksw:0,kerr:0,sw:0,smash:0,special:0,err:0,shift:0,samples:0,late:0,reordered:0,stale:0,seqGaps:0};
 SEEDS.forEach((s,i)=>{const r=replay(s,traces[i],TICKS,{J,B,mode}),pe=pathErr(r.path,base[i].path),kk=kinematics(traces[i],TICKS,{J,B,mode,seed:s}),ke=pathErr(kk.path,kbase[i].path);acc.ksw+=kk.sw;acc.kerr+=ke.err/SEEDS.length;
  acc.sw+=r.sw;acc.smash+=r.smash;acc.special+=r.special;acc.err+=pe.err/SEEDS.length;acc.shift+=pe.shift*TICK_MS/SEEDS.length;
  for(const k of ['samples','late','reordered','stale','seqGaps'])acc[k]+=r.agg[k];});
 rows.push({mode,J,B,...acc});
}
const kb=kbase.reduce((a,x)=>a+x.sw,0);const b0={sw:base.reduce((a,x)=>a+x.sw,0),smash:base.reduce((a,x)=>a+x.smash,0),special:base.reduce((a,x)=>a+x.special,0)};
console.log(`ideal (each sample applied at its own tick, no network): swing>=850 ticks ${b0.sw}, smash ${b0.smash}, special ${b0.special}  [${SEEDS.length} seeds x 60s]`);
console.log(`kinematic ideal swing>=850 ticks ${kb}`);
console.log('| 전송 | 지터 ms | 버퍼 ms | 늦은 표본 % | 순서 역전 | 버림 | 누락 seq | 말렛 단독: 강타가능 스윙 (기준 대비) | 말렛 단독: 경로 오차 px | 경기: 강타 | 경기: 필살 | 경기: 경로 오차 px | 추가 지연 ms |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
for(const r of rows)console.log(`| ${r.mode} | ${r.J} | ${r.B} | ${(r.late/r.samples*100).toFixed(1)} | ${r.reordered} | ${r.stale} | ${r.seqGaps} | ${r.ksw} (${((r.ksw/kb-1)*100).toFixed(0)}%) | ${r.kerr.toFixed(1)} | ${r.smash} | ${r.special} | ${r.err.toFixed(1)} | ${Math.round(r.shift)} |`);

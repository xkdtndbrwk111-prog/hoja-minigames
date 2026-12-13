// Scripted side-0 player + canonical AI side 1. Deterministic for a seed.
import {createSim,rng} from './canonical-sim.mjs';
export function playMatch({seed=1,choices,stage='basic',device='board',maxTicks=120*240,onTick}={}){
 const sim=createSim({seed,choices,stage,device});const r=rng(seed^0x9e3779b9);const c=sim.ctx;
 sim.run('mallets[0].id=1');let tick=0,jit=0;
 const drive=()=>{const p=c.puck,m=c.mallets[0];if(tick%30===0)jit=(r()-.5)*60;
  let tx,ty;if(p.x<c.midX){ if(m.x<p.x-10){tx=p.x+140;ty=p.y+jit*.3;} else {tx=p.x-90;ty=p.y+(m.y<p.y?-70:70);} } else {tx=170;ty=c.H/2+(p.y-c.H/2)*.5+jit;}
  c.setTarget(0,{x:tx,y:ty});};
 while(tick<maxTicks&&c.phase!=='finished'){drive();c.step(1/120);tick++;if(onTick)onTick(sim,tick);}
 return {sim,tick};
}
export function digest(c){return JSON.stringify([c.phase,c.scores,+c.clock.toFixed(6),c.puck,c.mallets.map(m=>[m.x,m.y,m.svx,m.svy,m.r]),c.gauge,c.rallyHits,c.stats,c.lunch,c.drop,c.twin,c.shields,c.slowField,c.conquer]);}
export function snapshot(c){const q=v=>Math.round(v);return {ph:c.phase,cl:Math.ceil(c.clock*10),sc:c.scores,g:c.golden?1:0,p:[q(c.puck.x),q(c.puck.y),q(c.puck.vx),q(c.puck.vy)],m:c.mallets.map(m=>[q(m.x),q(m.y),q(m.r),m.frozen>0?1:0]),ga:c.gauge.map(q),sh:c.shields.map(v=>+v.toFixed(1)),sl:c.slowField,cq:c.conquer,tw:c.twin&&[q(c.twin.x),q(c.twin.y)],it:c.drop&&[q(c.drop.x),q(c.drop.y)],lu:c.lunch.map(b=>[b.kind,q(b.x),q(b.y)]),sp:c.specialCut.time>0?[c.specialCut.attacker,+c.specialCut.time.toFixed(2)]:0,sv:c.serve&&[c.serve.side,+c.serve.time.toFixed(1)],ra:c.rallyHits};}

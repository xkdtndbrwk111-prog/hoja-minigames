// G5 isolated probe: the original CPU physics is reusable, but this is NOT a
// multiplayer bot seat, authorization or settlement test. No level is selected
// for production. Exercise every existing solo AI level and the human-only control.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim } from './hockey-canonical.generated.mjs';

function trace(level) {
  let now=0;
  const sim=createSim({seed:7,device:'tablet',tabletH:760,aiLevel:level,clockNow:()=>now});
  sim.holdSeats();
  const points=[];
  const phases=new Set();
  for(let k=0;k<1800;k++){
    now+=1000/120;
    sim.ctx.setTarget(0,{x:400+Math.sin(now/300)*150,y:380+Math.sin(now/150)*250});
    sim.ctx.step(1/120);
    phases.add(sim.ctx.phase);
    const m=sim.ctx.mallets[1];
    assert.ok([m.x,m.y,m.r].every(Number.isFinite));
    if(k>400)points.push([Math.round(m.x),Math.round(m.y)]);
  }
  assert.ok(phases.has('playing'),'real game phase reached');
  assert.ok(sim.ctx.clock<90,'clock advances without a second human input');
  return {points,scores:[...sim.ctx.scores],clock:sim.ctx.clock,phase:sim.ctx.phase};
}
test('two-human canonical control without a second input stays stationary',()=>{
  const idle=trace(0);
  assert.equal(new Set(idle.points.map(p=>JSON.stringify(p))).size,1);
});
for(const level of [1,2,3])test('canonical CPU level '+level+' moves and repeats for identical seed/input (probe only)',()=>{
  const run=trace(level);
  assert.ok(new Set(run.points.map(p=>JSON.stringify(p))).size>20,'CPU actually moves');
  assert.deepEqual(run,trace(level),'seeded deterministic behavior');
});

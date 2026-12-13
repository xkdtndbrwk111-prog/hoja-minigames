import test from 'node:test';
import assert from 'node:assert/strict';
import {seatPoint,createMotionBuffer,createEventCursor} from './presentation.mjs';

test('right-seat rotation reverses both axes and round-trips pointer coordinates',()=>{
 for(const p of [{x:0,y:0},{x:1440,y:760},{x:123,y:678},{x:720,y:380}]){
  const screen=seatPoint(p,1);assert.deepEqual(seatPoint(screen,1),p);
 }
 assert.deepEqual(seatPoint({x:100,y:200},1),{x:1340,y:560});
 assert.deepEqual(seatPoint({x:100,y:200},0),{x:100,y:200});
});

test('interpolation is bounded and does not bridge paused phases',()=>{
 const b=createMotionBuffer({delayMs:0});
 const state=(t,x,st='live',ph='playing')=>({t,st,ph,p:[x,100,10,0],m:[[x,20,54,0,0],[1400-x,30,54,0,0]]});
 assert.equal(b.push(state(1,0),0),true);assert.equal(b.push(state(5,100),100),true);
 assert.equal(b.sample(50).p[0],50);assert.equal(b.sample(1000).p[0],100);
 assert.equal(b.push(state(4,1),101),false);
 b.push(state(6,200,'paused'),200);assert.equal(b.sample(150).p[0],200);
 b.reset();assert.equal(b.sample(0),null);
});

test('event baseline, duplicates, unordered events and reconnect are handled',()=>{
 const c=createEventCursor();
 assert.deepEqual(c.consume({eventSeq:5,events:[[4,1,'s','hit'],[5,1,'s','goal']]}),[]);
 assert.deepEqual(c.consume({eventSeq:7,events:[[7,2,'s','goal'],[6,2,'b',2,3,4],[7,2,'s','goal']]}).map(e=>e[0]),[6,7]);
 assert.deepEqual(c.consume({eventSeq:7,events:[[7,2,'s','goal']]}),[]);
 c.reset();assert.deepEqual(c.consume({eventSeq:9,events:[[8,2,'s','hit']]}),[]);
 assert.deepEqual(c.consume({eventSeq:10,events:[{seq:10,type:'pause'}]}),[{seq:10,type:'pause'}]);
});

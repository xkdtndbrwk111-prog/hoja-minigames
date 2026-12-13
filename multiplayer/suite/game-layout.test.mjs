import test from 'node:test';import assert from 'node:assert/strict';
import {landscapeGeometry,fitGameLayout,viewportToLogical,logicalToViewport,mapGamePoint} from '../platform/game-layout.mjs';
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
const area=r=>r.width*r.height;
const overlap=(a,b)=>Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>1e-6&&Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>1e-6;
const slots={left:{min:56,ideal:120,required:true},right:{min:52,ideal:160,required:true},top:{min:30,ideal:60},bottom:{min:30,ideal:60}};
test('landscape and portrait fallback preserve logical dimensions and map asymmetric safe areas',()=>{
 const g=landscapeGeometry({width:390,height:844,x:11,y:17,insets:{top:23,right:7,bottom:11,left:3}});
 assert.equal(g.rotated,true);assert.equal(g.width,844);assert.equal(g.height,390);assert.deepEqual(g.insets,{top:7,right:11,bottom:3,left:23});
 const p=logicalToViewport(g,100,60);assert.deepEqual(p,{x:341,y:117});assert.deepEqual(viewportToLogical(g,p.x,p.y),{x:100,y:60});
 const n=landscapeGeometry({width:844,height:390});assert.equal(n.rotated,false);assert.deepEqual(logicalToViewport(n,100,60),{x:100,y:60});
});
test('vertical/horizontal fit matrix: no HUD intrusion, no optional HUD loss of gameplay area',()=>{
 for(const [width,height] of [[1024,768],[1280,800],[1280,720],[844,390],[390,844],[768,1024],[1920,1080],[320,568],[568,320]])for(const axis of ['vertical','horizontal','both']){
  const g=landscapeGeometry({width,height,insets:{top:9,right:13,bottom:5,left:21}}),gameWidth=axis==='vertical'?360:960,gameHeight=axis==='vertical'?640:540;
  const plain=fitGameLayout(g,{gameWidth,gameHeight,axis}),l=fitGameLayout(g,{gameWidth,gameHeight,axis,slots});
  close(area(l.gameRect),area(plain.gameRect));close(l.gameRect.width/l.gameRect.height,gameWidth/gameHeight);
  const occupied=[l.gameRect,...Object.values(l.slots).filter(v=>v.mode!=='hidden').map(v=>v.rect)];
  for(const [i,r] of occupied.entries()){assert.ok(r.x>=g.safe.x-1e-6&&r.y>=g.safe.y-1e-6&&r.x+r.width<=g.safe.x+g.safe.width+1e-6&&r.y+r.height<=g.safe.y+g.safe.height+1e-6);for(const q of occupied.slice(i+1))assert.equal(overlap(r,q),false);}
  for(const [x,y] of [[0,0],[gameWidth/2,gameHeight/2],[gameWidth,gameHeight]]){const p=logicalToViewport(g,l.gameRect.x+x*l.scale,l.gameRect.y+y*l.scale),q=mapGamePoint(g,l,p.x,p.y);close(q.x,x);close(q.y,y);}
  const o=logicalToViewport(g,l.gameRect.x-5,l.gameRect.y+5);assert.equal(mapGamePoint(g,l,o.x,o.y),null);assert.ok(mapGamePoint(g,l,o.x,o.y,{allowOutside:true}).x<0);
  if(axis==='vertical'){assert.equal(l.slots.top.mode,'hidden');assert.equal(l.slots.bottom.mode,'hidden');}
  if(axis==='horizontal'){assert.equal(l.slots.left.mode,'hidden');assert.equal(l.slots.right.mode,'hidden');}
 }
});
test('required first, compact before omission, impossible required explicitly reported',()=>{
 const g=landscapeGeometry({width:700,height:600}),s={left:{min:80,ideal:150,required:true},right:{min:80,ideal:150,priority:100},top:{min:20,ideal:40,required:true}};
 const l=fitGameLayout(g,{gameWidth:550,gameHeight:600,axis:'vertical',slots:s});
 assert.equal(l.slots.left.mode,'normal');assert.equal(l.slots.right.mode,'hidden');assert.deepEqual(l.unplacedRequired,['top']);
 const q=fitGameLayout(g,{gameWidth:490,gameHeight:600,axis:'vertical',slots:s});assert.equal(q.slots.left.mode,'compact');assert.equal(q.slots.right.mode,'compact');
});
test('bad inputs rejected and stale oversized insets remain bounded',()=>{
 assert.throws(()=>landscapeGeometry({width:0,height:800}));const g=landscapeGeometry({width:100,height:200,insets:{left:1000,right:1000,top:1000,bottom:1000}});assert.ok(g.safe.width>=.999999&&g.safe.height>=.999999);
 assert.throws(()=>fitGameLayout(g,{gameWidth:0,gameHeight:3}));assert.throws(()=>fitGameLayout(g,{gameWidth:10,gameHeight:10,slots:{left:{min:0,ideal:2}}}));
});

test('bubble-only reserved attack strip is below protected field in both orientations',()=>{for(const [width,height] of [[1440,810],[390,844],[568,320]]){const g=landscapeGeometry({width,height}),l=fitGameLayout(g,{gameWidth:360,gameHeight:640,axis:'vertical',balanceSides:true,reserveBottom:true,slots:{left:{min:60,ideal:150,required:true},right:{min:60,ideal:150,required:true},bottom:{min:32,ideal:64,required:true}}});assert.notEqual(l.slots.bottom.mode,'hidden');assert.ok(!overlap(l.gameRect,l.slots.bottom.rect));close(l.slots.bottom.rect.y,l.gameRect.y+l.gameRect.height);assert.ok(l.slots.bottom.rect.y+l.slots.bottom.rect.height<=g.safe.height+1e-6);}});

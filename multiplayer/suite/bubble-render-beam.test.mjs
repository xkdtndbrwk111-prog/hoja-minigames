import test from 'node:test';
import assert from 'node:assert/strict';
import {plan,attach} from '../platform/render-surface.mjs';
import {beamProgress,canvasPoint,BEAM_ARRIVAL,attackSlot,beamPoint} from '../advanced/bubble-beams.mjs';
import {shotOrigin} from '../advanced/bubble-survival.mjs';
import {SurvivalSession} from '../platform/survival.mjs';
import {survivalRoster,survivalPlan,survivalSide} from '../platform/survival-hud-model.mjs';
import {B_W,B_FH} from '../../src/shared/bubble-rules.mjs';
test('DPR budget, logical coordinates and cleanup',()=>{
 for(const [w,h,d] of [[680,1016,1],[680,1016,2],[340,508,2],[1920,1080,3],[3840,2160,2],[440,660,3]]){const p=plan(w,h,d);assert.ok(p.width*p.height<=3000000);assert.ok(Math.max(p.width,p.height)<=2560);assert.ok(p.density<=2);}
 assert.deepEqual(plan(680,1016,2),{width:1360,height:2032,density:2});assert.equal(plan(0,100,2),null);
 let n=0,cw=0,ch=0;const transforms=[],listeners=new Map(),ctx={setTransform(...v){transforms.push(v)}};
 const canvas={clientWidth:340,clientHeight:508,get width(){return cw},set width(v){n++;cw=v},get height(){return ch},set height(v){n++;ch=v}};
 const win={devicePixelRatio:2,requestAnimationFrame(){return 1},cancelAnimationFrame(){},addEventListener(k,f){listeners.set(k,f)},removeEventListener(k){listeners.delete(k)}};
 const surface=attach(canvas,{logicalWidth:680,logicalHeight:1016,context:ctx,win});
 surface.begin();surface.resize();assert.equal(n,2);assert.deepEqual(transforms[0],[1,0,0,1,0,0]);canvas.clientWidth=680;canvas.clientHeight=1016;surface.resize();surface.begin();assert.equal(n,4);assert.deepEqual(transforms[1],[2,0,0,2,0,0]);surface.destroy();assert.equal(listeners.size,0);
});
test('beam accelerates continuously, rotates real pop coordinates and excludes fall-only geometry',()=>{
 assert.equal(beamProgress(0),0);assert.equal(beamProgress(1),1);assert.ok(beamProgress(.5)<.25);assert.ok(1-beamProgress(.75)>beamProgress(.25));assert.equal(BEAM_ARRIVAL,580);
 const rect={left:10,top:20,right:110,bottom:220,width:100,height:200};assert.deepEqual(canvasPoint(rect,[B_W*.2,B_FH*.3]),[30,80]);assert.deepEqual(canvasPoint(rect,[B_W*.2,B_FH*.3],true),[80,60]);
 const origin=shotOrigin({pops:[{xy:[20,30]},{xy:[40,50]}],falls:[{xy:[500,800]}]});assert.deepEqual(origin,{xy:[30,40],points:[[20,30],[40,50]]});assert.equal(shotOrigin({pops:[]}),null);
});
test('trusted source geometry only reaches source; support pulse targets queued ally, defense math unchanged',()=>{
 const roster=Array.from({length:4},(_,i)=>({id:'p'+i,classId:i<2?'A':'B',classLabel:i<2?'1반':'2반',number:i%2+1,color:i<2?'#3779ca':'#c94b4b'}));
 const s=new SurvivalSession({roster,mode:'class'}),round=s.startRound(0),origin={xy:[30,40],points:[[20,30],[40,50]]};
 s.eliminate({round,ids:['p3']},10);const a=s.attack({round,id:'p0',seq:0,rows:2,origin},20);assert.equal(a.target,'p2');
 assert.deepEqual(s.view('p0',20).events.find(e=>e.type==='attack').origin,origin);assert.equal(s.view('p2',20).events.find(e=>e.type==='attack').origin,undefined);
 s.support({round,id:'p3',seq:0,removed:3,origin},30);assert.equal(s.view('p3',30).events.filter(e=>e.type==='support-pulse').length,1);assert.equal(s.view('p2',30).events.find(e=>e.type==='support-pulse').origin,undefined);assert.equal(s.view('p0',30).events.some(e=>e.type==='support-pulse'),false);assert.equal(s.view('p2',1520).pending.length,1);
});
test('expanded bubble HUD fits landscape rails without hiding typical class rosters',()=>{
 for(const [width,height,n,k] of [[350,970,8,1],[300,860,25,1],[350,970,24,3],[180,420,25,1]]){
 const rows=Array.from({length:n},(_,i)=>({id:'p'+i,classId:'c'+i%k,classLabel:(i%k+1)+'반',number:Math.floor(i/k)+1,color:'#3779ca',status:'alive'}));
 const p=survivalPlan(survivalRoster({round:1,phase:'playing',selfId:'p0',players:rows}),{width,height,expanded:true});
 assert.equal(p.hidden,0);assert.ok(p.titleFont>=12);assert.ok(p.headHeight+p.noticeHeight+p.groups.reduce((sum,g)=>sum+p.classHeight+g.markerRows*p.rowHeight,0)<=height);}
});

test('individual bubble rails split the same class without duplication, preserve stable markers and use more space',()=>{
 const rows=Array.from({length:25},(_,i)=>({id:'p'+i,classId:'A',classLabel:'1반',number:i+1,color:'#3779ca',status:'alive'}));const d={round:1,phase:'playing',selfId:'p12',players:rows};const r=survivalRoster(d),l=survivalSide(r,'left',{splitSingle:true}),q=survivalSide(r,'right',{splitSingle:true});
 assert.equal(l.counts.total,13);assert.equal(q.counts.total,12);assert.equal(new Set([...l.classes[0].players,...q.classes[0].players].map(p=>p.id)).size,25);assert.equal(survivalSide(r,'left'),null);assert.equal(survivalSide(r,'right').counts.total,25);
 const whole=survivalPlan(r,{width:270,height:600,expanded:true});for(const side of [l,q]){const p=survivalPlan(side,{width:270,height:600,expanded:true});assert.equal(p.hidden,0);assert.ok(p.diameter>=whole.diameter);}
 const changed=survivalRoster({...d,players:rows.map(p=>({...p,status:p.number%2?'out':'alive'}))});assert.deepEqual(survivalSide(changed,'left',{splitSingle:true}).classes[0].players.map(p=>p.id),l.classes[0].players.map(p=>p.id));
});

test('real incoming row is the attack destination, independent of unrelated queue entries',()=>{const row=id=>({dataset:{attackId:String(id)}}),items=[row(2),row(4),row(9)];assert.equal(attackSlot({attackIds:[4,9]},items),items[1]);assert.equal(attackSlot({attackIds:[99]},items),null);assert.equal(attackSlot({},items),null);const start=[20,40],dest=[200,80];assert.deepEqual(beamPoint(start,dest,0),start);const end=beamPoint(start,dest,1);assert.ok(Math.abs(end[0]-200)<1e-9&&Math.abs(end[1]-80)<1e-9);assert.ok(beamPoint(start,dest,.5)[1]<60);});

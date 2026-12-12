import test from 'node:test';import assert from 'node:assert/strict';
import {survivalRoster,survivalPlan,survivalEvents,survivalNotice} from '../platform/survival-hud-model.mjs';
import {hudPolicy} from '../platform/hud-model.mjs';
import {SurvivalSession} from '../platform/survival.mjs';
const make=(n=150,k=5)=>({round:1,phase:'playing',selfId:'p0',eventSeq:0,asOf:0,players:Array.from({length:n},(_,i)=>({id:'p'+i,classId:'c'+i%k,classLabel:(i%k+1)+'반',color:'#3779ca',number:Math.floor(i/k)+1,status:i%5===0?'support':i%7===0?'out':'alive',active:i%5===0,name:'private',token:'private'})),events:[]});
test('sixth HUD mode selection preserves normal race and single policies',()=>{assert.deepEqual(hudPolicy({game:'bubble',mode:'class',available:['score','survival']}),['survival']);assert.deepEqual(hudPolicy({game:'bubble',mode:'individual',available:['survival']}),['survival']);assert.deepEqual(hudPolicy({game:'jump',mode:'race',available:['position-y','survival']}),['position-y']);assert.deepEqual(hudPolicy({game:'bubble',mode:'single',available:['survival']}),[]);});
test('class counts exact, labels distinct, bounded dense roster, self retained',()=>{
 const r=survivalRoster(make());assert.equal(r.counts.total,150);assert.equal(r.counts.support,30);assert.equal(r.classes.length,5);assert.ok(!JSON.stringify(r).includes('private'));
 for(const [width,height] of [[60,180],[80,290],[140,500],[220,700],[54,100]]){const p=survivalPlan(r,{width,height,compact:width<120});let used=p.headHeight+p.noticeHeight+(p.overflowRow?p.classHeight:0);for(const g of p.groups){used+=p.classHeight+g.markerRows*p.rowHeight;assert.ok(g.markers.length<=g.markerRows*p.columns);assert.equal(g.hidden+g.markers.length,g.alive+g.support+g.out);}assert.ok(used<=height);assert.ok(p.groups.flatMap(g=>g.markers).some(m=>m.id==='p0'));assert.equal(p.counts.total,150);}
 const many=survivalPlan(survivalRoster(make(150,150)),{width:60,height:180,compact:true});assert.ok(many.omittedClasses>0);assert.equal(many.counts.total,150);
 const d=make(3,2);d.players[1].id='p0';assert.equal(survivalRoster(d),null);
});
test('defense events only from genuine targeted event; no replay on baseline, duplicate or round reset',()=>{
 const d=make(10,2),r=survivalRoster(d);let a=survivalEvents(d);assert.deepEqual(a.fresh,[]);
 const e={round:1,seq:2,type:'defense',target:'p0',helper:'p5',attackId:1};const next={...d,eventSeq:2,events:[e,e]};a=survivalEvents(next,a.cursor);assert.equal(a.fresh.length,1);assert.ok(survivalNotice(e,r).text.includes('방어 성공'));assert.equal(survivalNotice({...e,target:'p1'},r),null);assert.equal(survivalEvents(next,a.cursor).fresh.length,0);assert.equal(survivalEvents(next).fresh.length,0);assert.equal(survivalEvents({...next,round:2,events:[],eventSeq:0},a.cursor).fresh.length,0);
});
test('actual SurvivalSession projection is accepted without names or credentials',()=>{const d=make(4,2),s=new SurvivalSession({roster:d.players,mode:'class'});const round=s.startRound(0);s.eliminate({round,ids:['p2']},10);const v=s.view('p0',10),r=survivalRoster(v);assert.equal(r.counts.alive,3);assert.equal(r.counts.support,1);assert.ok(v.eventSeq>=2);assert.equal(v.asOf,10);});

test('adaptive density: largest complete tier, more visible students before aggregation, stable across losses',()=>{
 const plans=[10,30,60,100,150].map(n=>survivalPlan(survivalRoster(make(n,5)),{width:140,height:500}));
 assert.equal(plans[0].diameter,24);assert.equal(plans[1].hidden,0);assert.ok(plans[4].diameter<plans[0].diameter);
 for(let i=1;i<plans.length;i++)assert.ok(plans[i].diameter<=plans[i-1].diameter);
 const dense=plans[4];assert.ok(dense.shown>100);assert.equal(dense.shown+dense.hidden,150);
 const wide=survivalPlan(survivalRoster(make(150,5)),{width:220,height:700});assert.equal(wide.hidden,0);
 const d=make(150,5);for(const p of d.players)p.status='out';const after=survivalPlan(survivalRoster(d),{width:140,height:500});assert.equal(after.diameter,dense.diameter);assert.equal(after.shown,dense.shown);
 const three=survivalPlan(survivalRoster(make(150,1)),{width:80,height:290,compact:true});assert.ok(three.diameter>=18);
});

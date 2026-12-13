import test from 'node:test';
import assert from 'node:assert/strict';
import {BubbleSurvival,planBubbleTeams} from '../advanced/bubble-survival.mjs';
import {SurvivalSession} from '../platform/survival.mjs';
import {survivalRoster,survivalNotice} from '../platform/survival-hud-model.mjs';
import {hudPolicy} from '../platform/hud-model.mjs';
const humans=n=>Array.from({length:n},(_,i)=>({id:'p'+i,classId:'A',classLabel:'1반',number:i+1,color:'#3779ca'}));
test('team allocation preserves class identity, seat and deterministic seed',()=>{
 for(let n=2;n<=150;n++){const rows=planBubbleTeams(humans(n),42);
 assert.equal(rows.filter(p=>p.teamId==='blue').length,Math.ceil(n/2));
 assert.equal(rows.filter(p=>p.teamId==='red').length,Math.ceil(n/2));
 assert.equal(rows.filter(p=>p.bot).length,n%2);
 assert.ok(rows.every(p=>p.classId==='A'));
 assert.deepEqual(rows,planBubbleTeams(humans(n),42));}
 const r=planBubbleTeams(humans(21),42);assert.equal(r.filter(p=>!p.bot&&p.teamId==='blue').length,11);assert.equal(r.filter(p=>!p.bot&&p.teamId==='red').length,10);assert.equal(r.find(p=>p.bot).number,null);
});
test('team attacks target opponents, eliminated humans support only, winner is team ID, bot excluded from human result',()=>{
 const roster=planBubbleTeams(humans(5),2),blue=roster.filter(p=>p.teamId==='blue'),red=roster.filter(p=>p.teamId==='red');
 const s=new SurvivalSession({roster,mode:'team'}),round=s.startRound(0);
 const a=s.attack({round,id:blue[0].id,seq:0,rows:2},10);assert.ok(red.some(p=>p.id===a.target));
 s.eliminate({round,ids:[blue[1].id]},20);assert.equal(s.view(blue[1].id,20).players.find(p=>p.id===blue[1].id).status,'support');
 s.support({round,id:blue[1].id,seq:0,removed:3},30);assert.throws(()=>s.attack({round,id:blue[1].id,seq:1,rows:1},31));
 s.eliminate({round,ids:red.map(p=>p.id)},40);assert.deepEqual(s.history()[0].winner,{teamId:'blue'});assert.equal(s.history()[0].rows.length,5);assert.equal(s.history()[0].bots.length,1);
 const v=s.view(blue[0].id,40),hud=survivalRoster(v);assert.equal(hud.classes[0].id,'blue');assert.equal(survivalNotice(v.events.find(e=>e.type==='round-end'),hud).text,'파랑 팀 승리!');
});
test('bot uses actual field physics; no player view or student command; timeout remains draw',()=>{
 const e=new BubbleSurvival({roster:humans(3),mode:'team',seed:42,random:()=>0,durationMs:10000});e.startRound(0);
 assert.equal(e.command('bot-team-red',{round:1,seq:0,action:'fire',angle:0}),false);assert.throws(()=>e.view('bot-team-red'));
 let max=0;for(let i=0;i<1200&&e.phase==='playing';i++){e.step();max=Math.max(max,e.scoreboard().players.find(p=>p.bot).score);}
 assert.ok(max>0);const hud=survivalRoster(e.view('p0'));assert.equal(hud.classes.length,2);assert.equal(hud.counts.total,4);assert.ok(hud.classes.flatMap(g=>g.players).some(p=>p.bot&&p.number===null));
 assert.equal(e.history()[0].winner,null);assert.equal(e.history()[0].rows.length,3);assert.deepEqual(hudPolicy({game:'bubble',mode:'team',available:['survival']}),['survival']);
});

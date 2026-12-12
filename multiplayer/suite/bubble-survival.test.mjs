import test from 'node:test';import assert from 'node:assert/strict';
import {BubbleSurvival} from '../advanced/bubble-survival.mjs';
import {CharacterSelection} from '../platform/character-selection.mjs';
import {SurvivalSession} from '../platform/survival.mjs';
import {B_SKILLS,B_MAXANG} from '../../src/shared/bubble-rules.mjs';
const roster=Array.from({length:4},(_,i)=>({id:'p'+i,classId:i<2?'A':'B',classLabel:i<2?'1반':'2반',number:i%2+1,color:i<2?'#3779ca':'#c94b4b'}));
test('shared waiting selection, duplicates, uniform buckets, frozen reconnect and next round',()=>{
 let draws=[0,.999,.5,.1];const s=new CharacterSelection({ids:['a','b','c','d'],eligible:['A','B','C'],random:()=>draws.shift()});
 assert.equal(s.choose('a','A'),true);assert.equal(s.choose('b','A'),true);assert.equal(s.choose('x','B'),false);assert.equal(s.choose('c','bad'),false);
 assert.deepEqual([...s.lock()],[['a','A'],['b','A'],['c','A'],['d','C']]);assert.equal(s.choose('a','B'),false);assert.equal(s.view('d').assigned,'C');s.reopen();assert.equal(s.view('a').choice,'A');assert.equal(s.view('d').choice,null);assert.equal(s.lock().get('c'),'B');
});
test('survival cancellation preserves attack ID, FIFO and class no-self-cancel rule',()=>{
 for(const mode of ['individual','class']){const s=new SurvivalSession({roster,mode}),round=s.startRound(0);const a=s.attack({round,id:'p0',seq:0,rows:3,rocks:2},10);const key={round,id:a.target};assert.equal(s.pendingCount(key),3);if(mode==='class')assert.throws(()=>s.cancelRows({...key,rows:1,kind:'self-cancel'},20));const kind=mode==='class'?'shield':'self-cancel';assert.equal(s.cancelRows({...key,rows:1,kind},20),1);const v=s.view(a.target,20);assert.deepEqual(v.pending.map(r=>r.id),a.attackIds.slice(1));assert.ok(v.events.some(e=>e.type===kind&&e.attackId===a.attackIds[0]&&e.rocks===2));assert.equal(s.takeRow(key,1510).id,a.attackIds[1]);}
});
test('selected character applied before field start, timeout freezes, reroll only next preparation',()=>{
 const s=new BubbleSurvival({roster,random:()=>.999,durationMs:10000});assert.equal(s.view('p0').phase,'waiting');assert.equal(s.choose('p0','HOJA'),true);assert.equal(s.command('p0',{round:1,seq:0,action:'fire',angle:0}),false);
 const round=s.startRound(100);assert.equal(s.view('p0').field.character,'HOJA');assert.equal(s.view('p1').field.character,Object.keys(B_SKILLS).at(-1));assert.equal(s.choose('p0','NAHANSANG'),false);assert.equal(s.command('p0',{round:round+1,seq:0,action:'fire',angle:0}),false);assert.equal(s.command('p0',{round,seq:0,action:'attack',rows:20}),false);assert.equal(s.command('p0',{round,seq:0,action:'fire',angle:0,attack:20}),true);
 for(let i=0;i<1200;i++)s.step();assert.equal(s.phase,'finished');assert.equal(s.history()[0].reason,'time-limit');const f=s.view('p0').field;assert.equal(s.step(),false);assert.deepEqual(s.view('p0').field,f);s.prepareNextRound();assert.equal(s.view('p0').selection.choice,'HOJA');assert.equal(s.view('p1').selection.choice,null);assert.equal(s.startRound(),2);assert.equal(s.view('p0').field.tick,0);
});
test('real shots produce deterministic trusted outcomes, same-step losses have no arbitrary winner',()=>{
 const opts={roster,stage:'fast',seed:42,random:()=>0,durationMs:180000};const a=new BubbleSurvival(opts),b=new BubbleSurvival(opts);a.startRound(0);b.startRound(0);let seq=0,shots=0;
 for(let i=0;i<120*12&&a.phase==='playing';i++){if(i%120===0){const cmd={round:1,seq:seq++,action:'fire',angle:Math.sin(i/120)*B_MAXANG*.7};const ok=a.command('p0',cmd);assert.equal(ok,b.command('p0',cmd));if(ok)shots++;}a.step();b.step();}
 assert.ok(shots>1);assert.deepEqual(a.view('p0'),b.view('p0'));assert.ok(a.view('p0').field.events.some(e=>e.type==='settle'));assert.ok(!Object.hasOwn(a.view('p0').field,'random'));
 const idle=new BubbleSurvival(opts);idle.startRound(0);for(let i=0;i<120*180&&idle.phase==='playing';i++)idle.step();assert.equal(idle.history()[0].reason,'all-eliminated');assert.equal(idle.history()[0].winner,null);
});

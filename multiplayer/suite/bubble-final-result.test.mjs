import test from 'node:test';
import assert from 'node:assert/strict';
import {BubbleSurvival} from '../advanced/bubble-survival.mjs';
test('final scores and outcome are frozen and match history, board and student across rounds',()=>{
 for(const mode of ['individual','class','team']){
  const roster=Array.from({length:mode==='team'?3:4},(_,i)=>({id:'p'+i,classId:mode==='class'&&i>=2?'B':'A',classLabel:mode==='class'&&i>=2?'2반':'1반',number:mode==='class'?i%2+1:i+1,color:mode==='class'&&i>=2?'#c94b4b':'#3779ca'}));
  const game=new BubbleSurvival({roster,mode,seed:42,random:()=>0,durationMs:10000});game.startRound(0);
  for(let i=0;i<1200&&game.phase==='playing';i++)game.step();
  const final=game.history()[0];assert.equal(final.mode,mode);assert.equal(final.winner,null);
  assert.equal(final.rows.length,roster.length);assert.ok(final.rows.every(p=>Number.isSafeInteger(p.score)));
  assert.deepEqual(game.view('p0').result,final);assert.deepEqual(game.scoreboard().result,final);
  if(mode==='team'){assert.equal(final.bots.length,1);assert.ok(final.bots[0].score>0);}
  const copy=game.history();copy[0].rows[0].score=123456;assert.deepEqual(game.history()[0],final);
  game.prepareNextRound();game.startRound(10001);assert.deepEqual(game.history()[0],final);assert.ok(game.scoreboard().players.every(p=>p.score===0));
 }
});

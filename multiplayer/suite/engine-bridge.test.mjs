import test from 'node:test';import assert from 'node:assert/strict';
import {createEngineBridge} from '../platform/engine-bridge.mjs';
import {BubbleSurvival} from '../advanced/bubble-survival.mjs';
import {bRng} from '../../src/shared/bubble-rules.mjs';
const roster=[{id:'p1',classId:'a',classLabel:'1반',color:'#123456',number:1},{id:'p2',classId:'b',classLabel:'2반',color:'#654321',number:1}];
test('host bridge is JSON-only and matches canonical engine on every replayed snapshot',()=>{
 const options={seed:42,durationMs:10000,mode:'class'};const b=createEngineBridge({gameId:'puzzle-bubble',roster,options}),a=new BubbleSurvival({roster,...options,random:bRng((42^0xa341316c)>>>0)});
 const call=(op,args={})=>JSON.parse(JSON.stringify(b.dispatch(JSON.parse(JSON.stringify({abi:1,op,...args})))));
 assert.equal(call('describe').hz,120);assert.equal(call('choose',{id:'p1',round:1,character:'NAHANSANG'}).accepted,a.choose('p1','NAHANSANG'));assert.deepEqual(call('view',{id:'p1'}),a.view('p1'));a.startRound(100);call('start',{round:1,now:100});
 for(let i=0;i<10;i++){const cmd={id:'p1',round:1,seq:i,action:'fire',angle:Math.sin(i)*.5};assert.equal(call('input',cmd).accepted,a.command('p1',cmd));call('step',{round:1,count:120});for(let j=0;j<120;j++)a.step();for(const p of roster)assert.deepEqual(call('view',{id:p.id}),a.view(p.id));}
 assert.deepEqual(call('history'),a.history());assert.equal(call('input',{id:'p1',round:1,seq:50,action:'fire',angle:0}).accepted,false);assert.throws(()=>call('step',{round:1,count:241}));assert.throws(()=>call('view',{id:'missing'}));assert.throws(()=>b.dispatch({abi:2,op:'describe'}));a.prepareNextRound();call('prepare',{round:2});assert.deepEqual(call('view',{id:'p1'}),a.view('p1'));
});

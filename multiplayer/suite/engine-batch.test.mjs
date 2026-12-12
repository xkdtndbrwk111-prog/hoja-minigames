import test from 'node:test';import assert from 'node:assert/strict';import {createEngineBridge} from '../platform/engine-bridge.mjs';
const roster=Array.from({length:10},(_,i)=>({id:'p'+i,classId:i<5?'a':'b',classLabel:i<5?'1반':'2반',number:i%5+1,color:i<5?'#123456':'#654321'}));
test('trusted batch snapshots equal individual views, private cursors are isolated, no mixed seats',()=>{
 const e=createEngineBridge({gameId:'puzzle-bubble',roster,options:{seed:42,mode:'class',durationMs:10000}}),call=(op,args={})=>e.dispatch({abi:1,op,...args});
 function compare(seats){const v=call('views',{seats});for(const x of v.views){const seat=seats.find(s=>s.id===x.id),expected=call('view',seat);assert.deepEqual(v.players?{...x.view,players:v.players}:x.view,expected);}}
 const seats=roster.map((p,i)=>({id:p.id,after:i%2?0:99,fieldAfter:i%2?0:99}));compare(seats);call('start',{round:1,now:0});call('input',{id:'p1',round:1,seq:0,action:'fire',angle:0});compare(seats);for(let i=0;i<5;i++)call('step',{round:1,count:240});compare(seats);
 assert.throws(()=>call('views',{seats:[{id:'p0'},{id:'p0'}]}));assert.throws(()=>call('views',{seats:[{id:'bad'}]}));assert.throws(()=>call('views',{seats:[{id:'p0',after:-1}]}));assert.throws(()=>call('views',{seats:[]}));
});

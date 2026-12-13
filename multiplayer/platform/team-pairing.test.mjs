import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planTeamPairs} from './team-pairing.mjs';
test('maximal cross-team pairs for every tested group distribution and match count',()=>{
 let count=0;
 for(let a=0;a<=8;a++)for(let b=0;b<=8;b++)for(let c=0;c<=8;c++)for(let d=0;d<=4;d++){
 const ns=[a,b,c,d],n=ns.reduce((x,y)=>x+y,0);if(n<2)continue;
 const entrants=ns.flatMap((v,i)=>Array.from({length:v},(_,j)=>({id:`${i}:${j}`,groupId:`g${i}`})));
 const groups=new Map(entrants.map(p=>[p.id,p.groupId]));
 for(let k=1;k<=Math.floor(n/2);k++)for(const seed of [0,1,42]){
 const r=planTeamPairs(entrants,k,seed),ids=r.pairs.flatMap(p=>[p.a,p.b]).concat(r.unpaired);
 assert.equal(ids.length,n);assert.equal(new Set(ids).size,n);assert.ok(ids.every(id=>groups.has(id)));
 assert.equal(r.pairs.length,k);assert.equal(r.unpaired.length,n-2*k);
 assert.ok(r.pairs.every(p=>p.sameGroup===(groups.get(p.a)===groups.get(p.b))));
 assert.equal(r.pairs.filter(p=>!p.sameGroup).length,Math.min(k,n-Math.max(...ns)));
 assert.deepEqual(r,planTeamPairs([...entrants].reverse(),k,seed));count++;
 }
 }console.log('PAIRING_CASES',count);
});
test('reject duplicate identity and invalid groups, count, seed',()=>{
 const a={id:'a',groupId:'A'},b={id:'b',groupId:'B'};
 for(const args of [[[a,a],1,0],[[a,{id:'b',groupId:''}],1,0],[[a,b],2,0],[[a,b],1,-1]])assert.throws(()=>planTeamPairs(...args));
});

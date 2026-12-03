const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const coins=fs.readFileSync(path.join(__dirname,'../src/js/coins.js'),'utf8');
const body=coins.slice(coins.indexOf('  function coinSpend('),coins.indexOf('  const hofCoinPrize='));
const check=new Function('COIN','ids','sent','failed',body+String.raw`
const currentGame='stairs',HOF_GAMES=[],PARTY_GAMES={},crypto={randomUUID:()=> 'tx'};
const coinPost=p=>sent.push(p),saveCoinRecovery=()=>{},setTimeout=()=>0;
coinSpend(ids,()=>{},m=>failed.push(m));
`);
const state=(balances,unit=2)=>({ready:true,on:true,paying:false,protocol:3,classId:'A',coinUnit:unit,floor:0,students:balances.map((balance,i)=>({id:String(i),balance})),pending:new Map(),refunds:new Map(),seq:0});
test('legacy floor cannot override zero',()=>{assert.ok(coins.includes('COIN.students=msg.students||[];COIN.floor=0;'));});
test('reject insufficient balance in solo, replay, and multi-player preflight',()=>{
 for(const [balances,ids,unit] of [[[0],['0'],2],[[1],['0'],2],[[2,0],['0','1'],2],[[0.5],['0'],1]]){
  const sent=[],failed=[];check(state(balances,unit),ids,sent,failed);assert.equal(sent.length,0);assert.equal(failed.length,1);
 }
});
test('exact price remains playable',()=>{const sent=[],failed=[];check(state([2]),['0'],sent,failed);assert.equal(sent.length,1);assert.equal(failed.length,0);});

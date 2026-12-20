import test from 'node:test';import assert from 'node:assert/strict';import {g5ClassScenario} from './g5-hockey-class-scenario.mjs';
test('21 authenticated synthetic humans + server bot and 22 humans only, isolated class contract',()=>{
 const result=g5ClassScenario();
 assert.deepEqual(result.map(({humans,bots,duels,humanRows,mixedDecision})=>({humans,bots,duels,humanRows,mixedDecision})),[
 {humans:21,bots:1,duels:11,humanRows:21,mixedDecision:'final'},
 {humans:22,bots:0,duels:11,humanRows:22,mixedDecision:null}
 ]);
 console.log('G5_CLASS_PROBE',JSON.stringify(result));
});

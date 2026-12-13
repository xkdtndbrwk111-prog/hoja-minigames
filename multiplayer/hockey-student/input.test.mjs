import test from 'node:test';
import assert from 'node:assert/strict';
import {createInputBatcher} from './input.mjs';

test('batches timestamped samples and release in the server wire format',()=>{
 const b=createInputBatcher();assert.equal(b.move(10,123,456),true);assert.equal(b.move(11,124,457),true);
 assert.equal(b.release(12),true);assert.deepEqual(b.flush(),{seq:0,s:[[10,123,456],[11,124,457]],up:12});
 assert.equal(b.flush(),null);assert.equal(b.move(13,125,458),true);assert.deepEqual(b.flush(),{seq:1,s:[[13,125,458]]});
});
test('drops stale samples and unconfirmed inputs without reusing sequence',()=>{
 const b=createInputBatcher();b.move(1,0,0);b.move(300,1,1);assert.deepEqual(b.flush(),{seq:0,s:[[300,1,1]]});
 b.move(301,2,2);b.clear();assert.equal(b.flush(),null);b.move(302,3,3);assert.equal(b.flush().seq,1);
 assert.equal(b.move(302,1,1),false);assert.equal(b.move(303,5000,1),false);
});
test('limits a burst to the server maximum of 16 samples',()=>{
 const b=createInputBatcher();for(let i=0;i<20;i++)b.move(i,i,i);
 const packet=b.flush();assert.equal(packet.s.length,16);assert.equal(packet.s[0][0],4);
});

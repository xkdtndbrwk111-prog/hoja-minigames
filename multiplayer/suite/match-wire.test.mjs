import test from 'node:test';import assert from 'node:assert/strict';import {createRosterEncoder,createRosterDecoder,createFieldEncoder,createFieldDecoder} from '../platform/match-wire.mjs';
test('optional roster cache preserves exact full state, changes and reconnect baseline',()=>{const enc=createRosterEncoder(),dec=createRosterDecoder(),v={revision:1,players:[{id:'a',status:'alive'}],field:{tick:1}};const first=enc.encode(v);assert.equal(first.rosterVersion,1);assert.deepEqual(dec.decode(first).players,v.players);const next=enc.encode({...v,revision:2,field:{tick:2}});assert.ok(!Object.hasOwn(next,'players'));assert.deepEqual(dec.decode(next).players,v.players);const changed=enc.encode({...v,revision:3,players:[{id:'a',status:'support'}]});assert.equal(changed.rosterVersion,2);assert.equal(dec.decode(changed).players[0].status,'support');dec.reset();assert.throws(()=>dec.decode(enc.encode({...v,revision:4,players:changed.players})));const re=enc.encode({...v,revision:5,players:changed.players},{baseline:true});assert.equal(dec.decode(re).players[0].status,'support');assert.deepEqual(dec.decode(v),v);});

test('field deltas recover exact authoritative rows, motion, skill, events and empty events',()=>{
 const enc=createFieldEncoder(),dec=createFieldDecoder(),v={round:1,phase:'playing',revision:8,field:{rows:[[1,2]],shift:0,tick:0,shot:null,skill:{gauge:0},events:[]}};
 assert.deepEqual(dec.decode(enc.encode(v)),v);
 const n={...v,revision:12,field:{...v.field,tick:8,shot:{x:20,y:30},events:[{seq:1,type:'fire'}]}},patch=enc.encode(n);
 assert.equal(patch.fieldBase,8);assert.ok(!Object.hasOwn(patch.field,'rows'));assert.ok(!Object.hasOwn(patch.field,'skill'));assert.deepEqual(dec.decode(patch),n);
 const settled={...n,revision:13,field:{...n.field,rows:[[2,1]],shift:1,shot:null,events:[]}};const d=enc.encode(settled);assert.deepEqual(d.field.rows,[[2,1]]);assert.deepEqual(dec.decode(d),settled);
 const wrong={...settled,revision:14,field:{...settled.field,tick:9}};const missing=enc.encode(wrong);dec.reset();assert.throws(()=>dec.decode(missing));
 const fresh={...wrong,revision:15};assert.deepEqual(dec.decode(enc.encode(fresh,{baseline:true})),fresh);
 const wait={round:2,phase:'waiting',revision:16};assert.deepEqual(dec.decode(enc.encode(wait)),wait);
 const again={...v,round:2,revision:17};assert.deepEqual(dec.decode(enc.encode(again)),again);
 const shape={...again,revision:18,field:{x:1}};assert.deepEqual(dec.decode(enc.encode(shape)),shape);
});

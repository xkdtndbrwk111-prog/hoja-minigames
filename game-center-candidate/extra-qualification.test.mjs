import assert from 'node:assert/strict';
import {extraQualification} from './extra-qualification.mjs';
import {createRegistry,getCatalog} from './game-registry.mjs';
const r=createRegistry(),q=extraQualification(r);
assert.deepEqual(q.map(x=>x.id),['stairs','shop','dance']);
assert.deepEqual(q[0].capacity,Array.from({length:21},(_,i)=>i+2));
assert.deepEqual(q[1].capacity,[2,4]);assert.deepEqual(q[2].capacity,[2]);
assert.deepEqual(q.map(x=>x.mode),['race','coop','coop']);
assert.ok(q.every(x=>x.operational===false&&x.requires.length===4));
for(const x of q){const c=getCatalog(r)[x.id];assert.deepEqual(c.friends,[]);assert.deepEqual(c.teacher,[])}
r.rows.find(x=>x.id==='shop').native.capacity.sizes=[2,3];assert.throws(()=>extraQualification(r),/EXTRA_CAPACITY_MISMATCH/);
console.log('EXTRA_QUALIFICATION_PASS: source capacities, modes, 22-seat cap, zero operating grants');

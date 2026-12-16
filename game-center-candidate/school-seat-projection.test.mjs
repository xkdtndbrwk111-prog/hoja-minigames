import assert from 'node:assert/strict';
import {planSchoolMatch} from './school-match-plan.mjs';
import {freezeSchoolSeats,schoolHostRoster,schoolSeatFor,schoolResultIdentity} from './school-seat-projection.mjs';
const now=1000,school='school1',matchId='match1',rev='a'.repeat(64);
const members=['classA','classB'].flatMap(classId=>['s1','s2'].map(studentId=>({school,classId,studentId,registrationRevision:rev})));
function plan(gameId){return planSchoolMatch({school,matchId,gameId,capacity:4,now,members,permits:['classA','classB'].map((classId,i)=>({school,classId,matchId,gameId,mode:'friends',available:true,boardId:'board'+i,policyRevision:'policy'+i,registrationRevision:rev,epoch:1,validUntil:20000,warningAt:60000+i*10000,stopAt:90000+i*10000,fee:3+i*2,students:['s1','s2'].map(studentId=>({studentId,consented:true,balance:40}))}))})}
const evidence=members.map((m,i)=>({...m,number:i%2+1,name:'동명이인',registrationProof:(i+1).toString().repeat(64)}));
for(const game of ['bubble','hockey']){
 const p=plan(game),m=freezeSchoolSeats(p,evidence);
 assert.equal(m.warningAt,60000);assert.equal(m.stopAt,90000);
 assert.deepEqual(m,freezeSchoolSeats(p,[...evidence].reverse()));
 assert.deepEqual(m.seats.map(s=>s.classId),['classA','classB','classA','classB']);
 const host=schoolHostRoster(m);assert.equal(host.expected,4);assert.deepEqual(host.classes[0].roster.map(x=>x.number),[1,2,3,4]);
 const raw=JSON.stringify(host);for(const secret of ['classA','classB','s1','s2',rev,evidence[0].registrationProof])assert.ok(!raw.includes(secret));
 const a=schoolSeatFor(m,evidence[0]),b=schoolSeatFor(m,evidence[2]);assert.notEqual(a.number,b.number);
 assert.throws(()=>schoolSeatFor(m,{...evidence[0],classId:'classB'}),/SCHOOL_SEAT_DENIED/);
 assert.throws(()=>schoolSeatFor(m,{...evidence[0],school:'other'}),/SCHOOL_SEAT_DENIED/);
 const rows=host.classes[0].roster.map(x=>({...x,classId:'A'})),result=schoolResultIdentity(m,[...rows].reverse());
 assert.equal(result.length,4);assert.deepEqual(result.map(x=>[x.classId,x.studentId,x.number]),m.seats.map(x=>[x.classId,x.studentId,x.number]));
 assert.throws(()=>schoolResultIdentity(m,rows.slice(1)),/SCHOOL_SEAT_DENIED/);
 assert.throws(()=>schoolResultIdentity(m,[rows[0],rows[0],...rows.slice(2)]),/SCHOOL_SEAT_DENIED/);
 assert.throws(()=>schoolResultIdentity(m,[{...rows[0],classId:'B'},...rows.slice(1)]),/SCHOOL_SEAT_DENIED/);
 assert.throws(()=>schoolHostRoster({...m,seats:[{...m.seats[0],studentId:'other'},...m.seats.slice(1)]}),/SCHOOL_SEAT_DENIED/);
 assert.throws(()=>freezeSchoolSeats(p,[{...evidence[0],number:2},...evidence.slice(1)]),/SCHOOL_SEAT_DENIED/);
 assert.throws(()=>freezeSchoolSeats(p,[{...evidence[0],registrationRevision:'wrong'},...evidence.slice(1)]),/SCHOOL_SEAT_DENIED/);
}
console.log('SCHOOL_SEAT_PROJECTION_PASS: duplicate local IDs/numbers/names, deterministic interleave, private host projection, exact result mapping, stale/tampered/foreign evidence denied');

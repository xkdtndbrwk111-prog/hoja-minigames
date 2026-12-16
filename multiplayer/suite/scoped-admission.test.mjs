import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AdmissionRoster} from '../platform/admission.mjs';
import {MatchRoom} from '../platform/match-room.mjs';
const classes=[{id:'A',label:'가상',color:'#3779ca',numbers:[3,25],roster:[{number:3,name:'가상'},{number:25,name:'가상'}]}];
const newRoster=()=>new AdmissionRoster({classes,capacity:2,scoped:true});
const issue=(r,n=3,now=1000)=>r.issueSeat({classId:'A',number:n,now,expiresAt:now+10000});
const redeem=(r,t,now=1001)=>r.redeemSeat({sessionId:t.sessionId,seatTicket:t.seatTicket,now});
test('scoped requires linked roster, no shared QR or direct claim',()=>{assert.throws(()=>new AdmissionRoster({classes:[{...classes[0],roster:undefined}],scoped:true}));const r=newRoster();assert.throws(()=>r.classInvitations());assert.throws(()=>r.available('x'));assert.throws(()=>r.claim('x',3,'위조'))});
test('sparse fixed identity, duplicate names, lost response returns same credential',()=>{const r=newRoster(),t=issue(r),a=redeem(r,t);assert.equal(a.number,3);assert.equal(a.name,'가상');assert.deepEqual(redeem(r,t),a);assert.equal(r.self(a.playerToken).editable,false);assert.throws(()=>r.correct(a.playerToken,25,'위조'));assert.throws(()=>issue(r));const b=redeem(r,issue(r,25));assert.notEqual(a.id,b.id);assert.equal(b.number,25)});
test('ticket cannot cross room or expire',()=>{const r=newRoster(),b=newRoster(),t=issue(r);assert.throws(()=>redeem(b,t));assert.throws(()=>redeem(r,t,11000));const next=issue(r,3,11000);assert.notEqual(t.seatTicket,next.seatTicket);assert.throws(()=>redeem(r,t,11001));assert.equal(redeem(r,next,11001).number,3)});
test('revoke invalidates ticket and player credential',()=>{const r=newRoster(),t=issue(r),a=redeem(r,t);r.release(a.id);assert.throws(()=>redeem(r,t));assert.throws(()=>r.self(a.playerToken));assert.equal(redeem(r,issue(r)).number,3)});
test('all frozen seats ready before lock',()=>{const r=newRoster(),a=redeem(r,issue(r));r.ready(a.playerToken);assert.throws(()=>r.lock());const b=redeem(r,issue(r,25));assert.throws(()=>r.lock());r.ready(b.playerToken);assert.equal(r.lock().length,2);assert.throws(()=>issue(r));assert.throws(()=>redeem(r,{sessionId:r.sessionId,seatTicket:'invalid'},1001))});
// Separate check for legacy behavior, no scoped issuance in a teacher room.
test('legacy QR claim and correction unchanged',()=>{const r=new AdmissionRoster({classes,capacity:2}),t=r.classInvitations()[0].entryToken,a=r.claim(t,3,'위조');assert.equal(a.name,'가상');assert.equal(r.correct(a.playerToken,25,'위조').number,25);assert.throws(()=>issue(r))});
test('MatchRoom redeems same seat without adding duplicate',()=>{const r=new MatchRoom({classes,capacity:2,scoped:true,game:{hz:60,create(){throw Error('not started')}}});const t=issue(r),a=redeem(r,t);assert.equal(a.sessionId,r.sessionId);assert.equal(a.number,3);assert.equal(redeem(r,t).id,a.id);assert.equal(r.roster().length,1);assert.equal(r.roster()[0].ready,true);assert.throws(()=>r.correct({sessionId:r.sessionId,playerToken:a.playerToken,number:25,name:'위조'}))});

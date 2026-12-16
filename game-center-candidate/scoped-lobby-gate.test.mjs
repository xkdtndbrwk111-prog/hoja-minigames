import assert from 'node:assert/strict';
import {openScopedLobby} from './scoped-lobby-gate.mjs';
const a={attemptId:'a',matchId:'m',sessionId:'duel',playerToken:'secret'};
const grant={attemptId:'a',matchId:'m',grantId:'g',payment:'committed'};
const proof={ready:true,attemptId:'a',matchId:'m',sessionId:'duel',grantId:'g'};
let t,s,started=0,closed=0,destroyed=0,inputs=0,choices=0,views=[];
const v=(phase,revision,extra={})=>({phase,round:1,revision,sessionId:'duel',selection:{waiting:phase==='waiting',choice:null},...extra});
const l=openScopedLobby({host:{},adapter:{},connect:'ws://fixture.invalid',admission:a,makeScene:(_,args)=>{s=args;return {setConnection(){},update:x=>views.push(x.phase),destroy(){destroyed++}}},makeTransport:args=>{t=args;return {start(){started++},close(){closed++},choose:async()=>{choices++;return v('waiting',2)},input:async()=>{inputs++;return {accepted:true,view:v('playing',5)}}}}});
assert.equal(started,1);assert.equal(l.snapshot().connected,false);
t.onStatus('connected');assert.equal(l.snapshot().connected,false);
t.onView(v('waiting',1));assert.equal(l.snapshot().choiceReady,true);
await s.sendChoice({round:1,character:'random'});assert.equal(choices,1);
assert.equal(await s.sendInput({round:1}),false);
t.onView(v('playing',3,{sessionId:'foreign'}));assert.equal(l.snapshot().choiceReady,true);
t.onView(v('playing',3));assert.equal(l.snapshot().choiceReady,false);assert.ok(!views.includes('playing'));
assert.throws(()=>l.activate(grant,{...proof,sessionId:'foreign'}),/LOBBY_GATE_CLOSED/);
assert.throws(()=>l.activate(grant,{...proof,ready:false}),/LOBBY_GATE_CLOSED/);
l.activate(grant,proof);assert.equal(l.snapshot().playing,true);assert.equal(views.at(-1),'playing');
assert.equal(await s.sendInput({round:1}),false);l.enableInput('g');assert.equal((await s.sendInput({round:1})).accepted,true);assert.equal(inputs,1);
assert.throws(()=>l.activate(grant,proof),/LOBBY_GATE_CLOSED/);
t.onStatus('reconnecting');assert.equal(await s.sendInput({round:1}),false);t.onStatus('connected');assert.equal(l.snapshot().connected,false);
t.onView(v('playing',6));assert.equal(await s.sendInput({round:1}),false);l.enableInput('g');assert.equal((await s.sendInput({round:1})).accepted,true);
l.destroy();l.destroy();t.onView(v('playing',7));assert.equal(closed,1);assert.equal(destroyed,1);assert.equal(started,1);
console.log('SCOPED_LOBBY_GATE_PASS: waiting-only, foreign view, delayed grant/barrier, input fence, reconnect freshness, one socket, cleanup');

// No character picker in stairs, bakery or dance: only fresh signed-session
// waiting views count as ready. No choice command, no live input before grant.
let nt,ns,nchoices=0,ninputs=0;const nviews=[];
const n=openScopedLobby({host:{},adapter:{},requiresChoice:false,connect:'ws://fixture.invalid',admission:a,makeScene:(_,args)=>{ns=args;return {setConnection(){},update:v=>nviews.push(v.phase),destroy(){}}},makeTransport:args=>{nt=args;return {start(){},close(){},choose:async()=>{nchoices++;return v('waiting',2)},input:async()=>{ninputs++;return true}}}});
try{
 nt.onStatus('connected');assert.equal(n.snapshot().choiceReady,false);
 nt.onView(v('waiting',1,{selection:undefined,sessionId:'wrong'}));assert.equal(n.snapshot().choiceReady,false);
 nt.onView(v('waiting',1,{selection:undefined}));assert.equal(n.snapshot().choiceReady,true);
 await assert.rejects(()=>ns.sendChoice({round:1,character:'random'}),/LOBBY_GATE_CLOSED/);assert.equal(nchoices,0);
 nt.onView(v('playing',2,{selection:undefined}));assert.equal(n.snapshot().choiceReady,false);assert.ok(!nviews.includes('playing'));
 assert.equal(await ns.sendInput({round:1}),false);n.activate(grant,proof);assert.equal(await ns.sendInput({round:1}),false);n.enableInput('g');assert.equal((await ns.sendInput({round:1})).accepted,true);assert.equal(ninputs,1);
}finally{n.destroy()}
assert.throws(()=>openScopedLobby({host:{},adapter:{cards:[]},requiresChoice:false,connect:'ws://fixture.invalid',admission:a}),/LOBBY_GATE_CLOSED/);
console.log('NO_PICKER_SCOPED_LOBBY_PASS: fresh waiting view, no choice, barrier and input fences');

import {test} from 'node:test';import assert from 'node:assert/strict';
import {HockeyTournament} from './hockey-tournament.mjs';
import {planCrossClassTournament} from './classroom-tournament.mjs';
const id=n=>n.toString(16).padStart(48,'0'),digest=n=>n.toString(16).padStart(64,'0');
function fixture(){const t=new HockeyTournament({classes:[{id:'5-1',label:'1반',capacity:2,roster:[{number:1,name:'홍길동'},{number:7,name:'동명이인'}]},{id:'5-2',label:'2반',capacity:2}]});const [a,b]=t.invitations();return {t,a,b};}
test('linked and unlinked admission, repeated numbers, immutable colors, scoped private views',()=>{
 const {t,a,b}=fixture();assert.deepEqual(t.invitation(a.entryToken).numbers.map(x=>[x.number,x.name]),[[1,'홍길동'],[7,'동명이인']]);assert.equal(t.invitation(b.entryToken).linked,false);
 assert.throws(()=>t.join(a.entryToken,2,'가'));for(const name of ['', '가나다라마','abcdefghi','가abcdefg','<script>'])assert.throws(()=>t.join(b.entryToken,1,name));
 const x=t.join(a.entryToken,1,'위조'),y=t.join(a.entryToken,7,''),z=t.join(b.entryToken,1,'홍길동'),w=t.join(b.entryToken,2,'Ab가');
 assert.equal(x.name,'홍길동');assert.equal(z.name,x.name);assert.equal(x.number,z.number);assert.notEqual(x.id,z.id);assert.notEqual(x.color,z.color);
 assert.throws(()=>t.join(b.entryToken,1,'가'));assert.throws(()=>t.studentView(a.entryToken));assert.throws(()=>t.freeze(12,3));const v=t.freeze(12,4);
 assert.ok(v.rounds[0].every(m=>v.players.find(p=>p.id===m.a).classId!==v.players.find(p=>p.id===m.b).classId));
 assert.throws(()=>t.correct(x.playerToken,7,'가'));assert.throws(()=>t.join(a.entryToken,7,'가'));assert.equal(t.self(x.playerToken).name,x.name);assert.equal(t.self(z.playerToken).color,z.color);
 const json=JSON.stringify(t.studentView(w.playerToken));for(const secret of [a.entryToken,b.entryToken,x.playerToken,y.playerToken,z.playerToken,w.playerToken])assert.ok(!json.includes(secret));assert.equal(t.studentView(w.playerToken).selfId,w.id);
 v.players[0].name='변조';v.rounds[0][0].winner='fake';assert.equal(t.teacherView().players[0].name,x.name);assert.equal(t.teacherView().champion,null);
});
test('invalid linked configuration fails closed and clients cannot assign class colors',()=>{for(const c of [{id:'a',label:'A',capacity:2,roster:[]},{id:'a',label:'A',capacity:2,color:'#ff0000'},{id:'a',label:'A',capacity:2,roster:[{number:1,name:'A'},{number:1,name:'B'}]}])assert.throws(()=>new HockeyTournament({classes:[c]}));});
test('existing compact bracket: optimal first actual round, each entrant once, n-1 games',()=>{
 for(let a=1;a<=20;a++)for(let b=0;b<=20;b++){const n=a+b;if(n<2)continue;const ps=[...Array.from({length:a},(_,i)=>({id:'a'+i,classId:'A'})),...Array.from({length:b},(_,i)=>({id:'b'+i,classId:'B'}))];const p=2**Math.floor(Math.log2(n)),k=n===p?n/2:n-p;
 const rounds=planCrossClassTournament(ps,42),first=rounds[0],group=new Map(ps.map(x=>[x.id,x.classId]));
 assert.equal(first.length,k);assert.equal(first.filter(m=>group.get(m.a)!==group.get(m.b)).length,Math.min(k,n-Math.max(a,b)));assert.equal(rounds.reduce((s,r)=>s+r.length,0),n-1);
 const direct=[];for(const r of rounds)for(const m of r){if(!m.fa){direct.push(m.a,m.b);}else for(const f of [m.fa,m.fb])if(f.id)direct.push(f.id);}
 assert.equal(direct.length,n);assert.equal(new Set(direct).size,n);assert.ok(direct.every(x=>group.has(x)));
 }
});
test('parallel round bindings, durable-result boundary, same-class final and idempotency',()=>{
 const {t,a,b}=fixture();for(const n of [1,7])t.join(a.entryToken,n,'');for(const n of [1,2])t.join(b.entryToken,n,'Test');t.freeze(5,4);
 const first=t.bindRound([{slot:0,sessionId:id(1)},{slot:1,sessionId:id(2)}]);assert.throws(()=>t.bindRound([]));assert.throws(()=>t.acceptVerifiedResult({sessionId:id(3),digest:digest(1),outcome:'win',winner:first[0].a}));
 const classOf=p=>t.teacherView().players.find(x=>x.id===p).classId;
 const wins=first.map(m=>({sessionId:m.sessionId,digest:digest(m.slot+1),outcome:'win',winner:[m.a,m.b].find(p=>classOf(p)==='5-1')}));
 t.acceptVerifiedResult(wins[1]);assert.equal(t.teacherView().roundIndex,0);assert.throws(()=>t.bindRound([{slot:0,sessionId:id(3)}]));
 t.acceptVerifiedResult(wins[0]);assert.equal(t.teacherView().roundIndex,1);const before=t.teacherView();assert.deepEqual(t.acceptVerifiedResult(wins[0]),before);assert.throws(()=>t.acceptVerifiedResult({...wins[0],digest:digest(9)}));
 const [m]=t.bindRound([{slot:0,sessionId:id(3)}]);assert.equal(classOf(m.a),classOf(m.b));t.acceptVerifiedResult({sessionId:m.sessionId,digest:digest(3),outcome:'win',winner:m.a});assert.equal(t.teacherView().champion,m.a);assert.equal(t.teacherView().phase,'finished');
});
test('draw or undecided does not advance or produce fake champion',()=>{
 const {t,a,b}=fixture();t.join(a.entryToken,1,'');t.join(b.entryToken,1,'Test');t.freeze(2,2);const [m]=t.bindRound([{slot:0,sessionId:id(4)}]);assert.throws(()=>t.acceptVerifiedResult({sessionId:m.sessionId,digest:digest(4),outcome:'draw',winner:m.a}));
 t.acceptVerifiedResult({sessionId:m.sessionId,digest:digest(4),outcome:'draw',winner:null});assert.equal(t.teacherView().champion,null);assert.equal(t.teacherView().roundIndex,0);assert.throws(()=>t.bindRound([{slot:0,sessionId:id(5)}]));assert.throws(()=>t.acceptVerifiedResult({sessionId:m.sessionId,digest:digest(5),outcome:'win',winner:m.a}));
});

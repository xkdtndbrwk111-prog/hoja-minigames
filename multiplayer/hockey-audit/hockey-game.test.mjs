// node --test multiplayer/hockey-audit/hockey-game.test.mjs
import test from 'node:test';import assert from 'node:assert/strict';
import {MatchRoom} from '../platform/match-room.mjs';
import {hockeyGame,HockeyMatch,InputBuffer,CHARACTER_IDS,STAGE_IDS,TICK_MS} from './hockey-game.mjs';

const CLASS={id:'A',label:'1반',color:'#3779ca',numbers:[1,2]};
function room({stage='basic',seed=7,chars=['HOJA','NAHANSANG']}={}){
 const r=new MatchRoom({classes:[CLASS],capacity:2,game:hockeyGame({stage,seed})});
 const tok=r.invitations()[0].entryToken,p=r.claim({entryToken:tok,number:1,name:'가'}),o=r.claim({entryToken:tok,number:2,name:'나'});
 r.choose(p.id,{round:1,character:chars[0]},0);r.choose(o.id,{round:1,character:chars[1]},0);
 return {r,ids:[p.id,o.id]};
}
const roster=[{id:'a',classId:'A',number:1},{id:'b',classId:'A',number:2}];
function match(o={}){const m=new HockeyMatch({roster,stage:'basic',seed:3,bufferMs:25,profile:{device:'tablet',tabletH:760},...o});
 if(o.chars){m.choose('a',o.chars[0]);m.choose('b',o.chars[1]);}m.startRound(0);return m;}
const ticks=(m,n)=>{for(let i=0;i<n;i++)m.step();};
const toPlay=m=>{let n=0;while(m.sim.ctx.phase!=='playing'&&n++<2000)m.step();};

test('MatchRoom contract: fixed 1440x760 profile, 120Hz, chosen characters, schema2 result, no rewards, no network API',()=>{
 const {r,ids}=room();r.prepare(0,0);
 let now=0,seq=[0,0];
 for(;now<200000&&r.phase==='playing';now+=1000/60){
  r.advance(now);
  const v=r.view(ids[0]),st=v.field.state;
  for(const k of [0,1]){const tx=k?1300:140,ty=st.p[1];r.command(ids[k],{seq:seq[k]++,s:[[now,tx+(st.p[0]<720===(k===0)?st.p[0]-tx+20:0),ty]]},now);}
 }
 const v=r.view(ids[0]);assert.equal(v.meta.w,1440);assert.equal(v.meta.h,760);assert.deepEqual(v.meta.characters,['HOJA','NAHANSANG']);assert.deepEqual(v.final,r.history()[0]);
 const [res]=r.history();assert.equal(res.schema,2);assert.equal(res.gameId,'air-hockey');assert.deepEqual(res.rewards,{hallOfFame:false,coins:false});
 assert.ok(['score-5','time','golden-goal'].includes(res.reason));assert.equal(res.decision,'final');
 assert.equal(res.rows.length,2);assert.ok(res.rows.every(x=>['win','loss'].includes(x.outcome)));
 assert.equal(res.rows.find(x=>x.outcome==='win').id,res.winnerId);
 const raw=new HockeyMatch({roster,stage:'basic',seed:1,bufferMs:25,profile:{device:'tablet',tabletH:760}});raw.startRound(0);
 assert.equal(typeof raw.sim.raw.fetch,'undefined');assert.equal(typeof raw.sim.raw.XMLHttpRequest,'undefined');assert.equal(typeof raw.sim.raw.WebSocket,'undefined');
});

test('independent contexts: interleaved matches equal isolated runs',()=>{
 const solo=seed=>{const m=match({seed});ticks(m,120*20);return JSON.stringify(m.snapshot());};
 const a=match({seed:11}),b=match({seed:12});for(let i=0;i<120*20;i++){a.step();b.step();}
 assert.equal(JSON.stringify(a.snapshot()),solo(11));assert.equal(JSON.stringify(b.snapshot()),solo(12));
 assert.notEqual(a.sim.raw,b.sim.raw);
});

test('all seven canonical specials fire with their original effect',()=>{
 const expect={HOJA:'shot.cannon&&cannonWide===1',NAHANSANG:'lunch.length===3',SUMAKSAE:'!!shot.curve',CHILJIDO_ELDER:'!!shot.zig',
  MURYEONG_KING:'shields[0]>7.9',BANGASAYUSANG:'slowField.side===0&&slowField.time>7.9',GWANGGAETO_KING:'conquer.side===0&&conquer.time>7.9'};
 for(const ch of CHARACTER_IDS){
  const m=match({chars:[ch,'HOJA']});toPlay(m);
  m.sim.run('serve=null;puck.x=500;puck.y=H/2;startSpecial(0)');assert.equal(m.sim.ctx.phase,'special');
  ticks(m,Math.ceil(1.5*120)+1);
  assert.equal(m.sim.run(expect[ch]),true,ch);assert.equal(m.sim.ctx.stats[0].special,1);
 }
});

test('all canonical items apply on the server context',()=>{
 const checks={speed:'Math.hypot(puck.vx,puck.vy)>=699',half:'darkSide===1',smash:'smashSide===0',big:'mallets[0].big===7',gauge:'gauge[0]===50',small:'mallets[1].small===6',
  wide:'goalWide[1]===6',wall:'walls[0]===6',ice:'iceTime===6',freeze:'mallets[1].frozen>1',twin:'!!twin',sticky:'mallets[1].sticky===5',warp:'puck.x!==700'};
 const kinds=match().sim.run('ITEM_KINDS');assert.deepEqual([...kinds].sort(),Object.keys(checks).sort());
 for(const k of kinds){const m=match();toPlay(m);m.sim.run(`serve=null;gauge=[0,0];puck.x=700;puck.y=380;puck.vx=500;puck.vy=0;applyItem('${k}',0,700,380)`);assert.equal(m.sim.run(checks[k]),true,k);}
});

test('input buffer: replay, malformed, reordered and late samples',()=>{
 const b=new InputBuffer(25);
 assert.equal(b.push({seq:0,s:[[0,1,1]]},20),true);assert.equal(b.push({seq:0,s:[[1,1,1]]},21),false);
 assert.equal(b.push({seq:1,s:[[2,NaN,1]]},22),false);assert.equal(b.push({seq:2,s:Array(17).fill([3,1,1])},22),false);
 b.push({seq:5,s:[[30,3,3]]},50);assert.equal(b.stats.seqGaps,4);assert.equal(b.stats.rejected,3);
 assert.equal(b.push({seq:4,s:[[25,2,2]]},52),true);assert.equal(b.stats.reordered,1);assert.equal(b.stats.seqGaps,3);// late datagram, still in time order
 assert.equal(b.push({seq:5,s:[[31,3,3]]},53),false);// duplicate seq
 assert.deepEqual(b.due(80).map(x=>x.t),[0,25,30]);
 b.push({seq:7,s:[[10,1,1]]},90);assert.equal(b.stats.stale,1);
 b.push({seq:8,s:[[40,1,1]]},200);assert.equal(b.stats.late,1);
});

test('targets are clamped to own half by canonical rule; lift stops mallet and match continues',()=>{
 const m=match();toPlay(m);const now=m.nowMs();
 m.command('a',{seq:0,s:[[now,1400,100]]});ticks(m,60);assert.ok(m.sim.ctx.mallets[0].x<720);
 m.command('a',{seq:1,s:[[m.nowMs(),100,600]]});ticks(m,4);m.command('a',{seq:2,s:[],up:m.nowMs()});ticks(m,6);
 const x=m.sim.ctx.mallets[0].x;ticks(m,60);assert.equal(m.sim.ctx.mallets[0].x,x);assert.equal(m.state,'live');
});

test('disconnect pauses only this match, 15s grace, 3s countdown on return',()=>{
 const m=match(),other=match({seed:9});toPlay(m);toPlay(other);ticks(m,240);ticks(other,240);
 const clock=m.sim.ctx.clock,oc=other.sim.ctx.clock;
 m.presence('b',false);assert.equal(m.state,'paused');assert.equal(m.command('b',{seq:0,s:[[0,1,1]]}),false);
 ticks(m,120*10);ticks(other,120*10);assert.equal(m.sim.ctx.clock,clock);assert.ok(other.sim.ctx.clock<oc);
 m.presence('b',true);assert.equal(m.state,'resume');ticks(m,120*3-1);assert.equal(m.state,'resume');assert.equal(m.sim.ctx.clock,clock);
 ticks(m,1);assert.equal(m.state,'live');ticks(m,120*6);assert.ok(m.sim.ctx.clock<clock);
 // Grace expiry: no forfeit winner is invented.
 const g=match();toPlay(g);g.sim.run('scores=[3,1]');g.presence('a',false);ticks(g,120*15-1);assert.equal(g.phase,'playing');ticks(g,1);
 const [r]=g.history();assert.equal(r.reason,'disconnect-timeout');assert.equal(r.decision,'pending');assert.equal(r.winnerId,null);assert.ok(r.rows.every(x=>x.outcome==='undecided'));
});

test('forced end: tie is a draw (never side 1), lead wins',()=>{
 const t=match();toPlay(t);t.forceEnd('teacher-stop');const [r]=t.history();
 assert.equal(r.winnerId,null);assert.deepEqual(r.rows.map(x=>x.outcome),['draw','draw']);
 const l=match();toPlay(l);l.sim.run('scores=[2,1]');l.forceEnd();assert.equal(l.history()[0].winnerId,'a');
 assert.equal(l.forceEnd(),false);
});

test('engine determinism with same command trace, every stage',()=>{
 for(const stage of STAGE_IDS){
  const run=()=>{const m=match({stage,seed:21});for(let i=0;i<120*25;i++){if(i%2===0){const s=m.snapshot();m.command('a',{seq:i,s:[[m.nowMs(),s.p[0]-60,s.p[1]]]});m.command('b',{seq:i,s:[[m.nowMs(),s.p[0]+60,s.p[1]]]});}m.step();}return JSON.stringify([m.snapshot(),m.eventSeq]);};
  assert.equal(run(),run(),stage);
 }
});

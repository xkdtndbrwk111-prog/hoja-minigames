// Candidate (not production) server-authoritative air hockey for the common MatchRoom.
// Each match owns one independent lexical simulation context (host owns the goja Runtime) running the UNMODIFIED canonical
// src/js/hockey.js simulation. Rules, balance, specials and items are never copied here.
import {createSim,rng} from './hockey-canonical.generated.mjs';

export const HOCKEY_HZ=120,TICK_MS=1000/HOCKEY_HZ;
// Candidate test profile (2026-12-13 instruction): fixed tablet rink 1440x760.
export const HOCKEY_PROFILE=Object.freeze({device:'tablet',tabletH:760});
export const CHARACTER_IDS=Object.freeze(['HOJA','NAHANSANG','SUMAKSAE','CHILJIDO_ELDER','MURYEONG_KING','BANGASAYUSANG','GWANGGAETO_KING']);
export const STAGE_IDS=Object.freeze(['basic','posts','patrol','speed','items']);
const GRACE_TICKS=15*HOCKEY_HZ,RESUME_TICKS=3*HOCKEY_HZ,MAX_SAMPLES=16,SEQ_WINDOW=256,OFFSET_WINDOW_MS=2000,EVENT_KEEP=512;
const FX_CODE={burst:'b',sfx:'s',text:'t',cheer:'c',jingle:'j',shake:'k'};
const q=v=>Math.round(v),q1=v=>Math.round(v*10)/10;

// Per-seat timestamped input buffer. Samples carry the client's monotonic clock (ms).
// apply time = clientT + offset + bufferMs; offset tracks the smallest observed one-way skew.
export class InputBuffer{
 constructor(bufferMs=25){this.bufferMs=bufferMs;this.offset=null;this.queue=[];this.seen=new Set();this.maxSeq=-1;this.received=0;this.maxT=-Infinity;this.appliedT=-Infinity;
  this.stats={commands:0,samples:0,late:0,reordered:0,stale:0,seqGaps:0,rejected:0};}
 // Returns false for malformed or replayed commands (nothing queued).
 push(cmd,nowMs){
  // Duplicate or far-too-old seq is a replay. An older seq inside the window is a reordered
  // datagram and is still accepted sample by sample (WS/TCP never reorders; this covers other transports).
  if(!cmd||this.queue.length>240||!Number.isSafeInteger(cmd.seq)||cmd.seq<0||this.seen.has(cmd.seq)||cmd.seq<this.maxSeq-SEQ_WINDOW||!Array.isArray(cmd.s)||cmd.s.length>MAX_SAMPLES||(cmd.up!==undefined&&!Number.isFinite(cmd.up))){this.stats.rejected++;return false;}
  for(const s of cmd.s)if(!Array.isArray(s)||s.length!==3||!s.every(Number.isFinite)||Math.abs(s[1])>4000||Math.abs(s[2])>4000){this.stats.rejected++;return false;}
  const times=cmd.s.map(s=>s[0]);if(cmd.up!==undefined)times.push(cmd.up);if(!times.length||times.some(t=>t<0||t>1e12)||Math.max(...times)-Math.min(...times)>250||this.offset!==null&&times.some(t=>t+this.offset>nowMs+500)){this.stats.rejected++;return false;}
  this.seen.add(cmd.seq);this.received++;if(cmd.seq>this.maxSeq)this.maxSeq=cmd.seq;
  if(this.seen.size>SEQ_WINDOW*2)for(const k of this.seen)if(k<this.maxSeq-SEQ_WINDOW)this.seen.delete(k);
  this.stats.seqGaps=this.maxSeq+1-this.received;this.stats.commands++;
  const items=cmd.s.map(([t,x,y])=>({t,x,y}));if(cmd.up!==undefined)items.push({t:cmd.up,up:true});
  for(const it of items){
   this.stats.samples++;
   this.#observe(nowMs,nowMs-it.t);
   if(it.t<=this.appliedT){this.stats.stale++;continue;}
   if(it.t<this.maxT)this.stats.reordered++;else this.maxT=it.t;
   it.at=it.t+this.offset+this.bufferMs;
   if(it.at<nowMs){this.stats.late++;it.at=nowMs;}
   let k=this.queue.length;while(k>0&&this.queue[k-1].t>it.t)k--;
   if(k>0&&this.queue[k-1].t===it.t){this.stats.stale++;continue;}
   this.queue.splice(k,0,it);
  }
  return true;
 }
 // Offset = minimum one-way skew over the last OFFSET_WINDOW_MS (monotonic deque). Lower values
 // apply at once; when the minimum rises (route/clock change) the offset climbs at most 0.25 ms per sample
 // so the schedule never jumps and bunches samples.
 #win=[];
 #observe(now,o){
  const w=this.#win;while(w.length&&w[w.length-1][1]>=o)w.pop();w.push([now,o]);while(w[0][0]<now-OFFSET_WINDOW_MS)w.shift();
  const target=w[0][1];
  if(this.offset===null||target<this.offset)this.offset=target;else this.offset=Math.min(target,this.offset+.25);
 }
 // Due samples in client-time order; caller applies each in turn.
 due(nowMs){let k=0;while(k<this.queue.length&&this.queue[k].at<=nowMs)k++;const out=this.queue.splice(0,k);if(out.length)this.appliedT=out[out.length-1].t;return out;}
 clear(){this.queue=[];}
}

export function hockeyGame({stage='basic',seed=1,bufferMs=25,profile=HOCKEY_PROFILE}={}){
 if(!STAGE_IDS.includes(stage))throw Error('unknown stage');
 if(!Number.isInteger(seed))throw Error('seed');
 return {hz:HOCKEY_HZ,eligible:[...CHARACTER_IDS],seriesRounds:null,create:roster=>new HockeyMatch({roster,stage,seed,bufferMs,profile})};
}

export class HockeyMatch{
 constructor({roster,stage,seed,bufferMs,profile}){
  if(!Array.isArray(roster)||roster.length!==2||roster[0].id===roster[1].id)throw Error('air hockey needs exactly two players');
  this.roster=roster.map((p,side)=>({...p,side}));this.stage=stage;this.seed=seed;this.bufferMs=bufferMs;this.profile=profile;
  this.choices=new Map();this.waiting=true;this.round=1;this.sim=null;this.tick=0;this.state='waiting';
  this.online=new Map(this.roster.map(p=>[p.id,true]));this.offlineTicks=0;this.resumeLeft=0;
  this.buffers=new Map(this.roster.map(p=>[p.id,new InputBuffer(bufferMs)]));
  this.events=[];this.eventSeq=0;this.result=null;this.pauses=0;
 }
 get phase(){return this.waiting?'waiting':this.result?'finished':'playing';}
 side(id){const p=this.roster.find(p=>p.id===id);return p?p.side:-1;}
 choose(id,character){if(!this.waiting||this.side(id)<0)return false;if(character==='random'){this.choices.delete(id);return true;}if(!CHARACTER_IDS.includes(character))return false;this.choices.set(id,character);return true;}
 startRound(){
  if(!this.waiting)throw Error('already started');
  const r=rng(this.seed^0x51ed);
  const picks=this.roster.map(p=>this.choices.get(p.id)??CHARACTER_IDS[Math.floor(r()*CHARACTER_IDS.length)]);
  this.sim=createSim({seed:this.seed,choices:picks,stage:this.stage,aiLevel:0,device:this.profile.device,tabletH:this.profile.tabletH,clockNow:()=>this.tick*TICK_MS});
  // Seat = side. The canonical "finger down" flag is held for the whole match: lifting a finger
  // only stops the mallet (candidate rule), it never stalls the ready/countdown phases.
  this.sim.holdSeats();
  this.characters=picks;this.meta=Object.freeze({characters:picks,w:this.sim.ctx.W,h:this.sim.ctx.H,stage:this.stage,presentationVersion:2});this.waiting=false;this.state=[...this.online.values()].every(Boolean)?'live':'paused';this.#emit('start',{characters:picks,stage:this.stage});
 }
 nowMs(){return this.tick*TICK_MS;}
 command(id,input){
  const side=this.side(id);if(side<0||this.result||this.waiting||this.state!=='live'||!this.online.get(id))return false;
  return this.buffers.get(id).push(input,this.nowMs());
 }
 // Authenticated new socket (including replacement/reload): reset only this seat's input clock and sequence. Old socket is fenced by host.
 resetInput(id){const side=this.side(id);if(side<0||this.result)return false;this.buffers.set(id,new InputBuffer(this.bufferMs));this.#stopMallet(side);return true;}
 // Host hook: WS seat online/offline.
 presence(id,online){
  if(this.side(id)<0||this.online.get(id)===online)return false;
  this.online.set(id,online);
  if(!online){for(const p of this.roster){this.buffers.set(p.id,new InputBuffer(this.bufferMs));this.#stopMallet(p.side);}}
  if(this.waiting||this.result)return true;
  if(!online&&this.state!=='paused'){this.state='paused';this.offlineTicks=0;this.pauses++;this.#emit('pause',{side:this.side(id)});}
  if(online&&[...this.online.values()].every(Boolean)&&this.state==='paused'){this.state='resume';this.resumeLeft=RESUME_TICKS;this.#emit('resume-countdown',{seconds:3});}
  return true;
 }
 // Teacher/host forced end (proposed contract). Never maps a tie to side 1.
 forceEnd(reason='teacher-stop'){if(this.waiting||this.result)return false;this.#finish(reason);return true;}
 #stopMallet(side){this.sim?.stopMallet(side);}
 step(){
  if(this.waiting||this.result)return;
  this.tick++;const now=this.nowMs();
  if(this.state==='paused'){if(++this.offlineTicks>=GRACE_TICKS)this.#finish('disconnect-timeout');return;}
  if(this.state==='resume'){if(--this.resumeLeft<=0){this.state='live';this.#emit('resume',{});}return;}
  const c=this.sim.ctx;
  for(const p of this.roster)for(const it of this.buffers.get(p.id).due(now)){
   if(it.up)this.#stopMallet(p.side);else c.setTarget(p.side,{x:it.x,y:it.y});
  }
  c.step(1/HOCKEY_HZ);this.#drain();
  if(c.phase==='finished')this.#finish(c.golden?'golden-goal':Math.max(...c.scores)>=5?'score-5':'time');
 }
 // Match-flow events are objects; per-tick fx are compact arrays (see #drain). Both carry seq first.
 #emit(type,data){this.events.push({seq:++this.eventSeq,tick:this.tick,type,...data});if(this.events.length>EVENT_KEEP)this.events.splice(0,this.events.length-EVENT_KEEP);}
 // Canonical sfx/burst/text calls become one coalesced event list per tick.
 #drain(){
  const ev=this.sim.events;if(!ev.length)return;
  const merged=new Map();
  for(const e of ev){const key=JSON.stringify(e);const m=merged.get(key);if(m)m.n++;else merged.set(key,{kind:e[0],a:e.slice(1),n:1});}
  ev.length=0;
  // Presentation v2: old event prefixes retained. Full original parameters appended; only identical events coalesce.
  for(const m of merged.values()){
   if(m.kind==='roundBegin'||m.kind==='roundFinish')continue;
   const seq=++this.eventSeq,code=FX_CODE[m.kind];
   if(!code)continue;
   this.events.push(m.kind==='burst'?[seq,this.tick,code,...m.a,m.n]:m.kind==='sfx'||m.kind==='text'?[seq,this.tick,code,m.a[0],m.n,...m.a.slice(1)]:[seq,this.tick,code,...m.a]);
  }
  if(this.events.length>EVENT_KEEP)this.events.splice(0,this.events.length-EVENT_KEEP);
 }
 #finish(reason){
  const c=this.sim.ctx,scores=[...c.scores];
  let winner=null,decision='final';
  if(reason==='disconnect-timeout'||reason==='teacher-stop')decision='pending';// forfeit rule not decided (AGENTS.md)
  else if(scores[0]!==scores[1])winner=scores[0]>scores[1]?0:1;
  const outcome=side=>decision==='pending'?'undecided':winner===null?'draw':winner===side?'win':'loss';
  this.result={schema:2,gameId:'air-hockey',round:1,mode:'duel',reason,decision,stage:this.stage,profile:{w:c.W,h:c.H},
   winnerId:winner===null?null:this.roster[winner].id,durationTicks:this.tick,bestRally:c.bestRally,pauses:this.pauses,
   rewards:{hallOfFame:false,coins:false},
   rows:this.roster.map(p=>({id:p.id,number:p.number,classId:p.classId,side:p.side,character:this.characters[p.side],score:scores[p.side],outcome:outcome(p.side),smash:c.stats[p.side].smash,special:c.stats[p.side].special}))};
  this.state='finished';this.#emit('finish',{reason,winnerSide:winner});
 }
 snapshot(){
  const c=this.sim.ctx;
  return {t:this.tick,st:this.state,ph:c.phase,cl:Math.ceil(c.clock*10),gg:c.golden?1:0,sc:[...c.scores],
   p:[q(c.puck.x),q(c.puck.y),q(c.puck.vx),q(c.puck.vy)],
   m:c.mallets.map(m=>[q(m.x),q(m.y),q(m.r),m.frozen>0?1:0,m.sticky>0?1:0]),
   ga:c.gauge.map(q),sh:c.shields.map(q1),sl:[c.slowField.side,q1(c.slowField.time)],cq:[c.conquer.side,q1(c.conquer.time)],
   gw:c.goalWide.map(q1),wl:c.walls.map(q1),ic:q1(c.iceTime),dk:[c.darkSide,q1(c.darkTime)],cw:c.cannonWide,
   tw:c.twin&&[q(c.twin.x),q(c.twin.y)],it:c.drop&&[q(c.drop.x),q(c.drop.y)],lu:c.lunch.map(b=>[b.kind,q(b.x),q(b.y),b.owner]),
   sa:c.specialCut.time>0&&c.specialCut.aim?[q(c.specialCut.aim.x0),q(c.specialCut.aim.y0),q(c.specialCut.aim.vx),q(c.specialCut.aim.vy)]:null,
   gc:c.goalCamp.map(v=>[q1(v.time),v.penalty?1:0]),ss:c.smashSide,phd:c.puckHidden?1:0,
   sp:c.specialCut.time>0?[c.specialCut.attacker,q1(c.specialCut.time)]:0,sv:c.serve&&[c.serve.side,q1(c.serve.time)],
   ra:c.rallyHits,stg:Math.round(c.stageTime*1000),rs:this.state==='resume'?Math.ceil(this.resumeLeft/HOCKEY_HZ):0};
 }
 view(id,{fieldAfter=0}={}){
  const side=this.side(id);
  if(this.waiting)return {round:1,phase:'waiting',gameId:'air-hockey',side,selection:{waiting:true,eligible:[...CHARACTER_IDS],choice:this.choices.get(id)??null,assigned:null}};
  const events=this.events.filter(e=>(Array.isArray(e)?e[0]:e.seq)>fieldAfter);
  // Static match facts (characters, rink size) are carried once in meta; the common field-delta encoder drops unchanged keys.
  return {round:1,phase:this.phase,gameId:'air-hockey',side,meta:this.meta,online:this.roster.map(p=>this.online.get(p.id)),
   field:{eventSeq:this.eventSeq,events,state:this.snapshot()},eventSeq:this.eventSeq,...(this.result?{final:this.result}:{})};
 }
 history(){return this.result?[this.result]:[];}
 scoreboard(){const c=this.sim?.ctx;return {gameId:'air-hockey',mode:'duel',phase:this.phase,state:this.state,remainingMs:c?Math.max(0,Math.ceil(c.clock*1000)):null,
  players:this.roster.map(p=>({id:p.id,side:p.side,online:this.online.get(p.id),score:c?c.scores[p.side]:0})),final:this.result};}
 prepareNextRound(){throw Error('single match per room; tournament creates a new room per match');}
 inputStats(){return Object.fromEntries(this.roster.map(p=>[p.id,{...this.buffers.get(p.id).stats}]));}
}

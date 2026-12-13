// Trusted, transport-independent survival session. NOT a client command API.
// Game adapter must validate real gameplay before issuing attack/support/loss.
const int=(x,a,b)=>Number.isSafeInteger(x)&&x>=a&&x<=b;
const idOK=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(x);
const clone=value=>structuredClone(value);
export function supportWeight(last,now,{fullMs=5000,windowMs=15000}={}){
 if(last===null||!Number.isFinite(last)||now<last)return 0;
 const age=now-last;return age<=fullMs?1:Math.max(0,(windowMs-age)/(windowMs-fullMs));
}
export function defenseFraction(alive,effectiveSupport){
 if(!int(alive,1,150)||!Number.isFinite(effectiveSupport)||effectiveSupport<0)throw Error('invalid defense inputs');
 return effectiveSupport/(alive+effectiveSupport);
}
export class SurvivalSession{
 #players=new Map();#events=[];#eventSeq=0;#time=0;#attackSeq=0;#results=[];#round=0;#phase='lobby';#result=null;#deadline=null;
 constructor({roster,mode='individual',durationMs=90000,graceMs=1500,fullMs=5000,windowMs=15000}={}){
  if(!['individual','class','team'].includes(mode)||!Array.isArray(roster)||roster.length<2||roster.length>150||!int(durationMs,10000,300000)||!int(graceMs,250,5000)||!int(fullMs,0,30000)||!int(windowMs,fullMs+1,60000))throw Error('invalid survival settings');
  const slots=new Set(),teams=new Set();let bots=0;for(const p of roster){if(!p||!idOK(p.id)||this.#players.has(p.id)||!idOK(p.classId)||!(mode==='team'&&p.bot===true?p.number===null:int(p.number,1,150))||typeof p.classLabel!=='string'||!p.classLabel||p.classLabel.length>24||/[\p{C}]/u.test(p.classLabel)||!/^#[a-f0-9]{6}$/i.test(p.color||'')||(p.bot!==true&&slots.has(p.classId+':'+p.number))||mode!=='team'&&p.bot===true)throw Error('invalid roster');
   if(p.bot!==true)slots.add(p.classId+':'+p.number);else bots++;if(mode==='team'){if(!['blue','red'].includes(p.teamId)||p.bot===true&&p.teamId!=='red')throw Error('invalid team');teams.add(p.teamId);}this.#players.set(p.id,{identity:{id:p.id,classId:p.classId,classLabel:p.classLabel,number:p.number,color:p.color,...(mode==='team'?{teamId:p.teamId,bot:p.bot===true}: {})}});
  }
  if(mode==='team'&&(teams.size!==2||bots>1||new Set(roster.map(p=>p.classId)).size!==1||roster.filter(p=>p.teamId==='blue').length!==roster.filter(p=>p.teamId==='red').length))throw Error('invalid balanced team roster');
  if(mode==='class'&&new Set(roster.map(p=>p.classId)).size<2)throw Error('class battle needs two classes');
  Object.assign(this,{mode,durationMs,graceMs,fullMs,windowMs});
 }
 get round(){return this.#round;}get phase(){return this.#phase;}
 #emit(type,data,at){this.#events.push({seq:++this.#eventSeq,round:this.#round,type,at,...data});if(this.#events.length>512)this.#events.shift();}
 #live(){return [...this.#players.values()].filter(p=>p.status==='alive');}
 #group(p){return this.mode==='team'?p.identity.teamId:p.identity.classId;}
 #classLive(id){return this.#live().filter(p=>this.#group(p)===id);}
 #checkClock(now){if(!Number.isFinite(now)||now<this.#time)throw Error('clock regression');}
 #assertRound(round){if(round!==this.#round||this.#phase!=='playing')throw Error('inactive round');}
 #player(id){const p=this.#players.get(id);if(!p)throw Error('unknown player');return p;}
 #weights(classId,at){return [...this.#players.values()].filter(p=>p.status==='support'&&this.#group(p)===classId).map(p=>({p,w:supportWeight(p.lastSupport,at,this)})).filter(x=>x.w>0);}
 #finish(reason,at,winner=null){this.#phase='finished';this.#result={round:this.#round,reason,winner,at,rows:[...this.#players.values()].map(p=>({...p.identity,status:p.status,eliminatedAt:p.eliminatedAt,attacks:p.attacks,defended:p.defended,received:p.received}))};if(this.mode==='team'){this.#result.bots=this.#result.rows.filter(p=>p.bot);this.#result.rows=this.#result.rows.filter(p=>!p.bot);}this.#results.push(clone(this.#result));this.#emit('round-end',{reason,winner},at);}
 #resolveVictory(at){const alive=this.#live();if(!alive.length){this.#finish('all-eliminated',at);return;}if(this.mode==='individual'&&alive.length===1)this.#finish('last-player',at,{playerId:alive[0].identity.id});else if(this.mode!=='individual'&&new Set(alive.map(p=>this.#group(p))).size===1)this.#finish(this.mode==='team'?'last-team':'last-class',at,this.mode==='team'?{teamId:this.#group(alive[0])}:{classId:this.#group(alive[0])});}
 startRound(now){this.#checkClock(now);if(!['lobby','finished'].includes(this.#phase)||this.#round>=100)throw Error('cannot start round');
  this.#time=now;this.#round++;this.#phase='playing';this.#deadline=now+this.durationMs;this.#result=null;this.#events=[];this.#eventSeq=0;this.#attackSeq=0;
  for(const p of this.#players.values())Object.assign(p,{status:'alive',queue:[],lastSupport:null,lastSeq:-1,credit:0,eliminatedAt:null,attacks:0,defended:0,received:0,assigned:0});
  this.#emit('round-start',{deadline:this.#deadline},now);return this.#round;
 }
 advance(now){this.#checkClock(now);this.#time=now;if(this.#phase!=='playing')return;
  const cutoff=Math.min(now,this.#deadline),live=this.#live(),cutoffWeights=new Map(),aliveCounts=new Map();
  for(const p of live)aliveCounts.set(this.#group(p),(aliveCounts.get(this.#group(p))??0)+1);
  for(const p of live){
   if(this.mode!=='individual'){const c=this.#group(p);if(!cutoffWeights.has(c))cutoffWeights.set(c,this.#weights(c,cutoff));if(!cutoffWeights.get(c).length)p.credit=0;}
   for(const row of p.queue){
    if(row.state!=='waiting'||row.due>cutoff)continue;
    // Attributed, recent real support only. A fractional accumulator avoids random
    // swings; reset when nobody is active. No permanent or pre-banked immunity.
    const active=this.mode!=='individual'?this.#weights(this.#group(p),row.due):[];
    if(!active.length){p.credit=0;row.state='ready';continue;}
    const effective=active.reduce((n,x)=>n+x.w,0);
    p.credit+=defenseFraction(aliveCounts.get(this.#group(p)),effective);
    if(p.credit+1e-9<1){row.state='ready';continue;}
    p.credit=Math.max(0,p.credit-1);row.state='blocked';
    // Credit a real eligible supporter; distribute credit among contributors.
    active.sort((a,b)=>a.p.defended/a.w-b.p.defended/b.w||a.p.identity.id.localeCompare(b.p.identity.id));
    const helper=active[0].p;helper.defended++;this.#emit('defense',{target:p.identity.id,helper:helper.identity.id,attackId:row.id,rocks:row.rocks},row.due);
   }
   p.queue=p.queue.filter(row=>row.state!=='blocked');
  }
  if(now>=this.#deadline)this.#finish('time-limit',this.#deadline); // No invented tiebreak; adapter/PO must approve one.
 }
 #command({round,id,seq},now,status){this.#assertRound(round);const p=this.#player(id);if(p.status!==status||!int(seq,0,100000)||seq<=p.lastSeq)throw Error('invalid or repeated action');this.advance(now);this.#assertRound(round);return p;}
 attack({round,id,seq,rows,rocks=0,origin=null},now){
  if(!int(rows,1,32)||!int(rocks,0,3))throw Error('invalid attack');
  const p=this.#command({round,id,seq},now,'alive');
  const targets=this.#live().filter(q=>q!==p&&(this.mode==='individual'||this.#group(q)!==this.#group(p)));
  if(!targets.length)throw Error('no opponent');
  // One target per original attack burst. Favor lower recent queue load / lifetime assignment.
  targets.sort((a,b)=>a.queue.length-b.queue.length||a.assigned-b.assigned||a.identity.id.localeCompare(b.identity.id));
  const q=targets[0];if(q.queue.length+rows>4096)throw Error('attack queue capacity');
  p.lastSeq=seq;p.attacks+=rows;q.assigned+=rows;const ids=[];
  for(let i=0;i<rows;i++){const row={id:++this.#attackSeq,source:id,rocks:i===0?rocks:0,due:now+this.graceMs,state:'waiting'};q.queue.push(row);ids.push(row.id);}
  this.#emit('attack',{source:id,target:q.identity.id,rows,rocks,attackIds:ids,due:now+this.graceMs,...(origin?{origin}: {})},now);return {target:q.identity.id,attackIds:ids};
 }
 support({round,id,seq,removed,origin=null},now){
  if(this.mode==='individual'||!int(removed,3,256))throw Error('invalid support');
  const p=this.#command({round,id,seq},now,'support');if(!this.#classLive(this.#group(p)).length)throw Error('class eliminated');
  p.lastSeq=seq;p.lastSupport=now;if(origin){for(const q of this.#classLive(this.#group(p)).filter(q=>q.queue.length))this.#emit('support-pulse',{helper:id,target:q.identity.id,origin},now);}return true;
 }
 // Trusted adapter only. Cancel pending rows FIFO, whether still waiting or ready.
 pendingCount({round,id}){this.#assertRound(round);const p=this.#player(id);return p.status==='alive'?p.queue.length:0;}
 cancelRows({round,id,rows,kind},now){
  this.#assertRound(round);if(!int(rows,1,4096)||!['self-cancel','shield'].includes(kind)||kind==='self-cancel'&&this.mode!=='individual')throw Error('invalid cancellation');
  const p=this.#player(id);if(p.status!=='alive')throw Error('not alive');this.advance(now);if(this.#phase!=='playing')return 0;
  const canceled=p.queue.splice(0,rows);for(const row of canceled)this.#emit(kind,{target:id,attackId:row.id,rocks:row.rocks},now);return canceled.length;
 }
 // Game adapter consumes at most one ready row between shots. No mid-flight mutation.
 takeRow({round,id},now){this.#assertRound(round);const p=this.#player(id);if(p.status!=='alive')throw Error('not alive');this.advance(now);if(this.#phase!=='playing')return null;const i=p.queue.findIndex(q=>q.state==='ready');if(i<0)return null;const [row]=p.queue.splice(i,1);p.received++;this.#emit('land',{target:id,attackId:row.id,rocks:row.rocks},now);return clone(row);}
 // Batch losses from the same simulation step to avoid arbitrary sequential winners.
 eliminate({round,ids},now){this.#assertRound(round);if(!Array.isArray(ids)||!ids.length||ids.length>150||new Set(ids).size!==ids.length)throw Error('invalid losses');const players=ids.map(id=>this.#player(id));this.advance(now);if(this.#phase!=='playing')return false;
  for(const p of players){if(p.status!=='alive')continue;p.status=this.mode!=='individual'?'support':'out';p.eliminatedAt=now;p.lastSupport=null;p.credit=0;p.queue=[];this.#emit('eliminate',{id:p.identity.id,status:p.status},now);}
  for(const p of this.#players.values())if(p.status==='support'&&!this.#classLive(this.#group(p)).length)p.status='out';
  this.#resolveVictory(now);return true;
 }
 view(id,now,after=0,batch=null){const p=this.#player(id);
  // batch is a host-owned, synchronous, read-only broadcast scope; never reuse across commands/ticks.
  if(!batch?.publicProjection){this.advance(now);if(batch)batch.publicProjection={players:Object.freeze([...this.#players.values()].map(q=>Object.freeze({...q.identity,status:q.status,active:q.status==='support'&&supportWeight(q.lastSupport,now,this)>0}))),result:clone(this.#result)};}
  return {schema:1,round:this.#round,phase:this.#phase,mode:this.mode,deadline:this.#deadline,asOf:now,eventSeq:this.#eventSeq,selfId:id,players:batch?.publicProjection?.players??[...this.#players.values()].map(q=>({...q.identity,status:q.status,active:q.status==='support'&&supportWeight(q.lastSupport,now,this)>0})),pending:clone(p.queue||[]),events:this.#events.filter(e=>e.seq>after&&(e.type!=='land'||e.target===id)&&(!['defense','support-pulse'].includes(e.type)||e.target===id||e.helper===id)).map(e=>{const out=clone(e);if(out.origin&&(out.source??out.helper)!==id)delete out.origin;return out;}),result:batch?.publicProjection?batch.publicProjection.result:clone(this.#result)};
 }
 // Read-only teacher projection: no stepping, private queues, events or player credentials.
 scoreboard(){return {round:this.#round,phase:this.#phase,remainingMs:this.#phase==='playing'?Math.max(0,this.#deadline-this.#time):0,players:[...this.#players.values()].map(p=>({id:p.identity.id,...(this.mode==='team'?{teamId:p.identity.teamId,bot:p.identity.bot}:{}),status:p.status,attacks:p.attacks,defended:p.defended,received:p.received}))};}
 history(){return clone(this.#results);}
}

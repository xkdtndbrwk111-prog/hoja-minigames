// Feed from the trusted coordinator's accepted aggregate snapshot only.
// Do not call from a raw player result or client event.
const labelOK=x=>typeof x==='string'&&x.length>0&&x.length<=24&&!/\p{C}/u.test(x);
function publicWinner(p){
 if(!p||!Number.isInteger(p.number)||p.number<1||p.number>150||!labelOK(p.classLabel)||!/^#[0-9a-f]{6}$/i.test(p.color||''))return null;
 return {number:p.number,classLabel:p.classLabel,color:p.color};
}
export class TournamentNoticeFeed{
 #revision=-1;#round=0;#seen=new Set();#sequence=0;#recent=[];#tournament=null;#value=null;
 update(snapshot,identities){
  if(!snapshot||typeof snapshot.tournament!=='string'||!snapshot.tournament||!Number.isSafeInteger(snapshot.revision)||snapshot.revision<0||!Number.isSafeInteger(snapshot.round)||snapshot.round<1||!Array.isArray(snapshot.matches)||snapshot.matches.length>75||!(identities instanceof Map))throw Error('invalid trusted snapshot');
  if(this.#tournament!==null&&this.#tournament!==snapshot.tournament)throw Error('wrong tournament');
  if(snapshot.revision<=this.#revision)return this.view();
  if(snapshot.round<this.#round)throw Error('round regression');
  const ids=new Set();for(const m of snapshot.matches){if(typeof m.id!=='string'||!m.id||ids.has(m.id)||!Array.isArray(m.players)||m.players.length!==2||new Set(m.players).size!==2||m.winner!==null&&!m.players.includes(m.winner))throw Error('invalid match');ids.add(m.id);}
  if(snapshot.round!==this.#round){this.#seen.clear();this.#recent=[];this.#round=snapshot.round;}
  this.#tournament=snapshot.tournament;this.#revision=snapshot.revision;
  const completed=snapshot.matches.filter(m=>m.winner!==null);
  for(const m of completed){if(this.#seen.has(m.id))continue;const winner=publicWinner(identities.get(m.winner));if(!winner)continue;this.#seen.add(m.id);this.#recent.push({seq:++this.#sequence,match:m.id,winner});}
  this.#recent=this.#recent.slice(-5);
  this.#value={schema:1,kind:'tournament-notice',round:this.#round,revision:this.#revision,completed:completed.length,total:snapshot.matches.length,events:structuredClone(this.#recent)};
  return this.view();
 }
 view(){return structuredClone(this.#value);}
}
// UI state is independent of polling or frame rate. Only unseen accepted results,
// bounded queue, no replay of old rounds, own match excluded.
export class NoticeQueue{
 constructor({holdMs=3000,maxPending=3}={}){this.holdMs=holdMs;this.maxPending=maxPending;this.round=0;this.revision=-1;this.lastSeq=0;this.pending=[];this.active=null;this.until=0;this.progress=null;}
 ingest(feed,ownMatch=null){
  if(!feed||feed.kind!=='tournament-notice'||feed.schema!==1||!Number.isSafeInteger(feed.round)||!Number.isSafeInteger(feed.revision)||feed.round<this.round||feed.revision<=this.revision||!Array.isArray(feed.events))return;
  if(feed.round!==this.round){this.round=feed.round;this.pending=[];this.active=null;}
  this.revision=feed.revision;this.progress={completed:feed.completed,total:feed.total};
  const events=feed.events.filter(e=>Number.isSafeInteger(e.seq)&&e.seq>this.lastSeq&&publicWinner(e.winner)).sort((a,b)=>a.seq-b.seq);
  for(const e of events){if(e.seq<=this.lastSeq)continue;this.lastSeq=e.seq;if(e.match!==ownMatch)this.pending.push(structuredClone(e));}
  this.pending=this.pending.slice(-this.maxPending);
 }
 sample(now){if(this.active&&now>=this.until)this.active=null;if(!this.active&&this.pending.length){this.active=this.pending.shift();this.until=now+this.holdMs;}return {round:this.round,progress:this.progress,event:structuredClone(this.active)};}
}

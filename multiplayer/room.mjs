import {randomBytes,randomInt} from 'node:crypto';
const token=()=>randomBytes(24).toString('hex');
export class Room{
 constructor({capacity=30,clock=Date.now,seed=randomInt(2**32),duration=120}={}){
  if(!Number.isInteger(capacity)||capacity<2||capacity>150||!Number.isInteger(duration)||duration<10||duration>300)throw Error('invalid room');
  this.capacity=capacity;this.clock=clock;this.seed=seed;this.duration=duration;this.players=new Map();this.startAt=null;this.final=null;
 }
 join(){if(this.startAt!==null||this.players.size>=this.capacity)throw Error('closed');const id=String(this.players.size+1).padStart(3,'0'),key=token();this.players.set(key,{id,tick:0,y:.5,vy:0,score:0,dead:false,seq:-1,seen:null,ready:false,terminal:null});return {id,key};}
 get(key){const p=this.players.get(key);if(!p)throw Error('unauthorized');return p;}
 ready(key){const p=this.get(key);if(this.startAt!==null)throw Error('started');p.ready=true;}
 start(){if(this.startAt!==null||this.players.size<2||[...this.players.values()].some(p=>!p.ready))throw Error('not ready');this.startAt=this.clock()+5000;}
 #settle(now){
  if(this.final||this.startAt===null||now<this.startAt)return;
  const players=[...this.players.values()];
  if(!players.every(p=>p.terminal)&&now<this.startAt+this.duration*1000+5000)return;
  const rows=players.map(p=>({id:p.id,score:p.score,tick:p.tick,outcome:p.terminal||'incomplete',rank:null}));
  const ranked=rows.filter(p=>['dead','timeup'].includes(p.outcome)).sort((a,b)=>b.score-a.score||b.tick-a.tick||a.id.localeCompare(b.id));
  for(let i=0;i<ranked.length;i++){const p=ranked[i],prev=ranked[i-1];p.rank=prev&&prev.score===p.score&&prev.tick===p.tick?prev.rank:i+1;}
  this.final={at:now,rows:[...ranked,...rows.filter(p=>p.rank===null)]};
 }
 abandon(key){const p=this.get(key),now=this.clock();this.#settle(now);if(!this.final&&this.startAt!==null&&now>=this.startAt&&!p.terminal){p.terminal='abandoned';this.#settle(now);}}
 update(key,s){const p=this.get(key),now=this.clock();this.#settle(now);
  if(this.final){if(s&&s.seq<=p.seq)return;throw Error('not live');}
  if(this.startAt===null||now<this.startAt||now>=this.startAt+this.duration*1000+5000)throw Error('not live');
  if(!s||!Number.isSafeInteger(s.seq)||s.seq<0||!Number.isInteger(s.tick)||s.tick<0||s.tick>Math.min(this.duration*60,Math.floor((now-this.startAt)/1000*60)+120)||!Number.isInteger(s.score)||s.score<0||s.score>Math.floor(s.tick/93)+1||!Number.isFinite(s.y)||s.y<0||s.y>1||!Number.isFinite(s.vy)||Math.abs(s.vy)>5||typeof s.dead!=='boolean')throw Error('bad state');
  if(s.seq<=p.seq)return;
  if(p.terminal||s.tick<p.tick||s.score<p.score)throw Error('regression');
  Object.assign(p,{seq:s.seq,tick:s.tick,y:s.y,vy:s.vy,score:s.score,dead:s.dead,seen:now});if(s.dead)p.terminal='dead';else if(s.tick===this.duration*60)p.terminal='timeup';this.#settle(now);
 }
 view(key,compact=false){const self=this.get(key),now=this.clock();this.#settle(now);const rows=[...this.players.values()].map(({id,tick,y,vy,score,dead,seen,ready,terminal})=>({id,tick,y,vy,score,dead,ready,terminal,stale:seen===null?this.startAt!==null&&now>this.startAt+3000:now-seen>3000}));
  const rank=[...rows].sort((a,b)=>b.score-a.score||b.tick-a.tick||a.id.localeCompare(b.id));
  const displayRows=compact?rows.filter(p=>p.id!==self.id&&!p.terminal&&!p.stale&&Math.abs(p.tick-self.tick)<=120).sort((a,b)=>Math.abs(a.y-self.y)-Math.abs(b.y-self.y)||a.id.localeCompare(b.id)).slice(0,15).map(({id,tick,y,vy})=>({id,tick,y,vy})):rows;
  return {now,startAt:this.startAt,seed:this.seed,duration:this.duration,self:self.id,total:rows.length,ready:rows.filter(p=>p.ready).length,alive:rows.filter(p=>!p.dead&&!p.stale).length,unknown:rows.filter(p=>!p.terminal&&p.stale).length,rank:rank.findIndex(p=>p.id===self.id)+1,rows:this.final?[]:displayRows,final:this.final?structuredClone(this.final):null,selfTerminal:self.terminal};
 }
}

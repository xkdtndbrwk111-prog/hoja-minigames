import {randomBytes,randomInt} from 'node:crypto';
const token=()=>randomBytes(24).toString('hex');
export class Room{
 constructor({capacity=30,clock=Date.now,seed=randomInt(2**32),duration=120}={}){
  if(!Number.isInteger(capacity)||capacity<2||capacity>150||!Number.isInteger(duration)||duration<10||duration>300)throw Error('invalid room');
  this.capacity=capacity;this.clock=clock;this.seed=seed;this.duration=duration;this.players=new Map();this.startAt=null;
 }
 join(){if(this.startAt!==null||this.players.size>=this.capacity)throw Error('closed');const id=String(this.players.size+1).padStart(3,'0'),key=token();this.players.set(key,{id,tick:0,y:.5,vy:0,score:0,dead:false,seq:-1,seen:null,ready:false});return {id,key};}
 get(key){const p=this.players.get(key);if(!p)throw Error('unauthorized');return p;}
 ready(key){const p=this.get(key);if(this.startAt!==null)throw Error('started');p.ready=true;}
 start(){if(this.startAt!==null||this.players.size<2||[...this.players.values()].some(p=>!p.ready))throw Error('not ready');this.startAt=this.clock()+5000;}
 update(key,s){const p=this.get(key),now=this.clock();if(this.startAt===null||now<this.startAt||now>this.startAt+this.duration*1000+5000)throw Error('not live');
  if(!s||!Number.isSafeInteger(s.seq)||s.seq<0||!Number.isInteger(s.tick)||s.tick<0||s.tick>Math.min(this.duration*60,Math.floor((now-this.startAt)/1000*60)+120)||!Number.isInteger(s.score)||s.score<0||s.score>Math.floor(s.tick/93)+1||!Number.isFinite(s.y)||s.y<0||s.y>1||!Number.isFinite(s.vy)||Math.abs(s.vy)>5||typeof s.dead!=='boolean')throw Error('bad state');
  if(s.seq<=p.seq)return;
  if(p.dead||s.tick<p.tick||s.score<p.score)throw Error('regression');
  Object.assign(p,{seq:s.seq,tick:s.tick,y:s.y,vy:s.vy,score:s.score,dead:s.dead,seen:now});
 }
 view(key,compact=false){const self=this.get(key),now=this.clock();const rows=[...this.players.values()].map(({id,tick,y,vy,score,dead,seen,ready})=>({id,tick,y,vy,score,dead,ready,stale:seen===null?this.startAt!==null&&now>this.startAt+3000:now-seen>3000}));
  const rank=[...rows].sort((a,b)=>b.score-a.score||b.tick-a.tick||a.id.localeCompare(b.id));
  const displayRows=compact?rows.filter(p=>p.id!==self.id&&!p.dead&&!p.stale&&Math.abs(p.tick-self.tick)<=120).sort((a,b)=>Math.abs(a.y-self.y)-Math.abs(b.y-self.y)||a.id.localeCompare(b.id)).slice(0,15).map(({id,tick,y,vy})=>({id,tick,y,vy})):rows;
  return {now,startAt:this.startAt,seed:this.seed,duration:this.duration,self:self.id,total:rows.length,ready:rows.filter(p=>p.ready).length,alive:rows.filter(p=>!p.dead&&!p.stale).length,unknown:rows.filter(p=>!p.dead&&p.stale).length,rank:rank.findIndex(p=>p.id===self.id)+1,rows:displayRows};
 }
}

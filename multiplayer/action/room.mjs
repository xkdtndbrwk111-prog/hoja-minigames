import {scoreHud} from '../platform/score-hud.mjs';
import {randomBytes,randomInt} from 'node:crypto';import {ACTION_GAMES,HZ} from './physics.mjs';
export class ActionRoom {
 constructor({game='mole',capacity=30,clock=Date.now,seed=randomInt(2**32)}={}){
  if(!Object.hasOwn(ACTION_GAMES,game)||!Number.isInteger(capacity)||capacity<2||capacity>150)throw Error('invalid room');this.game=game;this.capacity=capacity;this.clock=clock;this.seed=seed;this.duration=ACTION_GAMES[game].duration;this.players=new Map();this.startAt=null;this.final=null;
 }
 join(){if(this.startAt!==null||this.players.size>=this.capacity)throw Error('closed');const id=String(this.players.size+1).padStart(3,'0'),key=randomBytes(24).toString('hex');this.players.set(key,{id,tick:0,score:0,clear:false,terminal:null,seq:-1,seen:null,ready:false});return {id,key};}
 get(key){const p=this.players.get(key);if(!p)throw Error('unauthorized');return p;}
 ready(key){const p=this.get(key);if(this.startAt!==null)throw Error('started');p.ready=true;}
 start(){if(this.startAt!==null||this.players.size<2||[...this.players.values()].some(p=>!p.ready))throw Error('not ready');this.startAt=this.clock()+5000;}
 settle(t){if(this.final||this.startAt===null||t<this.startAt)return;const a=[...this.players.values()];if(!a.every(p=>p.terminal)&&t<this.startAt+this.duration*1000+5000)return;
  const rows=a.map(p=>({id:p.id,score:p.score,tick:p.tick,clear:p.clear,outcome:p.terminal||'incomplete',rank:null}));
  const cmp=(x,y)=>this.game==='bricks'&&x.clear!==y.clear?Number(y.clear)-Number(x.clear):this.game==='bricks'&&x.clear?x.tick-y.tick:y.score-x.score||(this.game==='dodge'?y.tick-x.tick:0);
  const ranked=rows.filter(p=>p.outcome==='complete').sort((a,b)=>cmp(a,b)||a.id.localeCompare(b.id));ranked.forEach((p,i)=>p.rank=i&&cmp(p,ranked[i-1])===0?ranked[i-1].rank:i+1);this.final={rows:[...ranked,...rows.filter(p=>p.rank===null)],at:t};
 }
 update(key,s,abandon=false){const p=this.get(key),t=this.clock();this.settle(t);if(this.final)return;if(this.startAt===null||t<this.startAt)throw Error('not live');
  if(abandon){if(!p.terminal)p.terminal='abandoned';this.settle(t);return;}
  if(!s)return;
  if(!Number.isSafeInteger(s.seq)||s.seq<0||!Number.isInteger(s.tick)||s.tick<0||s.tick>Math.min(this.duration*HZ,Math.floor((t-this.startAt)*HZ/1000)+120)||!Number.isInteger(s.score)||s.score<0||s.score>10000||typeof s.done!=='boolean'||typeof s.clear!=='boolean'||s.clear&&(this.game!=='bricks'||!s.done))throw Error('bad state');
  if(s.seq<=p.seq)return;if(p.terminal||s.tick<p.tick)throw Error('regression');if(s.done&&s.tick!==this.duration*HZ&&!['bricks','dodge'].includes(this.game))throw Error('early finish');
  if(this.game==='bricks'&&s.done&&s.tick!==this.duration*HZ&&!s.clear)throw Error('invalid clear');
  Object.assign(p,{seq:s.seq,tick:s.tick,score:s.score,clear:s.clear,seen:t});if(s.done)p.terminal='complete';this.settle(t);
 }
 view(key){const p=this.get(key),now=this.clock();this.settle(now);const a=[...this.players.values()];return {game:this.game,id:p.id,seed:this.seed,startAt:this.startAt,duration:this.duration,now,total:a.length,ready:a.filter(x=>x.ready).length,selfReady:p.ready,selfTerminal:p.terminal,leaders:a.map(x=>({id:x.id,score:x.score,done:x.terminal==='complete',stale:this.startAt!==null&&now>this.startAt+3000&&(x.seen===null||now-x.seen>3000)})).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,10),scoreHud:this.startAt!==null&&now>=this.startAt?scoreHud(this.final?this.final.rows:a.map(x=>({id:x.id,score:x.score,done:!!x.terminal,stale:!x.terminal&&now>this.startAt+3000&&(x.seen===null||now-x.seen>3000)})),p.id,{final:!!this.final}):null,final:structuredClone(this.final)};}
}

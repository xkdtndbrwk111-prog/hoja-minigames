import {scoreHud} from '../platform/score-hud.mjs';
import {randomBytes,randomInt} from 'node:crypto';import {BOARD_GAMES,BoardMatch} from './board-rules.mjs';import {RACE_GAMES,RaceMatch} from './race-rules.mjs';import {SHARED_GAMES,SharedMatch} from './shared-rules.mjs';
export const CATALOG=Object.freeze(Object.fromEntries([...Object.entries(BOARD_GAMES).map(([id,g])=>[id,{name:g.name,type:'board',stages:g.stages.map(({id,name})=>({id,name}))}]),...Object.entries(RACE_GAMES).map(([id,g])=>[id,{name:g.name,type:'race',stages:g.stages.map(({id,name})=>({id,name}))}]),...Object.entries(SHARED_GAMES).map(([id,g])=>[id,{name:g.name,type:'shared',stages:g.stages.map(({id,name})=>({id,name}))}])]));
const token=()=>randomBytes(24).toString('hex');
export class SuiteRoom{
 constructor({game='gomoku',stage='std',capacity=30,seed=randomInt(2**32),clock=Date.now}={}){
  if(!Object.hasOwn(CATALOG,game)||!CATALOG[game].stages.some(s=>s.id===stage)||!Number.isInteger(capacity)||capacity<2||capacity>150)throw Error('invalid room');this.game=game;this.stage=stage;this.type=CATALOG[game].type;this.capacity=this.type==='race'?capacity:2;this.clock=clock;this.seed=seed;this.roomId=token();this.players=new Map();this.startAt=null;this.match=null;
 }
 join(){if(this.startAt!==null||this.players.size>=this.capacity)throw Error('closed');const seat=String(this.players.size+1).padStart(3,'0'),key=token();this.players.set(key,{seat,ready:false,seq:-1,last:null});return {key,seat,roomId:this.roomId};}
 get(key){const p=this.players.get(key);if(!p)throw Error('unauthorized');return p;}
 ready(key){const p=this.get(key);if(this.startAt!==null)throw Error('started');p.ready=true;return this.view(key);}
 start(){if(this.startAt!==null||this.players.size<2||[...this.players.values()].some(p=>!p.ready))throw Error('not ready');this.startAt=this.clock()+5000;this.endAt=this.startAt+600000;
  this.match=this.type==='board'?new BoardMatch(this.game,this.stage,this.seed,1,this.startAt):this.type==='race'?new RaceMatch(this.game,this.stage,this.seed,[...this.players.values()].map(p=>p.seat),this.startAt):new SharedMatch(this.game,this.stage,this.seed,this.startAt);return {startAt:this.startAt};
 }
 tick(now){if(!this.match||now<this.startAt)return;if(this.type==='race')this.match.settle(now);else if(this.type==='shared')this.match.tick(now);else{this.match.tick(now);if(!this.match.result&&now>=this.endAt){this.match.finish(0,'test-time-limit');this.match.revision++;}}}
 view(key){const p=this.get(key),now=this.clock();this.tick(now);const ready=[...this.players.values()].filter(x=>x.ready).length;
  const state=this.match&&now>=this.startAt?(this.type==='race'?this.match.view(p.seat,now):this.match.view(now)):null;
  const scores=this.type==='race'&&state?(this.match.result?this.match.result.rows:[...this.match.players.values()].map(q=>({id:q.id,score:q.score,done:q.done}))):null;
  return {roomId:this.roomId,game:this.game,stage:this.stage,type:this.type,seat:p.seat,now,startAt:this.startAt,ready,total:this.players.size,capacity:this.capacity,selfReady:p.ready,seq:p.seq,state,scoreHud:scores?scoreHud(scores,p.seat,{final:!!this.match.result}):null};
 }
 move(key,cmd){
  const p=this.get(key),now=this.clock();this.tick(now);
  if(!cmd||!Number.isSafeInteger(cmd.seq)||cmd.seq<0||cmd.seq>100000||typeof cmd.action!=='object'||cmd.action===null)throw Error('invalid command');
  const fingerprint=JSON.stringify(cmd);
  if(cmd.seq===p.seq){if(fingerprint!==p.last)throw Error('sequence conflict');return this.view(key);}
  if(cmd.seq!==p.seq+1)throw Error('sequence conflict');if(!this.match||now<this.startAt||this.match.result)throw Error('not live');
  if(this.type==='board'){if(cmd.revision!==this.match.revision)throw Error('revision conflict');this.match.move(Number(p.seat),cmd.action,now);}
  else if(this.type==='race')this.match.move(p.seat,cmd.action,now);
  else this.match.move(Number(p.seat),cmd.action,now);
  p.seq=cmd.seq;p.last=fingerprint;return this.view(key);
 }
}

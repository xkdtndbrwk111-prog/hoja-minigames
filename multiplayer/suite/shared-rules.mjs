import {rng} from '../physics.mjs';
export const SHARED_GAMES={paint:{name:'색칠 전쟁',stages:[{id:'s20',name:'20초',duration:20},{id:'s40',name:'40초',duration:40}]},tug:{name:'줄다리기',stages:[{id:'tap',name:'연타',duration:40},{id:'light',name:'신호등',duration:45}]},draw:{name:'눈치 번개',stages:[{id:'std',name:'기본',duration:120},{id:'fake',name:'속임수',duration:120}]},tron:{name:'빛의 선 대결',stages:[{id:'duel',name:'기본',step:75,duration:120},{id:'fast',name:'빠르게',step:50,duration:120}]}};
const WIN=(a,b)=>a===b?0:a>b?1:2,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const DIRS=[[1,0],[0,1],[-1,0],[0,-1]];
export class SharedMatch{
 constructor(game,stage,seed,startAt){
  if(!Object.hasOwn(SHARED_GAMES,game))throw Error('game');this.game=game;this.stage=SHARED_GAMES[game].stages.find(x=>x.id===stage);if(!this.stage)throw Error('stage');this.random=rng(seed);this.startAt=startAt;this.endAt=startAt+this.stage.duration*1000;this.scores=[0,0];this.result=null;this.revision=0;this.lastAt=[-Infinity,-Infinity];this.round=0;
  if(game==='paint')this.cells=new Uint8Array(24*12);
  if(game==='tug'){this.pos=0;this.green=true;this.switchAt=startAt+1500+this.random()*2000;}
  if(game==='draw')this.drawRound(startAt);
  if(game==='tron')this.tronRound(startAt);
 }
 finish(w,reason='complete'){this.result={winner:w,reason,scores:[...this.scores]};this.revision++;}
 drawRound(t){this.round++;this.roundAt=t;this.goAt=t+1400+this.random()*2600;this.fakeAt=this.stage.id==='fake'&&this.random()<.6?t+500+this.random()*(this.goAt-t-600):null;this.pauseUntil=null;}
 tronRound(t){this.round++;this.grid=new Uint8Array(64*34);this.bikes=[{x:10,y:17,d:0,q:[]},{x:53,y:17,d:2,q:[]}];for(let i=0;i<2;i++){const a=this.bikes[i];this.grid[a.y*64+a.x]=i+1;}this.nextStep=t+this.stage.step;this.pauseUntil=null;}
 tronStep(t){const [a,b]=this.bikes;for(const k of this.bikes){if(k.q.length)k.d=(k.d+k.q.shift()+4)%4;k.x+=DIRS[k.d][0];k.y+=DIRS[k.d][1];}const blocked=k=>k.x<0||k.y<0||k.x>=64||k.y>=34||!!this.grid[k.y*64+k.x];let da=blocked(a),db=blocked(b);if(a.x===b.x&&a.y===b.y)da=db=true;if(!da)this.grid[a.y*64+a.x]=1;if(!db)this.grid[b.y*64+b.x]=2;if(da||db){if(da!==db)this.scores[da?1:0]++;if(Math.max(...this.scores)>=3||this.round>=7)this.finish(WIN(...this.scores));else this.pauseUntil=t+1300;}this.revision++;}
 tick(now){if(this.result||now<this.startAt)return;const t=Math.min(now,this.endAt);
  if(this.game==='tug'&&this.stage.id==='light'){while(t>=this.switchAt){this.green=!this.green;this.switchAt+=this.green?1500+this.random()*2000:700+this.random()*900;this.revision++;}}
  if(this.game==='draw'&&this.pauseUntil!==null&&t>=this.pauseUntil){this.drawRound(this.pauseUntil);this.revision++;}
  if(this.game==='tron'){let steps=0;while(!this.result&&steps++<3000){if(this.pauseUntil!==null){if(t<this.pauseUntil)break;this.tronRound(this.pauseUntil);}if(this.nextStep>t)break;const at=this.nextStep;this.nextStep+=this.stage.step;this.tronStep(at);}}
  if(!this.result&&now>=this.endAt)this.finish(this.game==='tug'?(this.pos===0?0:this.pos<0?1:2):WIN(...this.scores),'timeup');
 }
 move(player,action,t){this.tick(t);if(this.result||t<this.startAt||![1,2].includes(player)||t-this.lastAt[player-1]<25)throw Error('unavailable');const v=action?.value,i=player-1;
  if(this.game==='paint'){if(!Number.isInteger(v)||v<0||v>=this.cells.length)throw Error('cell');const x=v%24,y=Math.floor(v/24);for(const [dx,dy] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]]){const a=x+dx,b=y+dy;if(a>=0&&a<24&&b>=0&&b<12)this.cells[b*24+a]=player;}this.scores=[...this.cells].reduce((a,n)=>{if(n)a[n-1]++;return a;},[0,0]);}
  else if(this.game==='tug'){if(v!=='tap')throw Error('tap');this.pos=clamp(this.pos+(player===1?-1:1)*(this.green?.012:-.024),-1,1);if(Math.abs(this.pos)>=1)this.finish(this.pos<0?1:2);}
  else if(this.game==='draw'){if(v!=='tap'||this.pauseUntil!==null||action.round!==this.round)throw Error('tap');const w=t>=this.goAt?player:3-player;this.scores[w-1]++;if(this.scores[w-1]>=3)this.finish(w);else this.pauseUntil=t+1200;}
  else if(this.game==='tron'){if(![-1,1].includes(v)||this.pauseUntil!==null||action.round!==this.round||this.bikes[i].q.length>=2)throw Error('turn');this.bikes[i].q.push(v);}
  this.lastAt[i]=t;this.revision++;
 }
 view(t){this.tick(t);const v={game:this.game,stage:this.stage.id,now:t,startAt:this.startAt,endAt:this.endAt,round:this.round,scores:[...this.scores],revision:this.revision,result:structuredClone(this.result),paused:this.pauseUntil!==null&&this.pauseUntil!==undefined};
  if(this.cells)v.cells=[...this.cells];if(this.game==='tug'){v.pos=this.pos;v.green=this.green;}if(this.game==='draw')v.signal=this.pauseUntil!==null?'pause':t>=this.goAt?'go':this.fakeAt!==null&&t>=this.fakeAt&&t<this.fakeAt+550?'fake':'wait';
  if(this.game==='tron'){v.grid=[...this.grid];v.bikes=this.bikes.map(({x,y,d})=>({x,y,d}));}return v;
 }
}

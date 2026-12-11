import {rng} from '../physics.mjs';
import {G_STAGES,gWinLine,gIsDoubleThree} from './original-gomoku.mjs';
import {O_STAGES,oGeometry,oStart,oFlips,oMoves,oCount} from './original-othello.mjs';
import {T_STAGES,tGeo,tLineAt,tDo} from './original-ttt.mjs';
import {X_STAGES,xStart,xGeo,xMoves,xHasMove,xApply,xCount} from './original-germ.mjs';
import {FOUR_W,FOUR_H,fourDrop,fourLine} from './original-four.mjs';
const error=()=>{throw Error('illegal move');};
const pick=(a,id)=>{const s=a.find(x=>x.id===id&&!x.clock);if(!s)throw Error('unsupported stage');return s;};
export const BOARD_GAMES={
 gomoku:{name:'오목',stages:G_STAGES.filter(x=>!x.clock)},othello:{name:'오셀로',stages:O_STAGES.filter(x=>!x.clock)},ttt:{name:'틱택토',stages:T_STAGES},germ:{name:'세균전',stages:X_STAGES.filter(x=>!x.clock)},four:{name:'사목',stages:[{id:'p2',name:'둘이 대결'}]},dots:{name:'땅따먹기',stages:[3,4,6].map(n=>({id:'n'+n,name:n+'×'+n,n}))},bomb:{name:'숫자 폭탄',stages:[30,50,100].map(n=>({id:'n'+n,name:'1~'+n,n}))},match:{name:'짝 맞추기',stages:[6,10].map(pairs=>({id:'p'+pairs,name:pairs+'쌍',pairs,cols:pairs===6?4:5}))},simon:{name:'따라 누르기',stages:[{id:'duel',name:'번갈아 대결',beat:560},{id:'fast',name:'빠르게',beat:340}]}
};
export function shuffle(list,random){const a=[...list];for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function mirroredHoles(n,random){const m=n/2,options=[];for(let y=0;y<n;y++)for(let x=0;x<n;x++){const corner=(x===0||x===n-1)&&(y===0||y===n-1),near=Math.abs(x-m+.5)<2&&Math.abs(y-m+.5)<2;if(!corner&&!near)options.push(y*n+x);}
 const set=new Set();for(const c of shuffle(options,random)){set.add(c);set.add(n*n-1-c);if(set.size>=4)break;}return [...set];}
const winner=(a,b)=>a===b?0:a>b?1:2;
export class BoardMatch {
 constructor(game,stage,seed,first=1,now=0){
  if(!Object.hasOwn(BOARD_GAMES,game)||![1,2].includes(first))throw Error('invalid game');this.game=game;this.stage=pick(BOARD_GAMES[game].stages,stage);this.random=rng(seed);this.turn=first;this.first=first;this.result=null;this.scores=[0,0];this.last=null;this.revision=0;this.round=0;this.lockUntil=0;
  const n=this.stage.n;this.n=n||0;this.queues=[[],[]];
  if(game==='gomoku'||game==='ttt'){this.board=new Int8Array(n*n);if(game==='ttt')this.geo=tGeo(n,this.stage.k);}
  if(game==='othello'){this.geo=oGeometry(n,this.stage.holes?mirroredHoles(n,this.random):[]);this.board=oStart(this.geo);}
  if(game==='germ'){this.geo=xGeo(n);this.board=xStart(this.stage);this.jumpRun=0;}
  if(game==='four'){this.n=FOUR_W;this.board=new Int8Array(FOUR_W*FOUR_H);}
  if(game==='dots'){this.edges={};this.boxes=new Int8Array(n*n);}
  if(game==='bomb'){this.bomb=1+Math.floor(this.random()*n);this.lo=1;this.hi=n;}
  if(game==='match'){this.deck=shuffle(Array.from({length:this.stage.pairs*2},(_,i)=>i%this.stage.pairs),this.random);this.done=new Set();this.open=[];this.pending=null;}
  if(game==='simon'){this.sequence=[];this.pos=0;this.grow(now);}
 }
 grow(now){this.sequence.push(Math.floor(this.random()*4));this.pos=0;this.showAt=now+300;this.lockUntil=this.showAt+this.sequence.length*this.stage.beat;}
 finish(w,reason='complete'){this.result={winner:w,reason,scores:[...this.scores]};}
 legal(){if(this.result)return [];const b=this.board,p=this.turn,n=this.n;
  if(this.game==='gomoku')return Array.from(b.keys()).filter(i=>!b[i]&&!(this.stage.no33&&gIsDoubleThree(b,n,i,p)));
  if(this.game==='othello')return oMoves(b,this.geo,p);
  if(this.game==='germ')return xMoves(b,this.geo,p);
  if(this.game==='ttt')return Array.from(b.keys()).filter(i=>!b[i]);
  if(this.game==='four')return Array.from({length:FOUR_W},(_,i)=>i).filter(i=>!b[i]);
  if(this.game==='dots'){const a=[];for(let r=0;r<=n;r++)for(let c=0;c<n;c++)a.push('h'+r+','+c);for(let r=0;r<n;r++)for(let c=0;c<=n;c++)a.push('v'+r+','+c);return a.filter(k=>!Object.hasOwn(this.edges,k));}
  if(this.game==='bomb')return Array.from({length:this.hi-this.lo+1},(_,i)=>this.lo+i);
  if(this.game==='match')return this.deck.map((_,i)=>i).filter(i=>!this.done.has(i)&&!this.open.includes(i));
  if(this.game==='simon')return [0,1,2,3];
 }
 tick(now){
  if(this.game==='match'&&this.pending&&now>=this.lockUntil){
   const [a,b]=this.open;const same=this.pending.same;this.pending=null;this.open=[];
   if(same){this.done.add(a);this.done.add(b);this.scores[this.turn-1]++;if(this.done.size===this.deck.length)this.finish(winner(...this.scores));}
   else this.turn=3-this.turn;
   this.revision++;
  }
 }
 move(player,action,now){
  this.tick(now);if(this.result||player!==this.turn||now<this.lockUntil)error();const p=this.turn,opp=3-p,b=this.board,n=this.n;
  const allowed=this.legal();const value=action?.value;if(this.game==='germ'){if(!value||!allowed.some(m=>m.from===value.from&&m.to===value.to))error();}else if(!allowed.includes(value))error();
  this.last=structuredClone(value);
  switch(this.game){
   case 'gomoku':b[value]=p;if(gWinLine(b,n,value,p)){this.finish(p);break;}if(this.stage.fade){const q=this.queues[p-1];q.push(value);if(q.length>this.stage.fade)b[q.shift()]=0;}if(!b.includes(0))this.finish(0);else this.turn=opp;break;
   case 'othello':{const flips=oFlips(b,this.geo,value,p);b[value]=p;for(const i of flips)b[i]=p;this.scores=oCount(b);if(oMoves(b,this.geo,opp).length)this.turn=opp;else if(!oMoves(b,this.geo,p).length)this.finish(this.stage.misere?winner(this.scores[1],this.scores[0]):winner(...this.scores));break;}
   case 'germ':{const flips=xApply(b,this.geo,value,p);this.jumpRun=value.from>=0&&!flips.length?this.jumpRun+1:0;this.scores=xCount(b);if(!this.scores[0]||!this.scores[1]||!b.includes(0)||this.jumpRun>=24){this.finish(winner(...this.scores));break;}if(xHasMove(b,this.geo,opp))this.turn=opp;else{for(let i=0;i<b.length;i++)if(!b[i])b[i]=p;this.scores=xCount(b);this.finish(winner(...this.scores));}break;}
   case 'ttt':{tDo(b,this.queues,value,p,this.stage.fade||0);const line=tLineAt(b,this.geo,value,p);if(!line&&b.includes(0)){this.turn=opp;break;}const w=line?(this.stage.misere?opp:p):0;this.round++;if(w)this.scores[w-1]++;const lead=winner(...this.scores),need=n===3&&this.round>=5?2:3;if((lead&&this.scores[lead-1]>=need)||this.round>=7){this.finish(lead);break;}this.first=w?3-w:3-this.first;this.turn=this.first;this.board.fill(0);this.queues=[[],[]];this.lockUntil=now+1950;break;}
   case 'four':{const row=fourDrop(b,value,p);if(fourLine(b,row,value,p))this.finish(p);else if(!b.includes(0))this.finish(0);else this.turn=opp;break;}
   case 'dots':{this.edges[value]=p;const [r,c]=value.slice(1).split(',').map(Number);let got=0;for(const [y,x] of value[0]==='h'?[[r-1,c],[r,c]]:[[r,c-1],[r,c]]){if(y<0||x<0||y>=n||x>=n||this.boxes[y*n+x])continue;if(['h'+y+','+x,'h'+(y+1)+','+x,'v'+y+','+x,'v'+y+','+(x+1)].every(k=>Object.hasOwn(this.edges,k))){this.boxes[y*n+x]=p;got++;}}this.scores[p-1]+=got;if(this.boxes.every(Boolean))this.finish(winner(...this.scores));else if(!got)this.turn=opp;break;}
   case 'bomb':if(value===this.bomb)this.finish(opp,'bomb');else{if(value<this.bomb)this.lo=value+1;else this.hi=value-1;this.turn=opp;}break;
   case 'match':this.open.push(value);if(this.open.length===2){const same=this.deck[this.open[0]]===this.deck[this.open[1]];this.pending={same};this.lockUntil=now+(same?350:850);}break;
   case 'simon':if(value!==this.sequence[this.pos])this.finish(opp,'wrong');else if(++this.pos===this.sequence.length){this.scores[p-1]=this.sequence.length;if(this.sequence.length>=128){this.finish(0,'test-limit');break;}this.turn=opp;this.grow(now+550);}break;
  }
  this.revision++;
 }
 view(now){this.tick(now);const v={game:this.game,stage:this.stage.id,n:this.n,turn:this.turn,scores:[...this.scores],revision:this.revision,result:this.result?structuredClone(this.result):null,legal:now>=this.lockUntil?structuredClone(this.legal()):[],last:structuredClone(this.last),locked:now<this.lockUntil,lockUntil:this.lockUntil,round:this.round};
  if(this.board)v.board=[...this.board];if(this.game==='dots'){v.edges={...this.edges};v.boxes=[...this.boxes];}if(this.game==='bomb'){v.lo=this.lo;v.hi=this.hi;if(this.result)v.bomb=this.bomb;}
  if(this.game==='match'){v.cols=this.stage.cols;v.cards=this.deck.map((x,i)=>this.done.has(i)||this.open.includes(i)?x:null);v.done=[...this.done];}
  if(this.game==='simon'){const i=Math.floor((now-this.showAt)/this.stage.beat);v.lit=now>=this.showAt&&i>=0&&i<this.sequence.length&&(now-this.showAt)%this.stage.beat<this.stage.beat*.7?this.sequence[i]:null;v.level=this.sequence.length;v.pos=this.pos;}
  return v;
 }
}

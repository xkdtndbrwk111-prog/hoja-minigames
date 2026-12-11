import {rng} from '../physics.mjs';import {shuffle} from './board-rules.mjs';
const st=(id,name,o={})=>({id,name,...o});
export const RACE_GAMES={
 calc:{name:'계산 레이스',stages:[st('add','덧셈',{op:'+',goal:15}),st('sub','뺄셈',{op:'−',goal:15}),st('mul','구구단',{op:'×',goal:15}),st('mix','뒤섞기',{op:'mix',goal:15})]},
 rps:{name:'가위바위보 순발력',stages:[st('win','이겨라',{mode:'win',goal:15}),st('mix','뒤섞기',{mode:'mix',goal:15})]},
 sort:{name:'척척 분류',stages:['odd','big','kind','mul'].map((id,i)=>st(id,['짝수 홀수','50보다','동물 과일','3의 배수'][i],{goal:20,mode:id}))},
 rush:{name:'순서대로',stages:[st('r16','1~16',{n:16,step:1}),st('r25','1~25',{n:25,step:1}),st('x3','3의 배수',{n:16,step:3})]},
 balloon:{name:'풍선 불기',stages:[st('duel','둘이 대결',{min:5,span:18}),st('risk','조마조마',{min:2,span:24})]},
 tiles:{name:'반짝 기억',stages:[st('n4','4×4',{n:4}),st('n5','5×5',{n:5})]},
 stairs:{name:'무한 계단',stages:[st('race','40초 경주',{duration:40})]},
 archery:{name:'호자 양궁',stages:[st('duel','둘이 대결',{sway:.8}),st('hard','바람 부는 날',{sway:1.25})]},
 stack:{name:'탑 쌓기',stages:[st('duel','둘이 대결')]},
 spot:{name:'같은 그림 찾기',stages:[st('p4','쉬움',{per:4,goal:8}),st('p6','보통',{per:6,goal:8}),st('p9','어려움',{per:8,goal:8})]},
 stroop:{name:'색깔 함정',stages:[st('ink','글자 색',{mode:'ink',goal:10}),st('mix','뒤섞기',{mode:'mix',goal:10})]}
};
const animals=['곰','병아리','소','개','코끼리','개구리','기린','원숭이','판다','펭귄','돼지','토끼'],fruits=['사과','바나나','체리','포도','오렌지','레몬','멜론','파인애플','복숭아','딸기','키위','배'],hands=['바위','가위','보'],colors=['빨강','파랑','초록','노랑'],icons=['🍎','🍌','🍇','🍓','⭐','🌙','🏀','🎈','🐟','🎵','🌼','🔥','🍀','🚀','🐢','🍦'];
const ri=(r,n)=>Math.floor(r()*n),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function question(g,s,r){
 if(g==='calc'){const op=s.op==='mix'?['+','−','×'][ri(r,3)]:s.op;let a,b,answer;if(op==='+'){a=2+ri(r,48);b=2+ri(r,48);answer=a+b;}else if(op==='−'){a=10+ri(r,60);b=1+ri(r,a-1);answer=a-b;}else{a=2+ri(r,8);b=2+ri(r,8);answer=a*b;}const opts=new Set([answer]);while(opts.size<4){const v=answer+ri(r,21)-10;if(v>=0)opts.add(v);}return {text:a+' '+op+' '+b,options:shuffle([...opts],r),answer};}
 if(g==='rps'){const h=ri(r,3),o=s.mode==='win'?'win':['win','lose','tie'][ri(r,3)];return {text:hands[h]+' · '+(o==='win'?'이겨라!':o==='lose'?'져라!':'비겨라!'),options:hands,answer:hands[o==='win'?(h+2)%3:o==='lose'?(h+1)%3:h]};}
 if(g==='spot'){const a=shuffle(icons,r),per=s.per,left=shuffle([a[0],...a.slice(1,per)],r),right=shuffle([a[0],...a.slice(per,per*2-1)],r);return {text:'같은 그림 하나를 찾으세요',left,right,options:left,answer:a[0]};}
 if(g==='stroop'){const word=ri(r,4),ink=(word+1+ri(r,3))%4,ask=s.mode==='mix'&&r()<.5?'word':'ink';return {text:colors[word],ink,ask,options:colors,answer:colors[ask==='ink'?ink:word]};}
 if(s.mode==='odd'){const n=1+ri(r,99);return {text:String(n),options:['짝수','홀수'],answer:n%2?'홀수':'짝수'};}
 if(s.mode==='big'){let n=1+ri(r,99);if(n===50)n=51;return {text:String(n),options:['50보다 작아요','50보다 커요'],answer:n>50?'50보다 커요':'50보다 작아요'};}
 if(s.mode==='mul'){const n=2+ri(r,60);return {text:String(n),options:['3의 배수','아니에요'],answer:n%3===0?'3의 배수':'아니에요'};}
 const k=ri(r,2);return {text:k?fruits[ri(r,12)]:animals[ri(r,12)],options:['동물','과일'],answer:k?'과일':'동물'};
}
export function stackX(blocks,speed,elapsed){const max=1-blocks.at(-1).w,dir=blocks.length%2?1:-1,start=dir===1?0:max;if(max<=0)return 0;const x=((start+dir*elapsed*speed)%(2*max)+2*max)%(2*max);return x<=max?x:2*max-x;}
const qGames=['calc','rps','sort','spot','stroop'];
const order=(a,b)=>b.score-a.score||(a.completedAt??Infinity)-(b.completedAt??Infinity)||a.id.localeCompare(b.id);
export class RaceMatch{
 constructor(game,stage,seed,ids,startAt){
  if(!Object.hasOwn(RACE_GAMES,game)||ids.length<2||ids.length>150||new Set(ids).size!==ids.length)throw Error('invalid race');
  this.game=game;this.stage=RACE_GAMES[game].stages.find(x=>x.id===stage);if(!this.stage)throw Error('invalid stage');this.startAt=startAt;this.endAt=startAt+(this.stage.duration||120)*1000;this.result=null;this.revision=0;this.players=new Map();this.random=rng(seed);this.dirs=[];
  for(const id of ids){const p={id,random:rng(seed),score:0,round:0,done:false,completedAt:null,lastAt:-Infinity,lockedUntil:startAt,feedback:null,balloonCount:0};this.players.set(id,p);
   if(qGames.includes(game))p.q=question(game,this.stage,p.random);
   if(game==='rush')p.values=shuffle(Array.from({length:this.stage.n},(_,i)=>(i+1)*this.stage.step),p.random);
   if(game==='balloon'){p.pot=0;p.limit=this.stage.min+ri(p.random,this.stage.span);}
   if(game==='tiles'){p.level=1;this.showTiles(p,startAt);}
   if(game==='stairs'){p.dir=this.dir(0);p.stunUntil=startAt;}
   if(game==='archery'){p.phase=p.random()*9;p.left=10;p.holes=[];}
   if(game==='stack'){p.blocks=[{x:.3,w:.4}];p.speed=.45;p.moveAt=startAt;}
  }
 }
 dir(i){while(this.dirs.length<=i){const n=this.dirs.length;this.dirs.push(n===0?(this.random()<.5?1:-1):this.dirs[n-1]*(this.random()<.36?-1:1));}return this.dirs[i];}
 showTiles(p,t){p.found=[];p.tiles=shuffle(Array.from({length:this.stage.n**2},(_,i)=>i),p.random).slice(0,Math.min(p.level+2,this.stage.n**2-2));p.showAt=t;p.lockedUntil=t+800+p.tiles.length*120;}
 finish(p,t){p.done=true;p.completedAt=t;}
 settle(t){if(this.result||t<this.startAt)return;const a=[...this.players.values()];if(t<this.endAt&&!a.every(p=>p.done))return;const rows=a.map(p=>({id:p.id,score:p.score,completedAt:p.completedAt,outcome:p.done?'complete':'timeup'})).sort(order);rows.forEach((p,i)=>p.rank=i&&p.score===rows[i-1].score&&p.completedAt===rows[i-1].completedAt?rows[i-1].rank:i+1);this.result={at:Math.min(t,this.endAt),rows};this.revision++;}
 move(id,a,t){this.settle(t);const p=this.players.get(id);if(!p||this.result||t<this.startAt||t>=this.endAt||p.done||t<p.lockedUntil||t-p.lastAt<40||a?.round!==p.round)throw Error('action unavailable');const v=a.value,s=this.stage,g=this.game;let ok=true;
  if(qGames.includes(g)){if(!p.q.options.includes(v))throw Error('invalid answer');ok=v===p.q.answer;p.score=Math.max(0,p.score+(ok?1:-1));p.q=question(g,s,p.random);if(p.score>=s.goal)this.finish(p,t);}
  else if(g==='rush'){if(!p.values.includes(v))throw Error('invalid number');ok=v===(p.score+1)*s.step;if(ok)p.score++;if(p.score>=s.n)this.finish(p,t);}
  else if(g==='balloon'){if(!['blow','stop'].includes(v)||v==='stop'&&!p.pot)throw Error('invalid balloon');if(v==='blow')p.pot++;if(v==='stop'||p.pot>=p.limit){ok=v==='stop';if(ok)p.score+=p.pot;p.pot=0;if(++p.balloonCount===5)this.finish(p,t);else p.limit=s.min+ri(p.random,s.span);}}
  else if(g==='tiles'){if(!Number.isInteger(v)||v<0||v>=s.n*s.n||p.found.includes(v))throw Error('invalid tile');ok=p.tiles.includes(v);if(!ok)this.finish(p,t);else{p.found.push(v);if(p.found.length===p.tiles.length){p.score=p.level++;this.showTiles(p,t+700);}}}
  else if(g==='stairs'){if(!['forward','turn'].includes(v)||t<p.stunUntil)throw Error('invalid step');const d=v==='turn'?-p.dir:p.dir;ok=d===this.dir(p.score);p.dir=d;if(ok)p.score++;else{p.score=Math.max(0,p.score-5);p.dir=this.dir(p.score);p.stunUntil=t+1000;}}
  else if(g==='archery'){if(v!=='shoot')throw Error('invalid shot');const at=p.phase+(t-this.startAt)/1000*s.sway,x=Math.sin(at*1.7)*.92,y=Math.sin(at*2.31+1.1)*.92,pts=clamp(10-Math.floor(Math.hypot(x,y)*10),0,10);p.holes.push({x,y,pts});p.score+=pts;p.left--;p.lockedUntil=t+350;if(!p.left)this.finish(p,t);}
  else if(g==='stack'){if(v!=='drop')throw Error('invalid drop');const last=p.blocks.at(-1),x=stackX(p.blocks,p.speed,(t-p.moveAt)/1000),left=Math.max(last.x,x),right=Math.min(last.x+last.w,x+last.w),keep=right-left;ok=keep>.004;if(!ok)this.finish(p,t);else{p.blocks.push(Math.abs(x-last.x)<.012?{...last}:{x:left,w:keep});p.score++;p.speed=Math.min(1.15,p.speed+.022);p.moveAt=t;}}
  else throw Error('unsupported game');
  p.round++;p.lastAt=t;p.feedback=ok?'ok':'miss';this.revision++;this.settle(t);
 }
 view(id,t){this.settle(t);const p=this.players.get(id);if(!p)throw Error('unauthorized');const g=this.game,s=this.stage,v={game:g,stage:s.id,round:p.round,score:p.score,done:p.done,feedback:p.feedback,locked:t<p.lockedUntil,lockedUntil:p.lockedUntil,startAt:this.startAt,endAt:this.endAt,now:t,result:structuredClone(this.result),leaders:[...this.players.values()].sort(order).slice(0,10).map(x=>({id:x.id,score:x.score,done:x.done}))};
  if(p.q){const {answer,...q}=p.q;v.question=q;}
  if(g==='rush'){v.values=[...p.values];v.next=(p.score+1)*s.step;}
  if(g==='balloon'){v.pot=p.pot;v.balloon=p.balloonCount+1;}
  if(g==='tiles'){v.n=s.n;v.level=p.level;v.lit=t>=p.showAt&&t<p.lockedUntil?[...p.tiles]:[];v.found=[...p.found];}
  if(g==='stairs'){v.dir=p.dir;v.path=Array.from({length:12},(_,i)=>this.dir(p.score+i));v.stunned=t<p.stunUntil;}
  if(g==='archery'){v.phase=p.phase;v.sway=s.sway;v.left=p.left;v.holes=structuredClone(p.holes);}
  if(g==='stack'){v.blocks=structuredClone(p.blocks);v.moveAt=p.moveAt;v.speed=p.speed;}
  return v;
 }
}

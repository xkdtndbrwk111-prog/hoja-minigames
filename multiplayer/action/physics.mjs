import {rng} from '../physics.mjs';import {jumpWorld} from './jump-original.mjs';
export const ACTION_GAMES={mole:{name:'두더지 잡기',duration:30},pop:{name:'풍선 터뜨리기',duration:30},slash:{name:'과일 베기',duration:45},bricks:{name:'벽돌 깨기',duration:90},dodge:{name:'별똥별 피하기',duration:120},jump:{name:'호자 점프',duration:60}};
export const W=960,H=540,HZ=60,DT=1/HZ;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),rand=(r,n)=>Math.floor(r()*n),fruit=['apple','orange','melon','grapes','strawberry','banana','kiwi'];
export function createAction(game,seed){
 if(!Object.hasOwn(ACTION_GAMES,game))throw Error('game');
 const w={game,seed,random:rng(seed),tick:0,score:0,done:false,clear:false,wait:0,items:[],nextId:0,x:.5};
 if(game==='mole'){w.holes=Array.from({length:9},()=>({left:0,kind:'mole',hit:false}));w.wait=.3;}
 if(game==='slash')w.wait=.2;
 if(game==='bricks'){w.bricks=Array.from({length:40},(_,i)=>({r:Math.floor(i/8),c:i%8,alive:true}));w.ball=null;w.serve=.5;}
 if(game==='dodge'){w.hearts=3;w.pts=0;w.hurt=0;w.wait=.5;}
 if(game==='jump')w.jump=jumpWorld(seed);
 return w;
}
function addScore(w,n){w.score=Math.max(0,w.score+n);}
function point(p){return p&&Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1;}
export function actionInput(w,a){
 if(w.done||!a)return;
 const g=w.game,v=a.value;
 if(g==='mole'&&a.type==='tap'&&Number.isInteger(v)&&v>=0&&v<9){const h=w.holes[v];if(h.left>0&&!h.hit){h.hit=true;h.left=.18;addScore(w,h.kind==='gold'?3:h.kind==='bomb'?-2:1);}}
 if(g==='pop'&&a.type==='point'&&point(v)){const x=v.x*W,y=v.y*H;const h=[...w.items].reverse().find(i=>!i.cut&&Math.abs(i.x+i.size/2+Math.sin(i.wob)*10-x)<i.size/2&&y>=i.y&&y<=i.y+i.size*1.2);if(h){h.cut=true;addScore(w,h.kind==='gold'?3:h.kind==='bomb'?-2:1);}}
 if(g==='slash'&&a.type==='swipe'&&point(v?.a)&&point(v?.b)){const ax=v.a.x*W,ay=v.a.y*H,bx=v.b.x*W,by=v.b.y*H,dx=bx-ax,dy=by-ay,len=dx*dx+dy*dy||1;for(const it of w.items){if(it.cut)continue;const k=clamp(((it.x-ax)*dx+(it.y-ay)*dy)/len,0,1);if(Math.hypot(ax+dx*k-it.x,ay+dy*k-it.y)<it.r){it.cut=true;addScore(w,it.bomb?-3:it.gold?3:1);}}}
 if(['bricks','dodge'].includes(g)&&a.type==='move'&&Number.isFinite(v))w.x=clamp(v,g==='bricks'?.08:.04,g==='bricks'?.92:.96);
 if(g==='jump'&&a.type==='jump')w.flap=true;
}
export function stepAction(w,inputs=[]){
 if(w.done)return;for(const a of inputs.slice(0,32))actionInput(w,a);w.tick++;const t=w.tick/HZ,r=w.random,g=w.game;w.wait-=DT;
 if(g==='mole'){
  if(w.wait<=0){w.wait=Math.max(.32,.8-t*.012);const roll=r(),kind=roll<.08?'gold':roll<.24?'bomb':'mole',free=w.holes.filter(h=>h.left<=0);if(free.length){const h=free[rand(r,free.length)];Object.assign(h,{kind,left:Math.max(.65,1.5-t*.025),hit:false});}}
  for(const h of w.holes)h.left=Math.max(0,h.left-DT);
 }else if(g==='pop'){
  if(w.wait<=0){w.wait=.5;const roll=r(),kind=roll<.07?'gold':roll<.2?'bomb':'plain',size=clamp(W*.15,54,130);w.items.push({id:++w.nextId,kind,size,x:r()*(W-size),y:H+size,vy:H/4.6*(.8+r()*.6+t*.012),wob:r()*6,cut:false});}
  for(const it of w.items){it.y-=it.vy*DT;it.wob+=DT*2;}w.items=w.items.filter(i=>!i.cut&&i.y>=-140);
 }else if(g==='slash'){
  if(w.wait<=0){w.wait=Math.max(.42,.85-t*.012);const rad=clamp(Math.min(W,H)*.075,26,62),roll=r(),bomb=roll<.14,gold=!bomb&&roll<.22,x=rad+r()*(W-rad*2);w.items.push({id:++w.nextId,x,y:H+rad,r:rad,vy:-H*(1.35+r()*.32),vx:(W/2-x)*(.25+r()*.5),bomb,gold,pic:bomb?'bomb':gold?'star':fruit[rand(r,fruit.length)],spin:r()*6,cut:false});}
  for(const it of w.items){it.vy+=H*1.25*DT;it.x+=it.vx*DT;it.y+=it.vy*DT;it.spin+=DT*3;}w.items=w.items.filter(i=>!i.cut&&i.y<H+i.r*2);
 }else if(g==='bricks'){
  const pw=W*.2,ph=clamp(H*.03,10,18),py=H-ph-clamp(H*.035,14,30),rad=clamp(Math.min(W,H)*.018,8,14),bw=W/8,bh=clamp(H*.05,16,34),top=H*.05;
  if(!w.ball){w.serve-=DT;if(w.serve<=0)w.ball={x:w.x*W,y:py-rad-2,vx:(r()<.5?-1:1)*W*.32,vy:-H*.62};}
  const b=w.ball;if(b){for(let s=0;s<2;s++){b.x+=b.vx*DT/2;b.y+=b.vy*DT/2;if(b.x<rad){b.x=rad;b.vx=Math.abs(b.vx);}if(b.x>W-rad){b.x=W-rad;b.vx=-Math.abs(b.vx);}if(b.y<rad){b.y=rad;b.vy=Math.abs(b.vy);}
   if(b.vy>0&&b.y+rad>=py&&b.y-rad<=py+ph&&Math.abs(b.x-w.x*W)<=pw/2+rad){b.vy=-Math.abs(b.vy);b.vx=(b.x-w.x*W)/(pw/2)*W*.48;b.y=py-rad;}
   for(const k of w.bricks){if(!k.alive)continue;const x=k.c*bw,y=top+k.r*bh;if(b.x+rad>x&&b.x-rad<x+bw&&b.y+rad>y&&b.y-rad<y+bh){k.alive=false;b.vy=-b.vy*1.008;b.vx*=1.008;addScore(w,1);break;}}
  }if(b.y>H+rad){w.ball=null;w.serve=.8;addScore(w,-2);}}
  if(w.bricks.every(k=>!k.alive)){w.clear=true;w.done=true;}
 }else if(g==='dodge'){
  w.pts+=DT;w.hurt=Math.max(0,w.hurt-DT);const size=Math.min(H*.17,W*.2),py=H-size*.72,px=w.x*W;
  if(w.wait<=0){w.wait=Math.max(.2,.72-t*.012);const star=r()<.14,rad=Math.min(W,H)*(star?.05:.04+r()*.035);w.items.push({id:++w.nextId,x:rad+r()*(W-2*rad),y:-rad,r:rad,star,v:H*(.42+r()*.25+Math.min(.5,t*.011)),spin:r()*6});}
  for(const it of w.items){it.y+=it.v*DT;it.spin+=DT*3;if(Math.hypot(it.x-px,it.y-py)<it.r+size*.36){it.gone=true;if(it.star)w.pts+=3;else if(w.hurt<=0){w.hearts--;w.hurt=.8;if(w.hearts<=0){w.done=true;break;}}}}
  w.items=w.items.filter(i=>!i.gone&&i.y<H+i.r*2);w.score=Math.floor(w.pts);
 }else if(g==='jump'){w.jump.step(!!w.flap,w.tick);w.flap=false;w.score=w.jump.score();}
 if(w.tick>=ACTION_GAMES[g].duration*HZ)w.done=true;
}
export function actionSnapshot(w){return {tick:w.tick,score:w.score,done:w.done,clear:w.clear};}

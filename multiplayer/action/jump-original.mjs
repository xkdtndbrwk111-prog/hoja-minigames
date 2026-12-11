// Original lane physics extracted from d928aa69 src/js/jump.js.
// Fixed duel lane, no DOM/audio/FX. Two original 120 Hz steps per 60 Hz tick.
export function jumpWorld(seed){
 const TILE=64,CELL=64,FOOT=61,HALF=27,FLOOR=128,BOOST_NEED=5,SPEED=115,GRAV=900,JV=[335,315,295],FALL_MAX=520,H=360;
 const G={seed,mode:'duel',phase:'play',rush:false};const roundBegin=()=>{},beep=()=>{},burst=()=>{},banner=()=>{},stepFx=()=>{},endSolo=()=>{throw Error('duel only');};
 const hash=(a,b)=>{let h=Math.imul(a*73856093^b*19349663,0x5bd1e995);h^=h>>>13;h=Math.imul(h,0x5bd1e995);return ((h^h>>>15)>>>0)/4294967296;};
const lerp=(a,b,t)=>a+(b-a)*t;
const clamp=(v,a,b)=>v<a?a:v>b?b:v;


 function makeLane(id,vx,vw,lc,rc,shared){
  const LX=vx+lc*TILE,RX=vx+vw-rc*TILE;
  const L={id,vx,vw,lc,rc,LX,RX,sw:RX-LX,shared,started:false,cam:-(H-26),scroll:0,maxAlt:0,plats:[],fish:[],pots:[],birds:[],fx:[],nextY:0,gen:0,trailGen:0,prev:null,seed:G.seed,
    potN:0,potT:8,birdN:0,birdT:14,shake:0,out:0,gauge:0,nextMile:10,beatBest:false,
    p:{x:(LX+RX)/2,y:0,vy:0,dir:id?1:-1,on:null,left:3,lock:0,blink:0,anim:0,landT:0,sx:1,sy:1,boost:0},el:{}};
  const g0={x:LX,y:0,w:L.sw,wall:0,ground:true,type:'n'};
  L.plats.push(g0);L.p.on=g0;L.prev=g0;
  return L;
}

 function fillPlats(L){
  while(L.nextY>L.cam-260){
    const i=++L.gen,r=(k)=>hash(L.seed+i*17,k*131+i),f=-L.nextY/FLOOR,duel=L.sw<300,hard=clamp((f-40)/40,0,1);
    L.nextY-=Math.round(lerp(58+24*hard,(f>12?124:108)+8*hard,r(1))/4)*4;
    const y=L.nextY,minW=(duel?80:96)-Math.round(hard*3)*8,maxW=(duel?144:176)-(f>30?32:0)-48*hard;
    const kind=r(7);
    let type='n';
    if(f>=4&&kind<.16)type='move';else if(f>=9&&kind<.3)type='crumble';else if(f>=6&&kind<.38)type='spring';
    let w=type==='spring'?64:type==='move'?minW:Math.round(lerp(minW,maxW,r(2))/16)*16;
    const prev=L.prev,reach=duel?70:84,range=type==='move'?Math.min(44,(L.sw-w)/2-8):0;
    let lo=Math.max(L.LX+range,prev.x-w-reach),hi=Math.min(L.RX-w-range,prev.x+prev.w+reach);
    if(prev.ground||lo>hi){lo=L.LX+range;hi=L.RX-w-range;}
    let x=Math.round(lerp(lo,hi,r(3))/4)*4,wall=0;
    if(type!=='move'){if(x-L.LX<32){x=L.LX;wall=-1;}else if(L.RX-x-w<32){x=L.RX-w;wall=1;}}
    const pl={x,y,w,wall,type,x0:x,range,ph:r(11)*6,t:0,fall:false,sq:0};
    L.plats.push(pl);L.prev=pl;
    if(r(4)<(duel?.4:.6)-.4*hard){
      const w2=Math.round(lerp(minW,duel?112:128,r(5))/16)*16,left=x-L.LX,right=L.RX-x-w,y2=y+Math.round(lerp(-12,28,r(6))/4)*4;
      const mk=(nx,wl)=>L.plats.push({x:nx,y:y2,w:w2,wall:wl,type:'n',x0:nx,range:0,ph:0,t:0,fall:false,sq:0});
      if(left>=right&&left>=w2+40)mk(L.LX,-1);else if(right>=w2+40)mk(L.RX-w2,1);
    }
    // Fish trail: an arc from the last ledge to this one, so it also shows where to jump next.
    if(type!=='move'&&prev.type!=='move'&&!prev.ground&&i-L.trailGen>2&&r(8)<.34*(1-.5*hard)){
      L.trailGen=i;
      const ex=x+w/2,a0=prev.x+16,a1=prev.x+prev.w-16,near=clamp(ex,a0,a1),sx=Math.abs(near-ex)<48?clamp(ex+(ex<(L.LX+L.RX)/2?56:-56),a0,a1):near,n=r(9)<.5?3:4;
      for(let k=0;k<n;k++){const t=k/(n-1);L.fish.push({x:clamp(lerp(sx,ex,t),L.LX+HALF,L.RX-HALF),y:lerp(prev.y,y,t)-26-34*Math.sin(t*Math.PI),got:false});}
    }
  }
  const lim=L.cam+H+160;
  L.plats=L.plats.filter(q=>q.y<lim);L.fish=L.fish.filter(o=>o.y<lim&&!o.got);
}

 function jump(L){
  const p=L.p;
  if(G.phase!=='play'||L.out>0||p.lock>0||p.left<=0||p.boost>0)return;
  roundBegin();
  if(!L.started){L.started=true;L.el.hint.style.display='none';}
  const n=3-p.left;p.vy=-JV[n];p.left--;p.on=null;p.landT=0;p.sx=.78;p.sy=1.28;
  burst(L,p.x,p.y,n===2?12:6,n===2?'#ffe27a':'#fff8e8',70+n*30);
  beep(420+n*170,.09,'square',.05);if(n===2)beep(1040,.14,'triangle',.05);
}
function landRange(L,q){return q.ground?[L.LX+HALF,L.RX-HALF]:[Math.max(L.LX+HALF,q.x+10),Math.min(L.RX-HALF,q.x+q.w-10)];}
function hitHoja(L){
  const p=L.p;p.blink=1.1;p.lock=.45;L.shake=.25;L.gauge=Math.max(0,L.gauge-1);
  if(p.on)p.left=3;else{p.left=0;p.vy=Math.max(p.vy,170);}
  burst(L,p.x,p.y-24,10,'#ff7a5c',110);beep(150,.2,'sawtooth',.07);
}

 function stepLane(L,dt,live){
  stepFx(L,dt);
  const p=L.p;p.anim+=dt;p.sx=lerp(p.sx,1,Math.min(1,dt*12));p.sy=lerp(p.sy,1,Math.min(1,dt*12));
  if(L.out>0){L.out-=dt;if(L.out<=0)respawn(L);return;}
  p.lock=Math.max(0,p.lock-dt);p.blink=Math.max(0,p.blink-dt);p.landT=Math.max(0,p.landT-dt);
  for(const q of L.plats){
    q.sq=Math.max(0,q.sq-dt);
    if(q.type==='move'){q.ph+=dt*1.4;const nx=q.x0+Math.sin(q.ph)*q.range,d=nx-q.x;q.x=nx;if(p.on===q)p.x+=d;}
    if(q.type==='crumble'&&q.t>0&&!q.fall){q.t-=dt;if(q.t<=0){q.fall=true;burst(L,q.x+q.w/2,q.y,10,'#8a6a4f',70);beep(110,.14,'square',.05);if(p.on===q){p.on=null;p.vy=30;}}}
    if(q.fall)q.y+=170*dt;
  }
  p.x+=p.dir*SPEED*dt;
  if(p.boost>0){
    p.boost-=dt;p.vy=-430;p.y+=p.vy*dt;
    if(p.x<L.LX+HALF){p.x=L.LX+HALF;p.dir=1;}else if(p.x>L.RX-HALF){p.x=L.RX-HALF;p.dir=-1;}
    burst(L,p.x,p.y-8,1,Math.random()<.5?'#ffe27a':'#ff9a4a',50);
    if(p.boost<=0){p.vy=-180;p.left=3;p.blink=.5;const nx=clamp(Math.round(p.x+p.dir*33-56),L.LX,L.RX-112);L.plats.push({x:nx,y:Math.round(p.y+44),w:112,wall:0,type:'n',x0:nx,range:0,ph:0,t:0,fall:false,sq:0});burst(L,p.x,p.y+44,10,'#ffe27a',90);}
  }else if(p.on){
    const [lo,hi]=landRange(L,p.on);
    if(p.x<lo){p.x=lo;p.dir=1;}else if(p.x>hi){p.x=hi;p.dir=-1;}
    p.y=p.on.y;
  }else{
    if(p.x<L.LX+HALF){p.x=L.LX+HALF;p.dir=1;}else if(p.x>L.RX-HALF){p.x=L.RX-HALF;p.dir=-1;}
    const y0=p.y;p.vy=Math.min(FALL_MAX,p.vy+GRAV*dt);p.y+=p.vy*dt;
    if(p.vy>0)for(const q of L.plats){
      if(!q.fall&&y0<=q.y&&p.y>=q.y&&p.x>=q.x-10&&p.x<=q.x+q.w+10){
        p.y=q.y;p.left=3;
        if(q.type==='spring'){p.vy=-560;q.sq=.22;p.sx=.8;p.sy=1.3;burst(L,p.x,p.y,8,'#ff6b5c',90);beep(520,.18,'triangle',.08);beep(780,.2,'triangle',.05);break;}
        p.vy=0;p.on=q;p.landT=.12;p.sx=1.28;p.sy=.74;const [lo,hi]=landRange(L,q);p.x=clamp(p.x,lo,hi);
        if(q.type==='crumble'&&q.t<=0){q.t=.85;beep(190,.08,'square',.04);}
        burst(L,p.x,p.y,5,'#efe6d0',55,30);beep(190,.05,'triangle',.05);
        break;
      }
    }
  }
  if(!live)return;
  // Fish fill the boost gauge; the fifth one launches Hoja.
  for(const o of L.fish){
    if(!o.got&&Math.abs(o.x-p.x)<30&&o.y>p.y-52&&o.y<p.y+8){
      o.got=true;L.gauge+=G.rush?2:1;burst(L,o.x,o.y,6,'#bfeaf7',70);beep(740+L.gauge*110,.08,'square',.05);
      if(L.gauge>=BOOST_NEED){L.gauge-=BOOST_NEED;p.boost=.95;p.on=null;p.lock=0;L.shake=.2;banner(L,'슈퍼 점프!');beep(600,.5,'sawtooth',.05);beep(900,.5,'square',.03);break;}
    }
  }
  const alt=-p.y;
  if(alt>L.maxAlt){
    L.maxAlt=alt;const n=Math.floor(alt/FLOOR);L.el.hud.textContent=n+'층';
    if(n>=L.nextMile){banner(L,L.nextMile+'층 돌파!');L.nextMile+=10;burst(L,p.x,p.y-30,18,'#ffe27a',150);beep(880,.1,'square',.05);beep(1175,.2,'square',.05);}
    if(G.mode==='solo'&&!L.beatBest){const b=readBest();if(b>0&&n>b){L.beatBest=true;banner(L,'최고 기록 돌파!');beep(1320,.3,'triangle',.07);}}
  }
  if(L.maxAlt>60)L.scroll=Math.min(26,Math.max(4,L.scroll+dt*.14));
  L.cam-=L.scroll*dt;
  const want=p.y-H*.58;if(want<L.cam)L.cam=lerp(L.cam,want,Math.min(1,dt*(p.boost>0?9:5)));
  L.cam=Math.min(L.cam,-(H-26));
  fillPlats(L);
  // Hazards: both lanes draw from the same seeded schedule, so a duel stays fair.
  L.potT-=dt;
  if(L.potT<=0&&L.maxAlt>200){const k=++L.potN,r=j=>hash(L.seed+k*29,j+7);L.potT=lerp(7,3.6,Math.min(1,L.maxAlt/3000))+r(1)*2;L.pots.push({x:L.LX+24+r(2)*(L.sw-48),warn:.9,y:0,vy:0});}
  L.birdT-=dt;
  if(L.birdT<=0&&L.maxAlt>1000){const k=++L.birdN,r=j=>hash(L.seed+k*43,j+3),dir=r(1)<.5?1:-1;L.birdT=lerp(9,5,Math.min(1,L.maxAlt/5000))+r(2)*3;L.birds.push({dir,x:dir>0?L.LX-30:L.RX+30,y:p.y-24,warn:1,fl:0});}
  for(const o of L.pots){
    if(o.warn>0){o.warn-=dt;if(o.warn<=0){o.y=L.cam-24;o.vy=150;}continue;}
    o.vy+=240*dt;o.y+=o.vy*dt;
    if(Math.abs(o.x-p.x)<26&&o.y>p.y-44&&o.y<p.y+4){
      if(p.boost>0){burst(L,o.x,o.y,10,'#c76b3a',120);o.y=1e9;beep(300,.1,'square',.05);}
      else if(p.blink<=0){o.y=1e9;hitHoja(L);}
    }
  }
  L.pots=L.pots.filter(o=>o.warn>0||o.y<L.cam+H+60);
  for(const o of L.birds){
    o.fl+=dt;if(o.warn>0){o.warn-=dt;continue;}
    o.x+=o.dir*135*dt;
    if(Math.abs(o.x-p.x)<30&&o.y>p.y-50&&o.y<p.y+6){
      if(p.boost>0){burst(L,o.x,o.y,10,'#c3cad6',120);o.x=1e9;beep(300,.1,'square',.05);}
      else if(p.blink<=0){o.x=1e9;hitHoja(L);}
    }
  }
  L.birds=L.birds.filter(o=>o.x>L.LX-60&&o.x<L.RX+60&&o.y<L.cam+H+60);
  if(p.y>L.cam+H+90)fell(L);
}
function fell(L){
  L.shake=.3;beep(240,.3,'triangle',.08);
  if(G.mode==='solo'){endSolo(L);return;}
  // Duel: lose time and the gauge instead of the match.
  L.out=1;L.gauge=0;banner(L,'다시 올라가요!');
}
function respawn(L){
  const p=L.p,top=L.cam+H*.3,bot=L.cam+H*.8;
  const c=L.plats.filter(q=>!q.fall&&q.type==='n'&&q.y>top&&q.y<bot).sort((a,b)=>b.y-a.y)[0];
  p.boost=0;p.left=3;p.blink=2;p.lock=0;
  if(c){p.on=c;p.y=c.y;p.x=c.x+c.w/2;p.vy=0;p.x=clamp(p.x,L.LX+HALF,L.RX-HALF);}
  else{p.on=null;p.y=L.cam+70;p.vy=0;p.x=(L.LX+L.RX)/2;}
}

 const L=makeLane(0,0,480,2,1,true);L.el={hint:{style:{}},hud:{textContent:''}};fillPlats(L);
 return {lane:L,step(flap,tick){G.rush=tick>=3000;if(flap)jump(L);stepLane(L,1/120,true);stepLane(L,1/120,true);},score(){return Math.floor(L.maxAlt/FLOOR);}};
}

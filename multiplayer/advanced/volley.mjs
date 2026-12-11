// Original volleyball rules, 120 Hz headless physics, presentation hooks suppressed.
import {rng} from '../physics.mjs';
const VB_STAGES=[
    {id:'std',name:'기본',desc:'7점 먼저 내면 승리',target:7,br:50,g:1500,speed:1,net:300},
    {id:'big',name:'큰 공',desc:'크고 천천히 떨어지는 공 · 저학년에게 좋아요',target:7,br:68,g:1050,speed:.85,net:280},
    {id:'fast',name:'빠른 공',desc:'공이 빠르게 오가요',target:7,br:46,g:1900,speed:1.2,net:300},
    {id:'net',name:'높은 네트',desc:'네트가 높아 강타가 어려워요',target:7,br:50,g:1500,speed:1,net:400},
    {id:'long',name:'11점 승부',desc:'11점 먼저 내면 승리',target:11,br:50,g:1500,speed:1,net:300},
  ];
  
export {VB_STAGES};
export function createVolley(stageId='std',seed=1){
 const stage=VB_STAGES.find(s=>s.id===stageId);if(!stage)throw Error('stage');
 let eventId=0;const events=[];const emit=(name,gain=1,rate=1)=>{events.push({id:++eventId,name,gain,rate});if(events.length>32)events.shift();};
 const aiLevel=0,clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),noop=()=>{},sfx=emit,cheer=noop,vbFloat=noop,vbSpark=noop,roundBegin=noop,sxPlay=noop,sxCue=noop,vbAi=noop;
 const SIDE_GLOW=['#7ff0da','#ffb59c'],SIDE_COLOR=SIDE_GLOW,SPECIALS={HOJA:{name:'호자'},NAHANSANG:{name:'나한상'}},choices=['HOJA','NAHANSANG'],vbCutEl={hidden:true};
 const VB_PR=84,VB_SPEED=640,VB_JUMP=1180,VB_PG=2350,VB={phase:'idle',stage,W:1920,H:1080,GY:760,players:[],scores:[0,0],gauge:[0,0],cut:null,server:rng(seed)()<.5?0:1,timer:0,freeze:0,shake:0,trail:[],touches:0,rallies:[],cShown:0,winner:-1};
 const vbNetX=()=>VB.W/2;
  function vbPlayer(side){
    return {side,x:side===0?VB.W*.22:VB.W*.78,y:VB.GY-VB_PR,vx:0,vy:0,left:false,right:false,armed:0,cool:0,air:false,land:0,mood:'neutral',moodT:0,tx:0,err:0};
  }
  
 function vbServe(wait){
    VB.ball={x:VB.server===0?VB.W*.22:VB.W*.78,y:VB.GY-560,vx:0,vy:0,spin:0,hot:0};
    VB.players.forEach(p=>{p.x=p.side===0?VB.W*.22:VB.W*.78;p.y=VB.GY-VB_PR;p.vx=0;p.vy=0;p.air=false;p.armed=0;});
    VB.timer=wait;VB.touches=0;VB.trail=[];VB.phase='serve';VB.aiT=0;
  }
  
 const VB_G_TOUCH=5,VB_G_SMASH=9,VB_G_LOST=10,VB_CUT=1.35;
  function vbCharge(side,n){
    const was=VB.gauge[side];VB.gauge[side]=Math.min(100,was+n);
    if(was<100&&VB.gauge[side]>=100){vbFloat(side?VB.W*.75:VB.W*.25,VB.GY*.3,'필살기 준비!','#c0532f',58,1.2);sfx('item',.9,1.2);}
  }
  function vbSetMood(p,mood,t=1.3){p.mood=mood;p.moodT=t;}
  function vbJumpPress(p){
    if(VB.phase!=='play'&&VB.phase!=='serve'&&VB.phase!=='countdown')return;
    if(VB.cut)return;
    if(!p.air){p.vy=-VB_JUMP;p.air=true;sfx('tap',.6,1.2);}
    // A press while airborne arms the smash for the next ball contact.
    else p.armed=.3;
  }
  
 function vbScore(winner){
    VB.scores[winner]++;VB.rallies.push(VB.touches);vbCharge(1-winner,VB_G_LOST);
    const b=VB.ball;vbSpark(b.x,VB.GY,34,[SIDE_GLOW[winner],'#ffffff','#ffe08a'],720);VB.shake=1;
    sfx('goal',1);sfx('boom',.5);cheer(.7);
    vbSetMood(VB.players[winner],'happy',1.8);vbSetMood(VB.players[1-winner],'sad',1.8);
    VB.server=winner;
    const t=VB.stage.target;
    if(VB.scores[winner]>=t){vbFinish(winner);return;}
    if(Math.max(...VB.scores)===t-1)vbFloat(VB.W/2,VB.GY*.34,'매치 포인트!','#c0532f',66,1.5);
    VB.phase='point';VB.timer=1.6;
  }
  
 function vbFinish(w){VB.phase='over';VB.winner=w;}
 function vbStepPlayer(p,dt){
    const human=!(aiLevel&&p.side===1);
    if(!human)vbAi(p,dt);
    const speed=VB_SPEED*(human?1:(p.aiSpeed||1)),dir=(p.right?1:0)-(p.left?1:0);
    p.vx=dir*speed;p.x+=p.vx*dt;
    const net=vbNetX();
    if(p.side===0)p.x=clamp(p.x,VB_PR,net-14-VB_PR*.6);else p.x=clamp(p.x,net+14+VB_PR*.6,VB.W-VB_PR);
    if(p.air){
      p.vy+=VB_PG*dt;p.y+=p.vy*dt;
      if(p.y>=VB.GY-VB_PR){p.y=VB.GY-VB_PR;p.vy=0;p.air=false;p.land=1;}
    }
    p.armed=Math.max(0,p.armed-dt);p.cool=Math.max(0,p.cool-dt);p.land=Math.max(0,p.land-dt*7);
    if(p.moodT>0){p.moodT-=dt;if(p.moodT<=0)p.mood='neutral';}
  }
  function vbHitBall(p){
    const b=VB.ball,st=VB.stage,dx=b.x-p.x,dy=b.y-p.y,d=Math.hypot(dx,dy)||1,min=st.br+VB_PR,net=vbNetX();
    if(p.side===0?b.x>net:b.x<net)return;
    if(d>=min||p.cool>0)return;
    const nx=dx/d,ny=dy/d,f=p.side===0?1:-1;
    b.x=p.x+nx*(min+1);b.y=p.y+ny*(min+1);
    p.cool=.14;VB.touches++;VB.lastTouch=p.side;
    // Long rallies heat up, so a point always ends and a classroom queue keeps moving.
    const heat=1+Math.min(VB.touches*.05,1.1);
    if(p.air&&p.armed>0&&b.y<p.y+20){
      // Smash: aimed for the child. The held direction picks flat, normal or short; no precision needed.
      const fwd=f>0?p.right:p.left,back=f>0?p.left:p.right;
      const vx=fwd?1800:back?760:1380,vy=fwd?240:back?760:560;
      b.vx=f*vx*st.speed*heat;b.vy=vy*st.speed*heat;b.hot=1;p.armed=0;
      const sup=VB.gauge[p.side]>=100;
      if(sup){b.vx*=1.3;b.vy*=1.3;b.hot=2;b.sup=true;VB.gauge[p.side]=0;}else vbCharge(p.side,VB_G_SMASH);
      // A smash from deep in the court would fly straight into the net, so the downward angle is
      // limited to what still clears it. Children get the power without having to judge the arc.
      const dist=Math.abs(vbNetX()-b.x);
      if(dist>st.br*2){
        const t=dist/Math.abs(b.vx),clearY=VB.GY-st.net-st.br-26;
        b.vy=Math.min(b.vy,(clearY-b.y-.5*st.g*t*t)/t);
      }
      if(sup){
        // The world holds for the art, then the ball leaves on the last frame of the cut.
        VB.cut={t:VB_CUT,side:p.side,cues:[.25,.42]};vbCutEl.hidden=false;sxPlay(vbCutEl,p.side,{name:SPECIALS[choices[p.side]].name,tip:''},false);
        vbSetMood(p,'angry',VB_CUT+.7);vbSetMood(VB.players[1-p.side],'sad',VB_CUT+.7);
        sfx('charge',1);sfx('low',.7);
        return;
      }
      VB.freeze=.055;VB.shake=.8;vbSpark(b.x,b.y,20,[SIDE_GLOW[p.side],'#ffe08a','#ffffff'],620);
      vbFloat(b.x,b.y-90,'강타!',SIDE_COLOR[p.side],58,.7);sfx('smash',1.2);vbSetMood(p,'angry',.7);
      return;
    }
    b.sup=false;vbCharge(p.side,VB_G_TOUCH);
    const incoming=Math.hypot(b.vx,b.vy),speed=Math.max(incoming*.62,780);
    // Always helps the ball up and forward, otherwise young players just dribble it into their own net.
    b.vx=(nx*speed+p.vx*.32+f*(300+VB.touches*34))*st.speed*Math.min(heat,1.5);
    b.vy=Math.min(ny*speed,-760)*st.speed*(1-Math.min(VB.touches*.012,.22));
    b.hot=Math.max(0,b.hot-.5);
    vbSpark(b.x,b.y,6,[SIDE_GLOW[p.side],'#ffffff'],240);sfx('hit',.8);
  }
  function vbStepBall(dt){
    const b=VB.ball,st=VB.stage,r=st.br;
    const g=VB.touches===0?st.g*.55:st.g;
    b.vy+=g*dt;b.x+=b.vx*dt;b.y+=b.vy*dt;b.spin+=b.vx*dt*.01;
    b.hot=Math.max(0,b.hot-dt*.9);
    if(b.x<r){b.x=r;b.vx=Math.abs(b.vx)*.92;sfx('rail',.5);}
    if(b.x>VB.W-r){b.x=VB.W-r;b.vx=-Math.abs(b.vx)*.92;sfx('rail',.5);}
    if(b.y<r){b.y=r;b.vy=Math.abs(b.vy)*.7;}
    // Net: a rectangle with a rounded cap, tested as closest point.
    const nw=12,top=VB.GY-st.net,net=vbNetX();
    const qx=clamp(b.x,net-nw,net+nw),qy=clamp(b.y,top,VB.GY),ddx=b.x-qx,ddy=b.y-qy,dist=Math.hypot(ddx,ddy);
    if(dist<r){
      const nx=dist>.01?ddx/dist:(b.x<net?-1:1),ny=dist>.01?ddy/dist:0,vn=b.vx*nx+b.vy*ny;
      b.x=qx+nx*(r+.5);b.y=qy+ny*(r+.5);
      if(vn<0){b.vx-=1.75*vn*nx;b.vy-=1.75*vn*ny;sfx('rail',.8,.8);}
    }
    if(b.y>=VB.GY-r){b.y=VB.GY-r;vbScore(b.x<net?1:0);}
  }
  function vbStep(dt){
    if(VB.phase==='countdown'||VB.phase==='serve'){
      if(VB.phase==='countdown'){const show=Math.ceil(VB.timer/.8);if(show!==VB.cShown&&show>0){VB.cShown=show;sfx('menu',1,1+(3-show)*.16);}}
      VB.timer-=dt;
      VB.players.forEach(p=>vbStepPlayer(p,dt));
      if(VB.timer<=0){roundBegin();VB.phase='play';if(VB.cShown>0){sfx('goal',.7);VB.cShown=0;}}
      return;
    }
    if(VB.phase==='point'){
      VB.players.forEach(p=>vbStepPlayer(p,dt));
      VB.timer-=dt;if(VB.timer<=0)vbServe(1);
      return;
    }
    if(VB.phase==='over'){VB.players.forEach(p=>{if(p.air)vbStepPlayer(p,dt);});return;}
    if(VB.phase!=='play')return;
    if(VB.cut){
      VB.cut.t-=dt;sxCue(vbCutEl,VB.cut.cues,VB_CUT-VB.cut.t);
      if(VB.cut.t<=0){const b=VB.ball,sd=VB.cut.side;VB.cut=null;VB.shake=1.4;vbSpark(b.x,b.y,44,[SIDE_GLOW[sd],'#ffe08a','#ffffff'],900);sfx('smash',1.3);sfx('shot',1.05);}
      return;
    }
    if(VB.freeze>0){VB.freeze-=dt;return;}
    VB.players.forEach(p=>vbStepPlayer(p,dt));
    vbStepBall(dt);
    if(VB.phase!=='play')return;
    VB.players.forEach(vbHitBall);
    const sp=Math.hypot(VB.ball.vx,VB.ball.vy);
    if(VB.ball.sup)vbSpark(VB.ball.x,VB.ball.y,2,['#ffd25a','#ff8a3c','#ffffff'],260);
    if(sp>900){VB.trail.push({x:VB.ball.x,y:VB.ball.y,ttl:.16,hot:VB.ball.hot>.2});if(VB.trail.length>22)VB.trail.shift();}
  }
  
 VB.players=[vbPlayer(0),vbPlayer(1)];vbServe(2.4);VB.phase='countdown';
 return {get finished(){return VB.winner>=0;},input(side,{left=false,right=false,jump=false}){if(![0,1].includes(side))throw Error('side');const p=VB.players[side];p.left=left===true;p.right=right===true;if(jump===true)vbJumpPress(p);},
 step(){vbStep(1/120);},snapshot(){return structuredClone({phase:VB.phase,stage:VB.stage.id,W:VB.W,H:VB.H,GY:VB.GY,players:VB.players,ball:VB.ball,scores:VB.scores,gauge:VB.gauge,cut:VB.cut,timer:VB.timer,freeze:VB.freeze,server:VB.server,winner:VB.winner,touches:VB.touches,events});}};
}

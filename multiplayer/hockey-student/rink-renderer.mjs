// Canonical drawing routines extracted from src/js/hockey.js; presentation only.
export function createRinkRenderer(canvas){
 const ctx=canvas.getContext('2d',{alpha:false}), W=1440,H=760,RM=36,LW=W+RM*2,LH=H+RM*2,R=26,GOAL_HALF=152,TABLET=true,FACE=[0,0],SIDE_COLOR=['#2f9c8c','#e0694f'],SIDE_GLOW=['#7ff0da','#ffb59c'],GAUGE_MAX=100;
 let arenaCache=null,arenaDirty=true,activeStage='basic',gauge=[0,0],stageTime=0,phase='playing',aiLevel=0,serve=null;
 const image=path=>{const i=new Image();i.src=path;return i;};
 const malletSprites=['mallet_hoja','mallet_nahan'].map(n=>image('/art/images/core/art/'+n+'.webp')),puckSprite=image('/art/images/core/art/puck.webp'),faceImages=[new Image(),new Image()];
 let faces='',particles=[],floats=[],fxAt=0;const puckBrightness=()=>1;const itemSprite=image('/art/images/core/art/item_box.webp');
  const STAGE_TINT={basic:['#dff3ea','#fbe6dc'],posts:['#e4f0db','#f8e7d0'],patrol:['#dcecf2','#f3e2ea'],speed:['#d5f1f5','#fde3d3'],items:['#ece6f6','#fbe9c9']};
  function buildArena(){
    const c=arenaCache||document.createElement('canvas');
    c.width=canvas.width;c.height=canvas.height;
    const g=c.getContext('2d');
    g.setTransform(canvas.width/LW,0,0,canvas.height/LH,0,0);
    const tint=STAGE_TINT[activeStage]||STAGE_TINT.basic;
    // Rails
    g.fillStyle='#2f4a48';g.fillRect(0,0,LW,LH);
    const rail=g.createLinearGradient(0,0,0,LH);rail.addColorStop(0,'#6fb3a8');rail.addColorStop(.5,'#4f8f86');rail.addColorStop(1,'#3a716b');
    g.fillStyle=rail;g.beginPath();g.roundRect(2,2,LW-4,LH-4,26);g.fill();
    g.strokeStyle='rgba(255,255,255,.35)';g.lineWidth=3;g.beginPath();g.roundRect(6,6,LW-12,LH-12,22);g.stroke();
    g.translate(RM,RM);
    // Surface, tinted for each side so a child can tell at a glance whose half the puck is in.
    g.save();g.beginPath();g.roundRect(0,0,W,H,14);g.clip();
    const lg=g.createLinearGradient(0,0,W/2,0);lg.addColorStop(0,tint[0]);lg.addColorStop(1,'#f4f7f0');
    g.fillStyle=lg;g.fillRect(0,0,W/2,H);
    const rg=g.createLinearGradient(W/2,0,W,0);rg.addColorStop(0,'#f8f4ec');rg.addColorStop(1,tint[1]);
    g.fillStyle=rg;g.fillRect(W/2,0,W/2,H);
    // Character watermarks
    if(!TABLET)faceImages.forEach((im,i)=>{
      if(!im.complete||!im.naturalWidth)return;
      const s=H*.72,cx=i===0?W*.27:W*.73;
      g.save();g.globalAlpha=.1;g.translate(cx,H/2);if(i===1)g.scale(-1,1);g.drawImage(im,-s/2,-s/2,s,s);g.restore();
    });
    // Air holes
    g.fillStyle='rgba(60,90,84,.11)';
    for(let y=22;y<H;y+=36)for(let x=22+(Math.floor(y/36)%2)*18;x<W;x+=36){g.beginPath();g.arc(x,y,1.9,0,Math.PI*2);g.fill();}
    // Markings
    g.lineWidth=5;g.strokeStyle='rgba(205,83,88,.65)';
    g.beginPath();g.moveTo(W/2,0);g.lineTo(W/2,H);g.stroke();
    g.beginPath();g.arc(W/2,H/2,92,0,Math.PI*2);g.stroke();
    g.fillStyle='rgba(205,83,88,.65)';g.beginPath();g.arc(W/2,H/2,9,0,Math.PI*2);g.fill();
    [0,1].forEach(i=>{
      const gx=i?W:0;
      g.strokeStyle=SIDE_COLOR[i]+'aa';g.fillStyle=SIDE_COLOR[i]+'22';g.lineWidth=5;
      g.beginPath();g.arc(gx,H/2,GOAL_HALF+58,0,Math.PI*2);g.fill();g.stroke();
      g.beginPath();g.moveTo(i?W-310:310,0);g.lineTo(i?W-310:310,H);g.strokeStyle='rgba(70,120,160,.28)';g.lineWidth=4;g.stroke();
    });
    g.restore();
    // Inner shadow from the rail
    g.save();g.beginPath();g.roundRect(0,0,W,H,14);g.lineWidth=6;g.strokeStyle='rgba(20,50,48,.55)';g.stroke();g.restore();
    // Goal mouths cut through the rail and lit with the defending side's colour.
    [0,1].forEach(i=>{
      const x=i?W-5:-RM+1,w=RM+4;
      g.fillStyle='#14211f';g.beginPath();g.roundRect(x,H/2-GOAL_HALF,w,GOAL_HALF*2,5);g.fill();
      g.fillStyle=SIDE_COLOR[i];g.fillRect(i?W-1:-5,H/2-GOAL_HALF,6,GOAL_HALF*2);
      g.fillStyle='#f1cf7c';
      g.beginPath();g.arc(i?W:0,H/2-GOAL_HALF,9,0,Math.PI*2);g.arc(i?W:0,H/2+GOAL_HALF,9,0,Math.PI*2);g.fill();
    });
    arenaCache=c;arenaDirty=false;
  }

  function drawMallet(m,i){
    const r=m.r,full=gauge[i]>=GAUGE_MAX,t=performance.now()/1000;
    ctx.beginPath();ctx.ellipse(m.x+5,m.y+9,r+5,r*.8,0,0,Math.PI*2);ctx.fillStyle='rgba(17,26,25,.28)';ctx.fill();
    if(full){
      const pulse=.5+.5*Math.sin(t*9);
      ctx.save();ctx.globalAlpha=.3+.35*pulse;ctx.fillStyle=SIDE_GLOW[i];
      ctx.beginPath();ctx.arc(m.x,m.y,r+16+pulse*10,0,Math.PI*2);ctx.fill();ctx.restore();
    }
    const spr=malletSprites[i],pad=r*.17;
    if(spr.complete&&spr.naturalWidth)ctx.drawImage(spr,m.x-r-pad,m.y-r-pad,(r+pad)*2,(r+pad)*2);
    else{ctx.beginPath();ctx.arc(m.x,m.y,r,0,Math.PI*2);ctx.fillStyle=SIDE_COLOR[i];ctx.fill();}
    const im=faceImages[i];
    if(im.complete&&im.naturalWidth){
      const fr=r*.5;
      ctx.save();ctx.beginPath();ctx.arc(m.x,m.y-1,fr,0,Math.PI*2);ctx.clip();
      ctx.fillStyle='#fff9ea';ctx.fillRect(m.x-fr,m.y-1-fr,fr*2,fr*2);
      if(TABLET){ctx.translate(m.x,m.y-1);ctx.rotate(FACE[i]);ctx.drawImage(im,-fr*1.25,-fr*1.25,fr*2.5,fr*2.5);}
      else ctx.drawImage(im,m.x-fr*1.25,m.y-1-fr*1.25,fr*2.5,fr*2.5);
      ctx.restore();
    }
    if(m.frozen>0){
      ctx.save();ctx.globalAlpha=.55;ctx.fillStyle='#bfefff';ctx.beginPath();ctx.arc(m.x,m.y,r+10,0,Math.PI*2);ctx.fill();
      ctx.globalAlpha=1;ctx.strokeStyle='#6fd0f0';ctx.lineWidth=5;ctx.stroke();ctx.restore();
    }
    if(m.sticky>0){
      ctx.save();ctx.globalAlpha=.6;ctx.strokeStyle='#8bc34a';ctx.lineWidth=8;ctx.setLineDash([6,10]);
      ctx.beginPath();ctx.arc(m.x,m.y,r+12,stageTime,stageTime+Math.PI*2);ctx.stroke();ctx.restore();
    }
    // Gauge at the child's fingertip, where they are actually looking.
    ctx.save();ctx.lineCap='round';ctx.lineWidth=TABLET?10:6;
    ctx.strokeStyle='rgba(30,40,38,.28)';ctx.beginPath();ctx.arc(m.x,m.y,r+7,0,Math.PI*2);ctx.stroke();
    if(gauge[i]>0){
      ctx.strokeStyle=full?'#ffd25a':SIDE_COLOR[i];
      ctx.beginPath();ctx.arc(m.x,m.y,r+7,-Math.PI/2,-Math.PI/2+Math.PI*2*gauge[i]/GAUGE_MAX);ctx.stroke();
    }
    ctx.restore();
    if(m.id===null&&!(aiLevel&&i===1)&&m.idle>1.6&&(phase==='playing')){
      const a=.5+.5*Math.sin(t*5);
      ctx.save();ctx.globalAlpha=.35+.5*a;ctx.strokeStyle=SIDE_COLOR[i];ctx.lineWidth=4;
      ctx.beginPath();ctx.arc(m.x,m.y,r+18+a*8,0,Math.PI*2);ctx.stroke();ctx.restore();
    }
  }
  function drawPuck(x,y,owner=-1){
    // Keep real and fake puck pixels, owner rings and opacity identical.
    ctx.save();
    if(puckBrightness(x)<1)ctx.filter='brightness(50%)';
    if(owner>=0&&!serve){
      ctx.save();ctx.globalAlpha=.85;ctx.strokeStyle=SIDE_COLOR[owner];ctx.lineWidth=6;
      ctx.beginPath();ctx.arc(x,y,R+7,0,Math.PI*2);ctx.stroke();ctx.restore();
    }
    ctx.save();
    ctx.beginPath();ctx.ellipse(x+5,y+7,R+3,R*.78,0,0,Math.PI*2);ctx.fillStyle='rgba(22,28,24,.3)';ctx.fill();
    if(puckSprite.complete&&puckSprite.naturalWidth)ctx.drawImage(puckSprite,x-R-4,y-R-4,(R+4)*2,(R+4)*2);
    else{ctx.beginPath();ctx.arc(x,y,R,0,Math.PI*2);ctx.fillStyle='#efdaab';ctx.fill();}
    // The sprite is pale on a pale table; a dark edge keeps it readable from the back of the room.
    ctx.strokeStyle='#2b2320';ctx.lineWidth=4.5;ctx.beginPath();ctx.arc(x,y,R,0,Math.PI*2);ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

 return {effect(e){if(!Array.isArray(e))return;if(e[2]==='b'){const [x,y,n,colors,speed,conf]=e.slice(3);for(let i=0;i<Math.min(n,80)&&particles.length<320;i++){const a=Math.random()*Math.PI*2,v=speed*(.25+Math.random()*.75);particles.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,ttl:conf?1:.5,color:colors[i%colors.length],size:conf?8:4});}}else if(e[2]==='t')floats.push({text:e[3],x:e[5],y:e[6],color:e[7],size:e[8],ttl:e[9]});},clear(){particles=[];floats=[];fxAt=0;},draw(state,meta,side){
  const ids=meta.characters.join(':');if(ids!==faces){faces=ids;faceImages.forEach((im,i)=>im.src='/art/images/core/portraits/'+meta.characters[i].toLowerCase()+'_01_neutral.webp');}
  if(arenaDirty||!arenaCache)buildArena();
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);
  if(side===1){ctx.translate(canvas.width,canvas.height);ctx.rotate(Math.PI);}
  ctx.drawImage(arenaCache,0,0);ctx.setTransform((side===1?-1:1)*canvas.width/LW,0,0,(side===1?-1:1)*canvas.height/LH,side===1?canvas.width-RM*canvas.width/LW:RM*canvas.width/LW,side===1?canvas.height-RM*canvas.height/LH:RM*canvas.height/LH);
  gauge=state.ga;stageTime=state.stg/1000;phase=state.ph;serve=state.sv;
  // Server-authored item and timed-effect fields; no hit detection here.
  for(const item of [...state.lu.map(a=>[a[1],a[2],a[3]]),...(state.it?[[state.it[0],state.it[1],-1]]:[])]){const [x,y,owner]=item;if(itemSprite.complete&&itemSprite.naturalWidth)ctx.drawImage(itemSprite,x-34,y-34,68,68);if(owner>=0){ctx.strokeStyle=SIDE_COLOR[owner];ctx.lineWidth=5;ctx.beginPath();ctx.arc(x,y,40,0,Math.PI*2);ctx.stroke();}}
  for(let i=0;i<2;i++)if(state.sh[i]>0){ctx.strokeStyle='#ffd25a';ctx.lineWidth=12;ctx.beginPath();ctx.moveTo(i?W:0,H/2-GOAL_HALF);ctx.lineTo(i?W:0,H/2+GOAL_HALF);ctx.stroke();}
  if(state.sa&&state.sp&&meta.characters[state.sp[0]]!=='HOJA'){const [x,y,vx,vy]=state.sa,end=state.sp[0]===0?W:0;ctx.save();ctx.strokeStyle='#e89c1c';ctx.lineWidth=5;ctx.setLineDash([22,16]);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(end,y+vy*(end-x)/vx);ctx.stroke();ctx.restore();}
  state.m.forEach((m,i)=>drawMallet({x:m[0],y:m[1],r:m[2],frozen:m[3],sticky:m[4],id:'remote',idle:0},i));
  if(!state.phd)drawPuck(state.p[0],state.p[1]);if(state.tw)drawPuck(state.tw[0],state.tw[1]);
  const now=performance.now(),dt=fxAt?Math.min(.05,(now-fxAt)/1000):0;fxAt=now;for(const p of particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.ttl-=dt;ctx.globalAlpha=Math.max(0,Math.min(1,p.ttl*3));ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(p.x,p.y,p.size,0,Math.PI*2);ctx.fill();}particles=particles.filter(p=>p.ttl>0);for(const f of floats){f.ttl-=dt;f.y-=dt*26;ctx.globalAlpha=Math.max(0,Math.min(1,f.ttl*3));ctx.font='bold '+f.size+'px sans-serif';ctx.textAlign='center';ctx.fillStyle=f.color;ctx.fillText(f.text,f.x,f.y);}floats=floats.filter(f=>f.ttl>0);ctx.globalAlpha=1;
  ctx.setTransform(1,0,0,1,0,0);
 }};
}

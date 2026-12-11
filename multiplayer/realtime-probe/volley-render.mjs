import {face,drawPic,preload} from '/art-client.mjs';
const VB_PR=84,SIDE_COLOR=['#2f9c8c','#e0694f'],clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const choices=['HOJA','NAHANSANG'];preload(choices);
const VB_STAGES=[
    {id:'std',name:'기본',desc:'7점 먼저 내면 승리',target:7,br:50,g:1500,speed:1,net:300},
    {id:'big',name:'큰 공',desc:'크고 천천히 떨어지는 공 · 저학년에게 좋아요',target:7,br:68,g:1050,speed:.85,net:280},
    {id:'fast',name:'빠른 공',desc:'공이 빠르게 오가요',target:7,br:46,g:1900,speed:1.2,net:300},
    {id:'net',name:'높은 네트',desc:'네트가 높아 강타가 어려워요',target:7,br:50,g:1500,speed:1,net:400},
    {id:'long',name:'11점 승부',desc:'11점 먼저 내면 승리',target:11,br:50,g:1500,speed:1,net:300},
  ];
  
export function createRenderer(vbCanvas){
 const vbctx=vbCanvas.getContext('2d');let VB={bg:null,bgKey:'',stage:null};let trail=[],lastTick=-1;
 function vbText(g,str,x,y,size,color,stroke){
    g.font=`${size}px "HojaTitle",sans-serif`;g.textAlign='center';g.textBaseline='middle';
    if(stroke){g.lineJoin='round';g.lineWidth=size*.2;g.strokeStyle=stroke;g.strokeText(str,x,y);}
    g.fillStyle=color;g.fillText(str,x,y);
  }
  function vbBuildBg(){
    const c=VB.bg||document.createElement('canvas'),k=vbCanvas.width/VB.W;
    c.width=vbCanvas.width;c.height=vbCanvas.height;
    const g=c.getContext('2d');g.setTransform(k,0,0,k,0,0);
    const {W,H,GY}=VB,st=VB.stage;
    const sky=g.createLinearGradient(0,0,0,GY);sky.addColorStop(0,'#8fd3ee');sky.addColorStop(1,'#e8f6ee');g.fillStyle=sky;g.fillRect(0,0,W,GY);
    g.fillStyle='rgba(255,255,255,.75)';
    for(const [x,y,s] of [[260,110,1],[760,70,.8],[1300,130,1.1],[1700,70,.8]]){g.beginPath();g.ellipse(x,y,110*s,34*s,0,0,Math.PI*2);g.ellipse(x+60*s,y-20*s,70*s,30*s,0,0,Math.PI*2);g.fill();}
    const sand=g.createLinearGradient(0,GY,0,H);sand.addColorStop(0,'#f1d79a');sand.addColorStop(1,'#d9b56b');g.fillStyle=sand;g.fillRect(0,GY,W,H-GY);
    g.fillStyle='rgba(47,156,140,.16)';g.fillRect(0,GY,W/2,16);g.fillStyle='rgba(224,105,79,.16)';g.fillRect(W/2,GY,W/2,16);
    g.strokeStyle='#fff';g.lineWidth=6;g.beginPath();g.moveTo(0,GY+2);g.lineTo(W,GY+2);g.stroke();
    // Net
    const top=GY-st.net,net=W/2;
    g.fillStyle='#fff';g.fillRect(net-12,top-10,24,18);
    g.strokeStyle='rgba(60,60,60,.55)';g.lineWidth=2;
    for(let y=top+10;y<GY;y+=26){g.beginPath();g.moveTo(net-10,y);g.lineTo(net+10,y);g.stroke();}
    for(let x=-10;x<=10;x+=10){g.beginPath();g.moveTo(net+x,top);g.lineTo(net+x,GY);g.stroke();}
    g.fillStyle='#7a5f33';g.fillRect(net-5,top-14,10,st.net+14);
    g.globalAlpha=.3;g.fillStyle='rgba(230,240,240,1)';g.fillRect(net-12,top,24,st.net);g.globalAlpha=1;
    // Control deck
    const wood=g.createLinearGradient(0,GY+16,0,H);wood.addColorStop(0,'#9c6b3f');wood.addColorStop(1,'#6e4726');g.fillStyle=wood;g.fillRect(0,GY+16,W,H-GY-16);
    VB.bg=c;VB.bgKey=vbCanvas.width+st.id;
  }
  
 function vbPredict(side){
    // Fast-forwards the ball (walls included, net ignored) to find where it comes down.
    const b=VB.ball,st=VB.stage,r=st.br;let x=b.x,y=b.y,vx=b.vx,vy=b.vy;
    for(let i=0;i<220;i++){
      const dt=1/60;vy+=st.g*dt;x+=vx*dt;y+=vy*dt;
      if(x<r){x=2*r-x;vx=-vx;}
      if(x>VB.W-r){x=2*(VB.W-r)-x;vx=-vx;}
      if(y>=VB.GY-VB_PR*1.5)return x;
    }
    return x;
  }
  
 return function render(s,side,tick,now,dt){
 const stage=VB_STAGES.find(x=>x.id===s.stage);if(!stage)return;const old=VB;VB={...s,stage,bg:old.bg,bgKey:old.bgKey};
 const g=vbctx,{W,H,GY}=VB,k=Math.min(vbCanvas.width/W,vbCanvas.height/H),w=vbCanvas.width,h=vbCanvas.height;
 // Original background renderer draws to an independent correctly proportioned canvas.
 const bw=Math.max(1,Math.round(W*k)),bh=Math.max(1,Math.round(H*k)),bgKey=bw+'x'+bh+stage.id;
 if(!VB.bg||VB.bgKey!==bgKey){const c=document.createElement('canvas');c.width=bw;c.height=bh;const bg=c.getContext('2d');bg.scale(bw/W,bh/H);
 const sky=bg.createLinearGradient(0,0,0,GY);sky.addColorStop(0,'#8fd3ee');sky.addColorStop(1,'#e8f6ee');bg.fillStyle=sky;bg.fillRect(0,0,W,GY);bg.fillStyle='rgba(255,255,255,.75)';for(const [x,y,z] of [[260,110,1],[760,70,.8],[1300,130,1.1],[1700,70,.8]]){bg.beginPath();bg.ellipse(x,y,110*z,34*z,0,0,Math.PI*2);bg.ellipse(x+60*z,y-20*z,70*z,30*z,0,0,Math.PI*2);bg.fill();}
 const sand=bg.createLinearGradient(0,GY,0,H);sand.addColorStop(0,'#f1d79a');sand.addColorStop(1,'#d9b56b');bg.fillStyle=sand;bg.fillRect(0,GY,W,H-GY);bg.fillStyle='#fff';bg.fillRect(W/2-12,GY-stage.net-10,24,18);bg.strokeStyle='rgba(60,60,60,.55)';bg.lineWidth=2;for(let y=GY-stage.net+10;y<GY;y+=26){bg.beginPath();bg.moveTo(W/2-10,y);bg.lineTo(W/2+10,y);bg.stroke();}bg.fillStyle='#7a5f33';bg.fillRect(W/2-5,GY-stage.net-14,10,stage.net+14);VB.bg=c;VB.bgKey=bgKey;}
 g.setTransform(1,0,0,1,0,0);g.fillStyle='#608b99';g.fillRect(0,0,w,h);g.translate((w-W*k)/2,(h-H*k)/2);g.scale(k,k);g.drawImage(VB.bg,0,0,W,H);
 g.fillStyle='rgba(255,250,235,.9)';g.beginPath();g.roundRect(W/2-180,10,360,104,18);g.fill();g.lineWidth=4;g.strokeStyle='#3b3229';g.stroke();vbText(g,String(s.scores[0]),W/2-92,64,84,SIDE_COLOR[0]);vbText(g,':',W/2,60,60,'#8a7a5a');vbText(g,String(s.scores[1]),W/2+92,64,84,SIDE_COLOR[1]);
 for(const i of [0,1]){const gx=i?W/2+200:W/2-500,fw=294*s.gauge[i]/100;vbText(g,(i===side?'나 · ':'')+(i?'나한상':'호자'),gx+150,50,40,SIDE_COLOR[i],'#fff');g.fillStyle='#504033';g.fillRect(gx,88,300,26);g.fillStyle=s.gauge[i]>=100?'#ffb02e':SIDE_COLOR[i];g.fillRect(i?gx+3:gx+297-fw,91,fw,20);}
 for(const p of s.players){const sq=p.land*.16,size=VB_PR*2.5,pw=size*(1+sq),ph=size*(1-sq),shadow=clamp(1-(GY-VB_PR-p.y)/500,.35,1);g.fillStyle='rgba(40,30,15,'+(.32*shadow)+')';g.beginPath();g.ellipse(p.x,GY+6,VB_PR*shadow,18*shadow,0,0,Math.PI*2);g.fill();if(p.armed>0){g.strokeStyle='#ffd25a';g.lineWidth=8;g.beginPath();g.arc(p.x,p.y,VB_PR+16,0,Math.PI*2);g.stroke();}g.save();g.translate(p.x,p.y+VB_PR*.05+(size-ph)/2);if(p.side===1)g.scale(-1,1);if(!drawPic(g,face(choices[p.side],p.mood),-pw/2,-ph/2,pw,ph)){g.fillStyle=SIDE_COLOR[p.side];g.beginPath();g.arc(0,0,VB_PR,0,Math.PI*2);g.fill();}g.restore();}
 const b=s.ball,r=stage.br;if(tick!==lastTick){lastTick=tick;if(Math.hypot(b.vx,b.vy)>900)trail.push({x:b.x,y:b.y,hot:b.hot>.2,ttl:.16});}trail=trail.filter(t=>(t.ttl-=dt)>0).slice(-22);for(const t of trail){g.globalAlpha=t.ttl/.16*.45;g.fillStyle=t.hot?'#ff8a3c':'#fff6c8';g.beginPath();g.arc(t.x,t.y,r*(.5+t.ttl*2),0,Math.PI*2);g.fill();}g.globalAlpha=1;
 if(['play','serve','countdown'].includes(s.phase)){g.fillStyle='rgba(192,57,43,.38)';g.beginPath();g.ellipse(vbPredict(0),GY+6,r*.85,13,0,0,Math.PI*2);g.fill();}
 g.save();g.translate(b.x,b.y);g.rotate(b.spin);g.beginPath();g.arc(0,0,r,0,Math.PI*2);g.fillStyle=b.hot>.2?'#ffcf7a':'#fff8e4';g.fill();g.lineWidth=5;g.strokeStyle='#4b3e35';g.stroke();g.lineWidth=4;g.strokeStyle='#d9573f';g.beginPath();g.arc(-r*.4,-r*.2,r*.9,-.6,.9);g.stroke();g.strokeStyle='#3f8ee0';g.beginPath();g.arc(r*.5,r*.25,r*.85,2.4,3.9);g.stroke();g.restore();
 if(s.cut){g.fillStyle='rgba(40,20,12,.54)';g.fillRect(0,0,W,GY);const i=s.cut.side;drawPic(g,face(choices[i],'angry'),W/2-190,GY/2-240,380,380);vbText(g,'필살기!',W/2,GY*.75,110,'#ffe17b','#794520');}
 if(s.phase==='countdown')vbText(g,String(Math.max(1,Math.ceil(s.timer/.8))),W/2,GY*.5,200,'#c0532f','#fff');
 };
}

// Original Puzzle Bubble VFX primitives reused from src/js/bubble.js.
// Only trusted settle geometry determines the pop/fall/skill targets.
import {B_W,B_FH,B_R,B_TINT,B_SKILLS} from '../../src/shared/bubble-rules.mjs';
  function bVfxHeart(g,x,y,r){
    g.beginPath();g.moveTo(x,y+r*.8);g.bezierCurveTo(x-r*1.5,y-r*.2,x-r*.7,y-r*1.2,x,y-r*.35);g.bezierCurveTo(x+r*.7,y-r*1.2,x+r*1.5,y-r*.2,x,y+r*.8);g.closePath();g.fill();
  }
  function bVfxRing(g,x,y,r,color,width,alpha){
    g.globalAlpha=Math.max(0,alpha);g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.arc(x,y,Math.max(1,r),0,Math.PI*2);g.stroke();
  }
  function bVfxBurst(g,e,p,reduce){
    const x=e.x,y=e.y,fade=1-p,exp=1-Math.pow(1-p,3);
    // Local flash: never blanket either playfield.
    const flash=Math.max(0,1-p*5);
    if(flash){g.globalAlpha=flash*.65;g.fillStyle='#fff5d4';g.beginPath();g.arc(x,y,28+82*exp,0,Math.PI*2);g.fill();}
    bVfxRing(g,x,y,28+140*exp,'#ff9e38',18*fade+2,fade*.95);
    bVfxRing(g,x,y,12+105*exp,'#fff3c4',9*fade+2,fade*.95);
    bVfxRing(g,x,y,20+138*exp,'#ff6c85',3,fade*.7);
    for(const [a,b] of e.points)bVfxRing(g,a,b,18+35*exp,'#ffc37e',4,fade*.65);
    if(reduce)return;
    for(let i=0;i<32;i++){
      const a=i*2.399963,d=(45+(i%5)*19)*exp+18,px=x+Math.cos(a)*d,py=y+Math.sin(a)*d;
      g.globalAlpha=fade*.95;g.fillStyle=['#fff1b3','#ffb45b','#ff6585','#ffe1dd'][i%4];
      if(i%5===0)bVfxHeart(g,px,py,11+5*fade);
      else{g.strokeStyle=g.fillStyle;g.lineWidth=3+i%3;g.beginPath();g.moveTo(px,py);g.lineTo(px-Math.cos(a)*26*fade,py-Math.sin(a)*26*fade);g.stroke();}
    }
  }
  function bVfxBolt(g,a,b,p,reduce){
    const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1;
    g.beginPath();g.moveTo(...a);
    for(let n=1;n<5;n++){const t=n/5,off=reduce?0:((n%2?1:-1)*(11+7*Math.sin(p*19+n)));g.lineTo(a[0]+dx*t-dy/len*off,a[1]+dy*t+dx/len*off);}
    g.lineTo(...b);g.strokeStyle='#2465db';g.lineWidth=23;g.stroke();g.strokeStyle='#55dfff';g.lineWidth=13;g.stroke();g.strokeStyle='#f4fdff';g.lineWidth=5;g.stroke();
  }
  function bVfxEffect(g,f,reduce){
    const e=f.skill?.fx;if(!e)return;const p=Math.max(0,Math.min(1,1-e.ttl/(e.duration||.7))),fade=1-p;
    g.save();g.lineCap='round';g.lineJoin='round';
    if(e.kind==='cannon')bVfxBurst(g,e,p,reduce);
    else if(e.kind==='lightning'){
      for(let i=0;i<(e.edges||[]).length;i++){const q=p-i*.055;if(q<0)continue;g.globalAlpha=Math.max(0,1-q)*.95;bVfxBolt(g,...e.edges[i],q,reduce);}
      for(let i=0;i<e.points.length;i++){
        const q=p-i*.055;if(q<0)continue;const [x,y]=e.points[i],a=Math.max(0,1-q);
        bVfxRing(g,x,y,22+38*q,'#c9f5ff',7,a);
        if(!reduce){
          for(let j=0;j<5;j++){
            const ang=j*Math.PI*2/5+i*.91+q*.4,d=14+44*q,ex=x+Math.cos(ang)*d,ey=y+Math.sin(ang)*d;
            g.globalAlpha=a*.88;g.strokeStyle=j%2?'#a4f7ff':'#fff';g.lineWidth=3.5;
            g.beginPath();g.moveTo(x+Math.cos(ang)*12,y+Math.sin(ang)*12);g.lineTo(ex-Math.sin(ang)*8,ey+Math.cos(ang)*8);g.lineTo(ex+Math.cos(ang)*14,ey+Math.sin(ang)*14);g.stroke();
          }
        }
      }
    }else if(e.kind==='match'){
      bVfxRing(g,e.x,e.y,20+115*p,'#b5ffe3',10,fade*.9);bVfxRing(g,e.x,e.y,12+78*p,'#fff6af',5,fade*.8);
      for(const c of e.changed||[]){const [x,y]=c.xy;g.globalAlpha=fade*.8;g.strokeStyle=B_TINT[c.to-1];g.lineWidth=7;g.beginPath();g.arc(x,y,34+6*p,p*5,p*5+Math.PI*1.7);g.stroke();bVfxRing(g,x,y,45+16*p,'#f7ffca',3,fade);}
      for(const pt of e.points)bVfxRing(g,...pt,24+32*p,'#91e9ba',5,fade*.8);
    }else if(e.kind==='shield'){
      g.globalAlpha=fade*.85;g.fillStyle='#ffe7a0';g.fillRect(0,0,B_W,12+30*fade);
      bVfxRing(g,e.x,e.y,25+110*p,'#fff0b4',10,fade);bVfxRing(g,e.x,e.y,22+75*p,'#ffc45e',5,fade);
      if(!reduce)for(let i=0;i<8;i++){const a=i*Math.PI/4;g.fillStyle='#ffe4a0';g.fillRect(e.x+Math.cos(a)*90*p-3,e.y+Math.sin(a)*90*p-3,6,6);}
    }else if(e.kind==='conquer'){
      bVfxRing(g,e.x,e.y,22+120*p,'#ff7847',12,fade);bVfxRing(g,e.x,e.y,18+75*p,'#fff0ae',5,fade);
      if(!reduce){g.globalAlpha=fade;g.fillStyle='#ffba65';for(let i=0;i<10;i++){const a=i*2.399963;g.fillRect(e.x+Math.cos(a)*100*p-3,e.y+Math.sin(a)*100*p-3,6,6);}}
    }g.restore();
  }
  function bVfxSustain(g,f,now){
    const k=f.skill;if(k.left<=0)return;
    const color=B_SKILLS[f.character].color;g.save();
    if(k.kind==='shield'){
      g.strokeStyle='#ffdb78';g.lineWidth=8;g.strokeRect(5,5,B_W-10,B_FH-10);
      g.strokeStyle='#fff2bd';g.lineWidth=2;g.strokeRect(14,14,B_W-28,B_FH-28);
    }else if(k.kind==='time'){
      g.fillStyle='rgba(112,221,249,.48)';g.fillRect(0,0,B_W,20);
      g.strokeStyle='#e0fcff';g.lineWidth=6;g.beginPath();g.moveTo(0,16);g.lineTo(B_W,16);g.stroke();
      g.globalAlpha=.75;for(let i=0;i<8;i++){const x=(i+.5)*B_W/8;g.beginPath();g.moveTo(x,2);g.lineTo(x,28);g.moveTo(x-10,15);g.lineTo(x+10,15);g.stroke();}
    }else if(k.kind==='conquer'){
      g.strokeStyle=color;g.lineWidth=8;g.strokeRect(5,5,B_W-10,B_FH-10);
      g.strokeStyle='#ffd17c';g.lineWidth=3;g.strokeRect(13,13,B_W-26,B_FH-26);
    }g.restore();
  }
  function bSkillMark(g,f,x,y,reducedMotion=false){
    const sp=B_SKILLS[f.character];g.save();
    if(f.skill.kind==='cannon'){g.fillStyle='#ff688c';g.beginPath();g.arc(x,y,B_R*.68,0,Math.PI*2);g.fill();g.fillStyle='#fff0d4';bVfxHeart(g,x,y,22);}
    if(f.shot?.skill&&!reducedMotion){const n=Math.hypot(f.shot.vx,f.shot.vy)||1;for(let i=1;i<=5;i++){g.globalAlpha=.35*(1-i/6);g.fillStyle=sp.color;g.beginPath();g.arc(x-f.shot.vx/n*i*14,y-f.shot.vy/n*i*14,Math.max(4,24-i*4),0,Math.PI*2);g.fill();}g.globalAlpha=1;}
    g.strokeStyle=sp.color;g.lineWidth=8;g.beginPath();g.arc(x,y,B_R+5,0,Math.PI*2);g.stroke();
    g.fillStyle='#fff';g.font='bold 36px HojaTitle,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(f.skill.kind==='cannon'?'♥':f.skill.kind==='lightning'?'ϟ':'✦',x,y);g.restore();
  }

export function makeBubbleEffects({reduced=()=>false,sound=()=>{},skillSound=()=>{}}={}){
 let pops=[],falls=[],effects=[],messages=[],cut=null,last=0;
 const capped=(a,n)=>a.length>n?a.slice(-n):a;
 const msg=(text,x,y,now,duration=1000,size=44)=>messages.push({text,x,y,now,duration,size});
 function clear(){pops=[];falls=[];effects=[];messages=[];cut=null;}
 function baseline(seq=0){clear();last=seq;}
 function consume(events,field,now){
  for(const e of events){if(!Number.isSafeInteger(e.seq)||e.seq<=last)continue;last=e.seq;
   if(e.type==='support-reset'||e.type==='support-start'){clear();continue;}
   if(e.type==='fire'){sound('soft',.65,1.18);if(e.skill)skillSound(e.skill,'launch');}
   if(e.type==='swap'){sound('tap',.55,1.15);if(field.skill.kind==='pocket')skillSound('pocket','hit');}
   if(e.type==='skill'){skillSound(e.kind,'ready');cut={kind:e.kind,now};}
   if(e.type==='shield'){skillSound('shield','hit');effects.push({kind:'shield',x:B_W/2,y:48,points:[],now,duration:650});}
   if(e.type==='land'||e.type==='ceiling')sound('wood',.55,.9);
   if(e.type!=='settle')continue;
   sound('tap',.55,1);
   const v=e.visual;if(!v||!Array.isArray(v.impact))continue;const [x,y]=v.impact;
   for(const [i,p] of (v.pops??[]).entries())pops.push({...p,now:now+i*35});
   for(const [i,p] of (v.falls??[]).entries())falls.push({...p,now,vx:Math.sin(i*2.399963)*80,vy:-90-(i%5)*24});
   if(e.removed){sound('glass',.65,1.05);if(e.combo>=2)msg(e.combo>=5?'SUPER COMBO!':e.combo+' COMBO!',B_W/2,Math.max(70,y-65),now,1200,48);}
   if(e.skill){skillSound(e.skill,'hit');effects.push({kind:e.skill,x,y,points:(v.pops??[]).map(p=>p.xy),changed:v.changed??[],edges:v.edges??[],now,duration:e.skill==='cannon'?800:e.skill==='lightning'?780:680});}
   else if(e.v===8){sound('boom',.8,1);effects.push({kind:'cannon',x,y,points:(v.pops??[]).map(p=>p.xy),now,duration:650});}
   if(e.conquer){skillSound('conquer','hit');effects.push({kind:'conquer',x,y,points:[],now,duration:650});}
   if(e.clear){sound('goal',1,1);msg('올 클리어! +300점',B_W/2,B_FH*.4,now,1500,60);}
   else if(e.dropped>=2)msg(e.dropped+'개 떨어짐!',x,y-50,now);
  }
  pops=capped(pops,128);falls=capped(falls,128);effects=capped(effects,8);messages=capped(messages,8);
 }
 function draw(g,field,sprites,now){
  const reduce=reduced();g.save();
  pops=pops.filter(p=>now-p.now<220);for(const p of pops){const t=Math.max(0,(now-p.now)/220);sprites.draw(g,p.v,...p.xy,1+(reduce?0:.5*t),1-t);bVfxRing(g,...p.xy,B_R*(1+(reduce?0:1.3*t)),B_TINT[p.v-1]??'#ffd25a',7*(1-t)+1,1-t);g.globalAlpha=1;}
  falls=falls.filter(p=>now-p.now<1300);for(const p of falls){const t=Math.max(0,(now-p.now)/1000),x=p.xy[0]+(reduce?0:p.vx*t),y=p.xy[1]+(reduce?0:p.vy*t+950*t*t);if(y<B_FH+B_R)sprites.draw(g,p.v,x,y,1,reduce?Math.max(0,1-t):1);}
  bVfxSustain(g,field,now);
  effects=effects.filter(e=>now-e.now<e.duration);for(const e of effects)bVfxEffect(g,{skill:{fx:{...e,ttl:(e.duration-(now-e.now))/1000,duration:e.duration/1000}}},reduce);
  messages=messages.filter(m=>now-m.now<m.duration);for(const m of messages){const t=Math.max(0,(now-m.now)/m.duration);g.globalAlpha=Math.min(1,(1-t)*3);g.font='bold '+m.size+'px HojaTitle,sans-serif';g.textAlign='center';g.textBaseline='middle';g.lineWidth=5;g.strokeStyle='#493321';const x=Math.max(160,Math.min(B_W-160,m.x)),y=Math.max(60,m.y-(reduce?0:40*t));g.strokeText(m.text,x,y,B_W-30);g.fillStyle='#fff1bb';g.fillText(m.text,x,y,B_W-30);}
  g.restore();
 }
 return {consume,baseline,clear,draw,mark(g,f,x,y){bSkillMark(g,f,x,y,reduced());},get cut(){return cut;},get last(){return last;}};
}

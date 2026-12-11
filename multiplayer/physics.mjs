// Multiplayer-only fixed logical viewport, derived from makeFlap in party/page2.js.
export const W=960,H=540,HZ=60,STEP=1/HZ;
export function rng(seed){let x=seed>>>0;return()=>{x=(x+0x6D2B79F5)>>>0;let t=Math.imul(x^(x>>>15),1|x);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};}
export function world(seed){return {tick:0,y:.5,vy:0,pipes:[],next:66,score:0,dead:false,scroll:0,random:rng(seed)};}
export function step(w,flap=false){
 if(w.dead)return;
 if(flap)w.vy=-.72;
 w.tick++;const elapsed=w.tick/HZ,speed=.42+Math.min(.25,elapsed*.004),gap=Math.max(.25,.34-elapsed*.0012),hx=W*.24,size=Math.min(H*.13,W*.14);
 w.vy+=1.9*STEP;w.y+=w.vy*STEP;w.scroll+=speed*H*STEP;
 if(w.tick>=w.next){w.next+=93;w.pipes.push({x:1.1,gapY:.22+w.random()*.56,gap,done:false});}
 for(const p of w.pipes){
  p.x-=speed*STEP*H/W;
  const pw=W*.16,cx=p.x*W+pw/2,rad=size*.3,topY=(p.gapY-p.gap/2)*H,botY=(p.gapY+p.gap/2)*H,hy=w.y*H;
  const into=hy-rad<topY?(topY-hy+rad)/Math.max(1,topY):hy+rad>botY?(hy+rad-botY)/Math.max(1,H-botY):-1;
  if(!p.done&&p.x*W<hx){p.done=true;w.score++;}
  if(into>=0&&Math.abs(hx-cx)<rad*.6+pw/2*Math.min(1,into))w.dead=true;
 }
 if(w.y<0||w.y>1)w.dead=true;
 w.pipes=w.pipes.filter(p=>p.x>-.2);
}
export function inputKey(e){return !e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&['Space','KeyW','ArrowUp'].includes(e.code);}
export function snapshot(w){return {tick:w.tick,y:Math.max(0,Math.min(1,w.y)),vy:w.vy,score:w.score,dead:w.dead};}
export function ghosts(rows,self,limit=15){return rows.filter(p=>p.id!==self.id&&!p.dead&&Math.abs(p.tick-self.tick)<=120).sort((a,b)=>Math.abs(a.y-self.y)-Math.abs(b.y-self.y)||a.id.localeCompare(b.id)).slice(0,limit);}

// Render-only camera. Preserve the full gameplay height and a minimum 4:3 view.
// Narrow portrait screens use extra vertical space outside the lethal world.
export function camera(width,height){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw Error('invalid viewport');
 const scale=Math.min(height/H,width/(H*4/3));
 const visibleW=width/scale,visibleH=height/scale;
 return {scale,left:W*.24-visibleW/2,top:H/2-visibleH/2,width:visibleW,height:visibleH};
}

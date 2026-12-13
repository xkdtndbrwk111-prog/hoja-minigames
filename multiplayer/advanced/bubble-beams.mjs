// Presentation only. One bounded overlay for real server events; no simulation changes.
import {plan} from '../platform/render-surface.mjs';
import {B_W,B_FH} from '../../src/shared/bubble-rules.mjs';
export const BEAM_CHARGE=160,BEAM_FLIGHT=420,BEAM_IMPACT=190,BEAM_ARRIVAL=BEAM_CHARGE+BEAM_FLIGHT;
export function beamProgress(u){u=Math.max(0,Math.min(1,u));return .10*u+.90*u*u*u;}
// Slot IDs come from the real pending rows; a full rail uses its end as fallback.
export function attackSlot(event,items){const ids=new Set((event.attackIds??[]).map(String));return items.find(e=>ids.has(e.dataset.attackId))??null;}
export function beamPoint(start,dest,u){const [x,y]=start,[X,Y]=dest,dx=X-x,dy=Y-y,L=Math.hypot(dx,dy)||1,lift=Math.min(72,L*.15);return [x+dx*u,y+dy*u-lift*Math.sin(Math.PI*u)];}
export function canvasPoint(rect,xy,rotated=false){const u=xy[0]/B_W,v=xy[1]/B_FH;return rotated?[rect.right-v*rect.width,rect.top+u*rect.height]:[rect.left+u*rect.width,rect.top+v*rect.height];}
export function makeAttackBeams({shell,canvas,incoming,sound,reduced}){
 const layer=document.createElement('canvas');layer.className='bubble-beam-layer';layer.setAttribute('aria-hidden','true');Object.assign(layer.style,{position:'absolute',inset:'0',width:'100%',height:'100%',pointerEvents:'none',zIndex:'10'});shell.root.append(layer);
 const g=layer.getContext('2d');let active=[],w=0,h=0,painted=false;
 const center=e=>{const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];};
 const marker=id=>[...shell.root.querySelectorAll('.survival-marker[data-player-id]')].find(e=>e.dataset.playerId===id&&!e.classList.contains('survival-fall'));
 function add(event,self,color,now){
  const support=event.type==='support-pulse',source=event.source??event.helper,target=event.target;if(source!==self&&target!==self)return false;
  const a=source===self?canvas:marker(source),b=target===self?incoming:marker(target);if(!a||!b)return false;
  if(source===self&&!event.origin?.xy)return false;
  const R=shell.root.getBoundingClientRect(),local=p=>[p[0]-R.left,p[1]-R.top],rotated=shell.geometry?.rotated===true;
  const start=local(source===self?canvasPoint(a.getBoundingClientRect(),event.origin.xy,rotated):center(a)),points=source===self?(event.origin.points??[]).map(p=>local(canvasPoint(a.getBoundingClientRect(),p,rotated))):[];
  let endpoint=center(b);if(target===self){const R=incoming.getBoundingClientRect(),items=[...incoming.querySelectorAll('.bubble-incoming-row:not(.bubble-row-cancel)')];const slot=attackSlot(event,items);if(slot)endpoint=center(slot.querySelector('canvas')??slot);else if(support&&items.length)endpoint=center(items.find(x=>x.dataset.inflight!=='true')??items[0]);else if(items.length){const last=items.at(-1).getBoundingClientRect();endpoint=rotated?[R.left+R.width/2,Math.min(R.bottom-4,last.bottom+8)]:[Math.min(R.right-4,last.right+8),R.top+R.height/2];}else endpoint=rotated?[R.left+R.width/2,R.top+Math.min(18,R.height/2)]:[R.left+Math.min(18,R.width/2),R.top+R.height/2];}const dest=local(endpoint);
  if(reduced()){sound(support?'shield':'shot',.65,.82);return false;}
  if(active.length>=8)active.shift();active.push({start,dest,points,color:support?'#9dffce':color||'#ffdc88',support,own:source===self,at:now,cue:-1});return true;
 }
 function clear(){active=[];if(g){g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,layer.width,layer.height);}painted=false;}
 function draw(now){if(!g)return;if(!active.length){if(painted)clear();return;}const width=shell.root.clientWidth,height=shell.root.clientHeight,p=plan(width,height,globalThis.devicePixelRatio,{maxDpr:2,maxPixels:2000000,maxDimension:2560});if(!p)return;if(w!==width||h!==height){if(w&&h)active=[];w=width;h=height;}if(layer.width!==p.width||layer.height!==p.height){layer.width=p.width;layer.height=p.height;}
  g.setTransform(layer.width/w,0,0,layer.height/h,0,0);g.clearRect(0,0,w,h);active=active.filter(e=>now-e.at<BEAM_ARRIVAL+BEAM_IMPACT);painted=true;
  for(const e of active){const t=Math.max(0,now-e.at),[x,y]=e.start,[X,Y]=e.dest,dx=X-x,dy=Y-y,L=Math.hypot(dx,dy)||1;const point=u=>beamPoint(e.start,e.dest,u);const volume=e.own?1:.65;
   const cue=t<BEAM_CHARGE?0:t<BEAM_ARRIVAL?1:2;if(cue!==e.cue){e.cue=cue;if(cue===0&&(e.own||e.support))sound('charge',.24*volume,1.4);if(cue===1)sound(e.support?'shield':'shot',.88*volume,e.support?1.28:.82);if(cue===2)sound(e.support?'soft':'hit',.44*volume,.82);}
   function glow(px,py,r,a){g.globalAlpha=a;g.fillStyle=e.color;g.shadowColor=e.color;g.shadowBlur=10;g.beginPath();g.arc(px,py,r,0,Math.PI*2);g.fill();g.shadowBlur=0;g.fillStyle='#fff';g.beginPath();g.arc(px,py,r*.36,0,Math.PI*2);g.fill();g.globalAlpha=1;}
   if(t<BEAM_CHARGE){const u=t/BEAM_CHARGE;for(const P of e.points)glow(P[0]+(x-P[0])*u*u,P[1]+(y-P[1])*u*u,2+u*2,.85);for(let i=0;i<12;i++){const a=i*Math.PI/6+u*1.8,r=(1-u)*(20+8*(i%3))+3;glow(x+Math.cos(a)*r,y+Math.sin(a)*r,1.5+u,Math.min(1,u+.25));}glow(x,y,3+u*6,.9);}
   else if(t<BEAM_ARRIVAL){const u=(t-BEAM_CHARGE)/BEAM_FLIGHT,p=beamProgress(u),P=point(p);for(let i=12;i>=1;i--){const Q=point(Math.max(0,p-i*(.007+.025*u*u)));glow(Q[0],Q[1],Math.max(1,7-i*.43),.75*(1-i/14));}const tail=Math.max(0,p-(.035+.23*u*u));g.lineCap='round';for(const [width,alpha,color] of [[13,.14,e.color],[7,.72,e.color],[2.5,.98,'#fff8dc']]){g.globalAlpha=alpha;g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.moveTo(...point(tail));for(let i=1;i<=8;i++)g.lineTo(...point(tail+(p-tail)*i/8));g.stroke();}g.globalAlpha=1;glow(P[0],P[1],7,1);}
   else{const u=(t-BEAM_ARRIVAL)/BEAM_IMPACT;g.globalAlpha=1-u;g.strokeStyle=e.color;g.lineWidth=3*(1-u)+.5;g.beginPath();g.arc(X,Y,5+u*24,0,Math.PI*2);g.stroke();g.globalAlpha=1;for(let i=0;i<8;i++){const angle=i*Math.PI/4,dist=6+u*24;glow(X+Math.cos(angle)*dist,Y+Math.sin(angle)*dist,2*(1-u)+.5,(1-u)*.8);}glow(X,Y,10*(1-u)+1,1-u);}
  }
 }
 return {add,draw,clear,destroy(){clear();layer.remove();}};
}

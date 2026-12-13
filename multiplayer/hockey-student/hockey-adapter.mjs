import {mountHud} from '../platform/hud-renderer.mjs';
import {hockeyCue} from './canonical-audio.mjs';
import {specialCutIn} from './special-cut.mjs';
import {createRinkRenderer} from './rink-renderer.mjs';
import {createMotionBuffer,createEventCursor,seatPoint} from './presentation.mjs';
import {createInputBatcher} from './input.mjs';
import {unlock,sound,playMood,stopMusic} from '../advanced/art-client.mjs';
const names={HOJA:['호자','사랑의 캐논'],NAHANSANG:['나한상','급식 세 판'],SUMAKSAE:['수막새','기와 커브'],CHILJIDO_ELDER:['칠지도 장로','일곱 갈래 번개'],MURYEONG_KING:['무령왕','왕관 방패'],BANGASAYUSANG:['반가사유상','사유의 시간'],GWANGGAETO_KING:['광개토대왕','만주 상륙 작전']};
const cards=Object.entries(names).map(([id,[name,skill]])=>({id,name,skill,description:skill,color:'#2f9c8c',portrait:'/art/images/core/portraits/'+id.toLowerCase()+'_01_neutral.webp'}));
export const hockeyAdapter={cards,layout:{axis:'horizontal',gameWidth:1512,gameHeight:832,reserveBottom:true,slots:{bottom:{min:36,ideal:60,required:true}} },mount({shell,command,identity=()=>null}){
 const cv=document.createElement('canvas');cv.width=1512;cv.height=832;cv.style.cssText='width:100%;height:100%;touch-action:none;display:block';cv.setAttribute('aria-label','에어하키 경기장');shell.game.append(cv);
 const hud=document.createElement('div');hud.className='hockey-hud-rail';hud.style.cssText='display:flex;align-items:center;justify-content:center;gap:clamp(4px,1vw,14px);height:100%;min-width:0;color:#493321;font:bold clamp(11px,1.5vw,18px) system-ui,sans-serif';shell.slots.bottom.append(hud);const duelHost=document.createElement('div');duelHost.style.cssText='min-width:0;max-width:65%;flex:1 1 auto';hud.append(duelHost);const duel=mountHud(duelHost,{kind:'duel'});const clock=document.createElement('span'),gauge=document.createElement('span');clock.className='hockey-clock';gauge.className='hockey-gauge';hud.append(clock,gauge);
 const overlay=document.createElement('div');overlay.style.cssText='position:absolute;inset:0;display:none;place-content:center;text-align:center;background:#142b2ac9;color:white;font:bold 32px sans-serif;pointer-events:none';shell.game.append(overlay);
 const cutHost=document.createElement('div');cutHost.className='sx-host';shell.game.append(cutHost);const cut=specialCutIn(cutHost);
 const rink=createRinkRenderer(cv),motion=createMotionBuffer(),events=createEventCursor();let batch=createInputBatcher(),v=null,online=false,pointer=null,target=null,raf=0,lastSend=0,lastSpecial='',destroyed=false;
 const send=()=>{if(!online||v?.field?.state?.st!=='live')return;const input=batch.flush();if(input)command({input});};
 function release(){if(pointer!==null){try{cv.releasePointerCapture(pointer)}catch{}pointer=null;if(online&&v?.field?.state?.st==='live'){batch.release(performance.now());send();}}target=null;}
 function point(e){const p=shell.toGamePoint(e,{allowOutside:true});if(!p||!v)return null;return seatPoint({x:p.x-36,y:p.y-36},v.side);}
 function move(e){const p=point(e);if(!p)return;batch.move(performance.now(),p.x,p.y);const r=v.field.state.m[v.side][2],pad=r+4;target={x:Math.max(v.side?720+r+2:pad,Math.min(v.side?1440-pad:720-r-2,p.x)),y:Math.max(pad,Math.min(760-pad,p.y))};}
 cv.addEventListener('pointerdown',e=>{if(!online||v?.field?.state?.st!=='live'||pointer!==null)return;e.preventDefault();unlock();shell.requestLandscape();pointer=e.pointerId;cv.setPointerCapture(pointer);move(e);});
 cv.addEventListener('pointermove',e=>{if(e.pointerId===pointer){e.preventDefault();move(e);}});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])cv.addEventListener(type,e=>{if(e.pointerId===pointer)release();});
 function update(view){if(!view?.field?.state||!view.meta)return;v=view;const s=view.field.state;motion.push(s,performance.now());for(const e of events.consume(view.field)){if(Array.isArray(e)){if(e[2]==='s')sound(e[3],e[5],e[6]);else if(e[2]==='c'||e[2]==='j')hockeyCue(e[2],e[3]);else rink.effect(e);}}
  const own=view.side,op=1-own,me=identity(),finalRows=Array.isArray(view.final?.rows)?view.final.rows:[],ownFinal=finalRows.find(p=>p.side===own),opFinal=finalRows.find(p=>p.side===op);const ownPlayer={id:view.selfId,number:me?.number??ownFinal?.number,name:me?.name||null,score:s.sc[own]},otherPlayer={id:opFinal?.id||'opponent',number:opFinal?.number,label:opFinal?.number?null:'상대',score:s.sc[op]};duel.update({selfId:view.selfId,players:[ownPlayer,otherPlayer],final:view.phase==='finished'});clock.textContent='⏱ '+(s.cl/10).toFixed(1);gauge.textContent='기세 '+s.ga[own]+'% : '+s.ga[op]+'%';hud.dataset.scores=s.sc.join(',');cv.dataset.side=String(own);cv.dataset.state=s.st;cv.dataset.tick=String(s.t);cv.dataset.mallets=JSON.stringify(s.m.map(m=>m.slice(0,2)));
  if(s.st!=='live')release();let msg='';if(!online)msg='서버 연결 복구 중';else if(s.st==='paused')msg='상대방의 재접속을 기다리고 있어요';else if(s.st==='resume')msg='경기 재개까지 '+s.rs;else if(view.phase==='finished'){const row=view.final?.rows?.find(x=>x.id===view.selfId);msg=view.final?.decision==='pending'?'판정 보류':row?.outcome==='win'?'승리!':row?.outcome==='draw'?'무승부':row?.outcome==='loss'?'패배':'결과 확인 중';}if(s.sp){const key=String(s.sp[0]);if(!lastSpecial){const id=view.meta.characters[s.sp[0]];cut.show(view.meta.characters,s.sp[0],names[id]?.[1]||'필살기');}lastSpecial=key;}else if(lastSpecial){lastSpecial='';cut.clear();}
  overlay.textContent=msg;overlay.style.display=msg?'grid':'none';if(view.phase==='playing'&&online)playMood('action');else stopMusic();
 }
 function draw(now){if(destroyed)return;raf=requestAnimationFrame(draw);if(!v)return;let s=motion.sample(now);if(!s)return;if(target&&s.st==='live'){s={...s,m:s.m.map((m,i)=>i===v.side?[target.x,target.y,...m.slice(2)]:m)};}rink.draw(s,v.meta,v.side);if(now-lastSend>=1000/60){lastSend=now;send();}}
 raf=requestAnimationFrame(draw);
 return {update,releaseInputs:release,connectionChanged(status){online=status==='connected';if(!online){release();batch=createInputBatcher();events.reset();motion.reset();rink.clear();}},destroy(){destroyed=true;release();cancelAnimationFrame(raf);stopMusic();duel.destroy();hud.remove();overlay.remove();cutHost.remove();cv.remove();}};
}};

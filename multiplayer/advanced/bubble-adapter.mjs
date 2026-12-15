import {B_W,B_FH,B_LY,B_R,B_D,B_H,B_COLS,B_DEAD,B_BOMB,B_ROCK,B_TINT,B_SKILLS,B_MAXANG,bX,bY,bLowest,bTrace} from '../../src/shared/bubble-rules.mjs';
import {BUBBLE_CHARACTER_CARDS} from './bubble-character-cards.mjs';
import {makeBubbleSprites} from './bubble-sprites.mjs';
import {bubbleAim,bubbleControl} from './bubble-input.mjs';
import {createBubbleKeyboard} from './bubble-keyboard.mjs';
import {sampleBubbleMotion} from './bubble-motion.mjs';
import {makeBubbleEffects} from './bubble-effects.mjs';
import {mountBubbleResult} from './bubble-result.mjs';
import {attach} from '../platform/render-surface.mjs';
import {makeAttackBeams,BEAM_ARRIVAL} from './bubble-beams.mjs';
import {bubbleSkillSound} from './bubble-audio.mjs';
import {unlock,sound,playMood,stopMusic,audioDiagnostic} from './art-client.mjs';
const make=(tag,cls='',text='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;};
const circle=(g,x,y,r,fill,stroke=null,lw=4)=>{g.beginPath();g.arc(x,y,r,0,Math.PI*2);if(fill){g.fillStyle=fill;g.fill();}if(stroke){g.strokeStyle=stroke;g.lineWidth=lw;g.stroke();}};
const text=(g,s,x,y,size=22,color='#3b3229')=>{g.font='bold '+size+'px HojaTitle, sans-serif';g.fillStyle=color;g.textAlign='center';g.textBaseline='middle';g.fillText(s,x,y);};
// Actual sprite count controls a single-row queue, including rock-heavy attacks.
export function pendingIconSize(width,height,rows){const count=rows.reduce((n,r)=>n+1+Math.max(0,Math.min(3,r.rocks??0)),0);const gaps=Math.max(0,rows.length-1)*3+Math.max(0,count-rows.length);return count?Math.max(0,Math.min(48,Math.floor(height),Math.floor((width-gaps)/count))):0;}
// Presentation only: the original touch zones, aim pivot and authoritative gauge are unchanged.
export function skillDisplay(k,shot){const gauge=Math.max(0,Math.min(100,Number(k.gauge)||0)),ready=gauge>=100&&!k.armed&&!k.left&&!shot;return {gauge,ready,label:k.armed?'장전 완료':k.left>0?Math.ceil(k.left)+'초':ready?'필살기!':Math.floor(gauge)+'%'};}
function panel(g,x,y,w,h,fill,stroke='#4b3e35',radius=15){g.fillStyle=fill;g.strokeStyle=stroke;g.lineWidth=4;g.beginPath();g.roundRect(x-w/2,y-h/2,w,h,radius);g.fill();g.stroke();}
function launcher(g,angle,ready,armed,color,now,reduced){
 g.save();g.translate(B_W/2,B_LY);
 // Carved cradle behind the existing projectile, with a rotating nozzle; no collider changes.
 g.fillStyle='#143e3c55';g.beginPath();g.ellipse(0,18,77,48,0,0,Math.PI*2);g.fill();
 const base=g.createLinearGradient(0,-60,0,60);base.addColorStop(0,'#f4e6bf');base.addColorStop(.45,'#b89b6e');base.addColorStop(1,'#65503c');circle(g,0,0,65,base,'#473d32',5);
 circle(g,0,0,53,'#285d58','#fff1cf',3);circle(g,0,0,43,'#153f3e','#173d3a',3);
 for(let i=0;i<6;i++){const a=i*Math.PI/3;circle(g,Math.cos(a)*58,Math.sin(a)*58,3,'#69553d','#e8d4a7',1);}
 if(ready||armed){g.globalAlpha=reduced?1:.7+.25*Math.sin(now/120);circle(g,0,0,67,null,color,5);g.globalAlpha=1;}
 g.rotate(angle);panel(g,0,-68,38,37,'#e5cfa5','#4b3e35',8);panel(g,0,-86,48,13,armed?color:'#f5e6bf','#4b3e35',5);g.restore();
}
export const bubbleAdapter=Object.freeze({
 cards:BUBBLE_CHARACTER_CARDS,
 layout:{axis:'vertical',balanceSides:true,reserveBottom:true,gameWidth:B_W,gameHeight:B_FH,slots:{left:{min:78,ideal:150,required:true,priority:1},right:{min:60,ideal:220,required:true,priority:2},bottom:{min:32,ideal:64,required:true}}},
 huds:[{kind:'survival',slot:'left',side:'left'},{kind:'survival',slot:'right',side:'right'}],
 mount({shell,command}){
  shell.root.classList.add('bubble-match');const canvas=make('canvas','bubble-match-canvas');canvas.setAttribute('aria-label','퍼즐버블 게임판 · A D 또는 좌우 방향키 조준, W 또는 위 방향키 발사, S 또는 아래 방향키 교체, Q 필살기');canvas.tabIndex=0;canvas.width=Math.ceil(B_W);canvas.height=Math.ceil(B_FH);shell.game.append(canvas);const finalPanel=mountBubbleResult(shell);
  const g=canvas.getContext('2d',{alpha:false}),surface=attach(canvas,{logicalWidth:B_W,logicalHeight:B_FH,context:g}),left=make('aside','bubble-match-status'),round=make('strong','bubble-round'),clock=make('strong','bubble-clock'),score=make('strong','bubble-score'),portrait=make('img','bubble-character'),skill=make('span','bubble-skill'),role=make('span','bubble-role'),connection=make('span','bubble-connection'),pending=make('div','bubble-pending');
  portrait.alt='';pending.setAttribute('aria-label','대기 공격');const identity=make('div','bubble-identity'),soundButton=make('button','bubble-audio-enable','소리 켜기');soundButton.type='button';soundButton.onclick=()=>{unlock();sound('menu');};identity.append(portrait,skill);identity.hidden=true;round.hidden=clock.hidden=score.hidden=true;left.append(round,clock,score,identity,role,connection,soundButton);shell.slots.left.append(left);shell.slots.bottom.append(pending);const incoming=make('div','bubble-incoming-icons'),pendingLabel=make('span','bubble-incoming-label','대기 공격'),pendingCount=make('strong','bubble-incoming-count','0줄'),pendingFx=make('span','bubble-incoming-fx');pendingLabel.hidden=pendingCount.hidden=true;pending.append(pendingLabel,incoming,pendingCount,pendingFx);let queueRound=null,queueEvents=null,nextArrival=Infinity;const arrival=new Map(),nodes=new Map(),removalTimers=new Set();
  let online=true,state=null,angle=0,pid=null,seq=0,busy=false,destroyed=false,raf=0,lastTick=-1,lastEvent=0,roundId=null,receivedAt=0,baseline=true,traceKey='',trace=null,portraitPath='';
  const reduced=()=>globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches===true;
  const sprites=makeBubbleSprites(()=>{for(const item of nodes.values())for(const icon of item.querySelectorAll('canvas'))sprites.drawIcon(icon,Number(icon.dataset.value));}),effects=makeBubbleEffects({reduced,sound,skillSound:bubbleSkillSound}),beams=makeAttackBeams({shell,canvas,incoming,sound,reduced});
  document.fonts?.load?.('bold 22px HojaTitle').catch(()=>{});
  function clearQueue(){arrival.clear();nodes.clear();nextArrival=Infinity;for(const t of removalTimers)clearTimeout(t);removalTimers.clear();incoming.replaceChildren();}
  function renderPending(now,blocked=new Map()){
   if(!state)return;const rows=state.pending??[],all=new Set(rows.map(r=>r.id));nextArrival=Infinity;
   const visible=rows.slice(0,12),ids=new Set(visible.map(r=>r.id));
   for(const [id,node] of nodes)if(!ids.has(id)){nodes.delete(id);if(blocked.has(id)&&!reduced()&&node.dataset.inflight!=='true'){const x=node.offsetLeft,y=node.offsetTop,w=node.offsetWidth,h=node.offsetHeight;const icon=node.querySelector('canvas');const size=icon?.offsetWidth??h;Object.assign(node.style,{position:'absolute',left:x+'px',top:y+'px',width:w+'px',height:h+'px',pointerEvents:'none'});node.style.setProperty('--queue-icon',size+'px');node.dataset.cancelKind=blocked.get(id);node.classList.add('bubble-row-cancel');const timer=setTimeout(()=>{removalTimers.delete(timer);node.remove();},360);removalTimers.add(timer);}else node.remove();}
   for(const row of visible){let node=nodes.get(row.id);if(!node){node=make('span','bubble-incoming-row bubble-row-arrive');node.dataset.attackId=String(row.id);nodes.set(row.id,node);const count=Math.min(3,row.rocks??0);for(const v of [1+((Math.imul(row.id,2654435761)>>>0)%5),...Array(count).fill(B_ROCK)]){const cv=make('canvas','bubble-pending-sprite');cv.width=cv.height=128;cv.dataset.value=String(v);sprites.drawIcon(cv,v);node.append(cv);}incoming.append(node);}node.dataset.state=row.state;const flying=(arrival.get(row.id)??0)>now;node.dataset.inflight=String(flying);if(flying)nextArrival=Math.min(nextArrival,arrival.get(row.id));}
   // Reserve real icon dimensions so a row with rocks cannot crush its neighbors.
   incoming.style.setProperty('--queue-icon',pendingIconSize(incoming.clientWidth,incoming.clientHeight,visible)+'px');
   for(const id of arrival.keys())if(!all.has(id))arrival.delete(id);pending.dataset.count=String(rows.length);pending.setAttribute('aria-label','대기 공격 '+rows.length+'줄, 돌 '+rows.reduce((n,r)=>n+(r.rocks||0),0)+'개');
  }
  function afterHudUpdate(v){if(v!==state)return;if(v.phase==='finished'){beams.clear();clearQueue();return;}const now=performance.now(),latest=Number.isSafeInteger(v.eventSeq)?v.eventSeq:0;
   if(queueRound!==v.round||queueEvents===null){queueRound=v.round;queueEvents=latest;beams.clear();clearQueue();renderPending(now);return;}
   const blocked=new Map(),fresh=(v.events??[]).filter(e=>Number.isSafeInteger(e.seq)&&e.seq>queueEvents).sort((a,b)=>a.seq-b.seq),pendingIds=new Set((v.pending??[]).map(r=>r.id));
   // Reserve invisible real queue slots before measuring beam targets. No speculative attacks.
   if(!reduced())for(const e of fresh)if(e.type==='attack'&&e.target===v.selfId)for(const id of e.attackIds??[])if(pendingIds.has(id))arrival.set(id,now+BEAM_ARRIVAL);
   for(const e of fresh)if(e.target===v.selfId&&['defense','shield','self-cancel'].includes(e.type))blocked.set(e.attackId,e.type);
   renderPending(now,blocked);
   for(const e of fresh){
    if((e.type==='attack'||e.type==='support-pulse')&&(e.source===v.selfId||e.helper===v.selfId||e.target===v.selfId)){
     const p=v.players?.find(p=>p.id===(e.source??e.helper));const color=v.mode==='team'?(p?.teamId==='blue'?'#3f8ee0':'#e8574a'):p?.color;
     const shown=beams.add(e,v.selfId,color,now);if(!shown&&e.type==='attack'&&e.target===v.selfId)for(const id of e.attackIds??[])arrival.delete(id);
    }
   }queueEvents=Math.max(queueEvents,latest);renderPending(now,blocked);
  }
  function releaseInputs(){keyboard.release();if(pid!==null){try{canvas.releasePointerCapture(pid);}catch{}pid=null;}if(state?.field)angle=state.field.angle;}
  function enabled(){return online&&!destroyed&&state?.phase==='playing'&&!state.field?.lost&&['alive','support'].includes(state.players?.find(p=>p.id===state.selfId)?.status)&&!state.field?.shot&&!busy;}
  async function send(data){if(!enabled())return;busy=true;const n=seq++;try{await command({...data,seq:n});}finally{busy=false;}}
  const keyboard=createBubbleKeyboard({maxAngle:B_MAXANG,getAngle:()=>angle,setAngle:a=>{angle=a;},canInput:()=>enabled()&&pid===null&&!document.hidden,pocket:()=>state?.field?.skill?.kind==='pocket',send,onGesture:()=>{unlock();shell.requestLandscape();}});
  function keyDown(e){if(e.ctrlKey||e.altKey||e.metaKey||e.isComposing||!shell.root.isConnected)return;const active=document.activeElement;if(active!==canvas&&active!==document.body&&active!==document.documentElement)return;if(keyboard.down(e.code,e.repeat))e.preventDefault();}
  function keyUp(e){keyboard.up(e.code);}
  function keyBlur(){keyboard.release();if(pid===null&&state?.field)angle=state.field.angle;}
  function keyVisibility(){if(document.hidden)keyBlur();}
  window.addEventListener('keydown',keyDown);window.addEventListener('keyup',keyUp);window.addEventListener('blur',keyBlur);canvas.addEventListener('blur',keyBlur);document.addEventListener('visibilitychange',keyVisibility);
  const listen=(type,fn)=>canvas.addEventListener(type,fn,{passive:false});
  listen('pointerdown',e=>{if(!enabled()||pid!==null||e.pointerType==='mouse'&&e.button!==0)return;const p=shell.toGamePoint(e);if(!p)return;e.preventDefault();keyboard.release();canvas.focus({preventScroll:true});unlock();shell.requestLandscape();const c=bubbleControl(p,state.field.skill.kind==='pocket');if(c){send(c);return;}pid=e.pointerId;angle=bubbleAim(p,angle);try{canvas.setPointerCapture(pid);}catch{}});
  listen('pointermove',e=>{if(e.pointerId!==pid)return;e.preventDefault();const p=shell.toGamePoint(e,{allowOutside:true});if(p)angle=bubbleAim(p,angle);});
  listen('pointerup',e=>{if(e.pointerId!==pid)return;e.preventDefault();const a=angle;releaseInputs();send({action:'fire',angle:a});});
  for(const type of ['pointercancel','lostpointercapture'])listen(type,e=>{if(e.pointerId===pid)releaseInputs();});
  function update(v){
   if(!v?.field||!Array.isArray(v.field.rows))return;
   const f=v.field;const teams=v.mode==='team'||new Set((v.players??[]).map(p=>p.classId)).size>1;shell.root.dataset.teams=String(teams);if(v.phase==='playing'&&!document.hidden){playMood('calm');}else stopMusic();soundButton.hidden=audioDiagnostic().context==='running';if(roundId!==v.round){roundId=v.round;seq=0;lastTick=-1;lastEvent=0;baseline=true;effects.clear();beams.clear();releaseInputs();}
   if(f.tick<lastTick)return;
   const events=Array.isArray(f.events)?f.events:[];const latest=Math.max(f.eventSeq??0,...events.map(e=>e.seq),0);
   const now=performance.now();
   if(baseline){effects.baseline(latest);baseline=false;}else effects.consume(events,f,now);
   lastEvent=Math.max(lastEvent,latest);if(f.tick!==lastTick||f.eventSeq!==state?.field?.eventSeq)receivedAt=now;lastTick=f.tick;state=v;finalPanel.update(v);seq=Math.max(seq,f.nextInputSeq??0);if(pid===null&&!keyboard.ownsAim())angle=f.angle;
   round.textContent=v.round+'라운드';const secs=Math.max(0,Math.ceil((v.deadline-v.asOf)/1000));clock.textContent=String(Math.floor(secs/60)).padStart(2,'0')+':'+String(secs%60).padStart(2,'0');
   score.textContent=f.score+'점';const c=BUBBLE_CHARACTER_CARDS.find(c=>c.id===f.character);if(c&&c.portrait!==portraitPath){portraitPath=c.portrait;portrait.src=c.portrait;portrait.alt=c.name;}skill.textContent=c?.skill??'';
   const me=v.players?.find(p=>p.id===v.selfId);role.textContent=v.phase==='finished'?'경기 종료':me?.status==='support'?'지원 중':me?.status==='out'?'탈락':'생존 중';
   if(!enabled()&&(pid!==null||keyboard.ownsAim()))releaseInputs();
  }
  function draw(now){
   if(destroyed)return;raf=requestAnimationFrame(draw);if(!state?.field)return;
   keyboard.frame(now);const f=state.field,k=f.skill,sp=B_SKILLS[f.character],display=skillDisplay(k,f.shot),motion=sampleBubbleMotion(f,now-receivedAt,{online:online&&state.phase==='playing',reduced:reduced()});surface.begin();if(now>=nextArrival)renderPending(now);
   const bg=g.createLinearGradient(0,0,0,B_FH);bg.addColorStop(0,'#2d6f78');bg.addColorStop(.62,'#7fc3b8');bg.addColorStop(1,'#d8efe6');g.fillStyle=bg;g.fillRect(0,0,B_W,B_FH);
   const low=bLowest(f),danger=low>=B_DEAD-2,deadY=bY(B_DEAD)-B_R;
   g.save();g.strokeStyle=danger&&(!reduced()&&Math.floor(now/180)%2)?'#ff3b2f':'rgba(255,255,255,.75)';g.lineWidth=danger?8:4;g.setLineDash([22,16]);g.beginPath();g.moveTo(0,deadY);g.lineTo(B_W,deadY);g.stroke();g.restore();
   for(let r=0;r<f.rows.length;r++)for(let c=0;c<B_COLS;c++)if(f.rows[r][c])sprites.draw(g,f.rows[r][c],bX(f,r,c),bY(r)-motion.slide,1,1,danger);
   if(!f.shot&&!f.lost&&state.phase==='playing'){
    const key=JSON.stringify([angle,f.shift,f.rows]);if(key!==traceKey){traceKey=key;trace=bTrace(f,angle);}
    const precise=k.kind==='time'&&k.left>0;g.save();g.globalAlpha=pid!==null||keyboard.ownsAim()||precise?1:.4;g.fillStyle=precise?'#dbfbff':'#0f4b45';let carry=(now/28)%44;
    for(let i=1;i<trace.pts.length;i++){const [a,b]=trace.pts[i-1],[c,d]=trace.pts[i],len=Math.hypot(c-a,d-b);let q=carry;while(q<len){circle(g,a+(c-a)*q/len,b+(d-b)*q/len,7,g.fillStyle);q+=44;}carry=q-len;}
    if(trace.cell&&(pid!==null||keyboard.ownsAim()||precise)){g.setLineDash([12,9]);circle(g,bX(f,...trace.cell),bY(trace.cell[0]),B_R-4,null,precise?'#dcffff':B_TINT[f.cur-1]??'#ffd25a',precise?9:6);}g.restore();
   }
   if(motion.shot){const sh=motion.shot;sprites.draw(g,sh.v,sh.x,sh.y,1,1,danger);if(sh.skill)effects.mark(g,{...f,shot:sh},sh.x,sh.y);}
   launcher(g,angle,display.ready,k.armed,sp.color,now,reduced());
   if(!f.shot&&!f.lost){sprites.draw(g,f.cur,B_W/2,B_LY,1,1,danger);if(k.armed&&f.cur!==B_BOMB)effects.mark(g,f,B_W/2,B_LY);}
   const nx=B_W/2+B_D*2.1,ny=B_LY+B_D*.08,x=B_W/2-B_D*2.1;
   circle(g,nx,ny,B_D*.66,'#f5e8c9','#68583f',4);circle(g,nx,ny,B_D*.55,'#d5bf96','#fff5df',3);sprites.draw(g,f.next,nx,ny,.78,1,danger);text(g,'눌러서 바꾸기',nx,ny+B_D*.82,20);
   if(k.kind==='pocket'){circle(g,x,ny,B_D*.66,'#f5e8c9','#68583f',4);circle(g,x,ny,B_D*.55,'#d5bf96','#fff5df',3);sprites.draw(g,f.keep,x,ny,.78,1,danger);text(g,'급식 주머니',x,ny+B_D*.82,20);}
   else{const {ready,gauge,label}=display;panel(g,x,ny,144,78,ready||k.armed?'#fff3c3':'#f7ead0',sp.color,14);
    text(g,ready||k.armed||k.left>0?label:'필살기 '+label,x,ny-10,ready||k.armed?25:22,'#493321');
    const cell=11,gap=2,start=x-(10*cell+9*gap)/2;for(let i=0;i<10;i++){const xx=start+i*(cell+gap),fill=Math.max(0,Math.min(1,gauge/10-i));g.fillStyle='#cdbfa3';g.fillRect(xx,ny+14,cell,13);if(fill){g.fillStyle=sp.color;g.fillRect(xx,ny+14,cell*fill,13);}}
    if(ready||k.armed){g.save();g.globalAlpha=reduced()?1:.65+.25*Math.sin(now/160);g.strokeStyle=sp.color;g.lineWidth=3;g.beginPath();g.roundRect(x-75,ny-42,150,84,16);g.stroke();g.restore();}
   }
   effects.draw(g,f,sprites,now);
   if(state.phase==='finished'||state.players?.find(p=>p.id===state.selfId)?.status==='out'){g.fillStyle='#18253088';g.fillRect(0,0,B_W,B_FH);text(g,state.phase==='finished'?'경기 종료':'탈락',B_W/2,B_LY*.4,64,'#fff4d3');}
   g.setTransform(1,0,0,1,0,0);beams.draw(now);
  }
  raf=requestAnimationFrame(draw);
  return {update,afterHudUpdate,geometryChanged(){surface.resize();beams.clear();arrival.clear();if(online&&state?.phase==='playing')renderPending(performance.now());},releaseInputs,connectionChanged(status){online=status==='connected';connection.textContent=online?'':'연결 복구 중';if(!online){releaseInputs();baseline=true;queueEvents=null;effects.clear();beams.clear();clearQueue();}},destroy(){destroyed=true;window.removeEventListener('keydown',keyDown);window.removeEventListener('keyup',keyUp);window.removeEventListener('blur',keyBlur);canvas.removeEventListener('blur',keyBlur);document.removeEventListener('visibilitychange',keyVisibility);clearQueue();surface.destroy();beams.destroy();finalPanel.destroy();pending.remove();stopMusic();releaseInputs();cancelAnimationFrame(raf);sprites.destroy();effects.clear();canvas.remove();left.remove();}};
 }
});

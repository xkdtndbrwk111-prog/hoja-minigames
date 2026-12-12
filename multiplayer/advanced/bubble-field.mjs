// Trusted fixed-step field. Owns ammunition, physics and skill state. No rival, network or client claims.
// All presentation/audio is an adapter concern. Fixed step matches the original bStep.
import {B_STAGES,B_W,B_LY,B_H,B_MAXANG,B_SPEED,B_BOMB,B_SKILLS,B_DEAD,bRng,bDrawColor,bNextBall,bAdvanceFlight,bPresentColors,bLowest,bChargeGain,bPushInterval} from '../../src/shared/bubble-rules.mjs';
import {createBubbleBoard,pushRow,resolveBubble} from './bubble-board.mjs';
export const BUBBLE_HZ=120,BUBBLE_DT=1/BUBBLE_HZ;
const armedKinds=new Set(['cannon','match','lightning']);
const copy=x=>structuredClone(x);
export class BubbleField{
 #f;#tick=0;#role='alive';#lastSeq=-1;#events=[];#seq=0;#stage;#character;#seed;#resetCount=0;
 constructor({stage='std',seed=1,character='HOJA',role='alive'}={}){
  if(!B_STAGES.some(s=>s.id===stage)||!Number.isSafeInteger(seed)||!Object.hasOwn(B_SKILLS,character)||!['alive','support'].includes(role))throw Error('invalid field configuration');
  this.#stage=stage;this.#seed=seed;this.#character=character;this.#role=role;this.#reset();
 }
 #reset(){
  // Original uses a shared initial row seed and subsequent random draws. Seeded server draws
  // make a match reproducible without exposing the random state to the browser.
  const seed=(this.#seed+Math.imul(this.#resetCount,0x9e3779b9))>>>0,f=createBubbleBoard(this.#stage,seed);
  f.random=bRng(seed^0xa341316c);f.shots=0;f.cur=bDrawColor(f,f.random);f.next=bDrawColor(f,f.random);
  f.skill={kind:B_SKILLS[this.#character].kind,gauge:0,armed:false,left:0,uses:0};
  f.keep=f.skill.kind==='pocket'?bDrawColor(f,f.random):0;f.shot=null;f.pushT=f.stage.push;f.slide=0;f.angle=0;this.#f=f;
 }
 #emit(type,data={}){this.#events.push({seq:++this.#seq,tick:this.#tick,type,...data});if(this.#events.length>128)this.#events.shift();}
 get lost(){return this.#f.lost;}get role(){return this.#role;}get tick(){return this.#tick;}get score(){return this.#f.score;}
 get skillKind(){return this.#f.skill.kind;}get inFlight(){return this.#f.shot!==null;}
 #pocket(){return this.#f.skill.kind==='pocket';}
 // Server chooses whether to enable active shield in class mode; default field retains original skill.
 command({seq,action,angle,slot='next'}, {allowShield=true}={}){
  if(!Number.isSafeInteger(seq)||seq<0||seq<=this.#lastSeq||seq>100000||this.#f.lost||!['fire','swap','skill'].includes(action))return false;
  const f=this.#f,k=f.skill;if(f.shot)return false;
  if(action==='fire'){
   if(!Number.isFinite(angle)||Math.abs(angle)>B_MAXANG+1e-9)return false;
   f.angle=Math.max(-B_MAXANG,Math.min(B_MAXANG,angle));
   const kind=k.armed&&f.cur!==B_BOMB?k.kind:null;if(kind)k.armed=false;
   f.shot={x:B_W/2,y:B_LY,vx:Math.sin(f.angle)*B_SPEED,vy:-Math.cos(f.angle)*B_SPEED,v:f.cur,skill:kind};
   f.cur=f.next;if(this.#pocket()){f.next=f.keep;f.keep=bNextBall(f,f.random);}else f.next=bNextBall(f,f.random);
   this.#emit('fire',{v:f.shot.v,angle:f.angle,skill:kind});
  }else if(action==='swap'){
   if(slot!=='next'&&(slot!=='keep'||!this.#pocket())||f.cur===f[slot])return false;
   [f.cur,f[slot]]=[f[slot],f.cur];this.#emit('swap',{slot});
  }else{
   if(this.#pocket()||k.gauge<100||k.armed||k.left>0||k.kind==='shield'&&!allowShield)return false;
   k.gauge=0;if(armedKinds.has(k.kind))k.armed=true;
   else if(k.kind==='shield'){k.left=15;k.uses=2;}
   else if(k.kind==='time')k.left=12;
   else if(k.kind==='conquer'){k.left=10;k.uses=2;}
   this.#emit('skill',{kind:k.kind});
  }
  this.#lastSeq=seq;return true;
 }
 // Only a trusted match coordinator may invoke shield and row APIs, not student input.
 blockRows(n){if(!Number.isInteger(n)||n<0)throw Error('invalid rows');const k=this.#f.skill;if(k.kind!=='shield'||k.left<=0||k.uses<=0)return 0;const blocked=Math.min(n,k.uses);k.uses-=blocked;if(!k.uses)k.left=0;if(blocked)this.#emit('shield',{rows:blocked});return blocked;}
 land(rocks=0){const f=this.#f;if(f.lost||f.shot||this.#role!=='alive'||!Number.isInteger(rocks)||rocks<0||rocks>3)return false;pushRow(f,rocks);f.slide=B_H;this.#emit('land',{rocks});return true;}
 // Support board resets are explicit and do not count as clears or refresh activity.
 enterSupport(){if(this.#role!=='alive'||!this.#f.lost)throw Error('not eliminated');this.#role='support';this.#resetCount++;this.#reset();this.#emit('support-start');}
 #recolor(){const f=this.#f;for(const slot of this.#pocket()?['cur','next','keep']:['cur','next']){const have=bPresentColors(f);if(f[slot]!==B_BOMB&&have.length&&!have.includes(f[slot]))f[slot]=bDrawColor(f,f.random);}}
 // Exactly one original 120Hz step. Returns a trusted shot outcome, or null.
 step(){
  this.#tick++;const f=this.#f,k=f.skill;if(f.lost)return null;
  f.slide=Math.max(0,f.slide-BUBBLE_DT*B_H*3.2);
  const stopped=k.kind==='time'&&k.left>0;if(k.left>0){k.left=Math.max(0,k.left-BUBBLE_DT);if(!k.left)k.uses=0;}
  if(!stopped)f.pushT-=BUBBLE_DT;
  if(!stopped&&f.pushT<=0&&!f.shot){f.pushT=bPushInterval(f.stage,this.#tick/BUBBLE_HZ);pushRow(f);f.slide=B_H;this.#emit('ceiling');if(f.lost){if(this.#role==='support'){this.#resetCount++;this.#reset();this.#emit('support-reset');}return null;}}
  if(!f.shot)return null;const shot=f.shot,impact=bAdvanceFlight(f,shot,BUBBLE_DT);if(!impact)return null;f.shot=null;
  if(!impact.cell)return {settled:false,removed:0,dropped:0,attack:0,rocks:0,clear:false};
  const [r,c]=impact.cell,result=resolveBubble(f,r,c,shot.v,shot.skill);let conquer=false;
  if(result.removed){
   if(!shot.skill&&!this.#pocket()&&!k.armed&&k.left<=0)k.gauge=Math.min(100,k.gauge+bChargeGain(result.removed,result.dropped));
   if(k.kind==='conquer'&&k.left>0&&k.uses>0){conquer=true;result.attack++;k.uses--;if(!k.uses)k.left=0;}
  }
  // No network routing here. The coordinator can choose self-cancel (personal) or
  // outgoing-only (class), and can consume a matured row only after this shot.
  this.#recolor();this.#emit('settle',{r,c,v:shot.v,skill:shot.skill,conquer,combo:f.combo,...result});
  if(f.lost&&this.#role==='support'){this.#resetCount++;this.#reset();this.#emit('support-reset');}
  return {settled:true,...result};
 }
 view(after=0){const f=this.#f;return {tick:this.#tick,eventSeq:this.#seq,nextInputSeq:this.#lastSeq+1,role:this.#role,stage:this.#stage,character:this.#character,rows:copy(f.rows),shift:f.shift,score:f.score,combo:f.combo,angle:f.angle,cur:f.cur,next:f.next,keep:f.keep,shot:copy(f.shot),skill:copy(f.skill),pushT:f.pushT,slide:f.slide,lost:f.lost,events:this.#events.filter(e=>e.seq>after).map(copy)};}
}

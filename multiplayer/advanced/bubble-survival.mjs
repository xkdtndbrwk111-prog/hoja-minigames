// Trusted Puzzle Bubble survival coordinator. No transport or client-authentication layer here.
import {BubbleField,BUBBLE_HZ} from './bubble-field.mjs';
import {B_STAGES,B_SKILLS,B_MAXANG,B_BOMB,bTrace,bNeighbors,bGet,bCluster,bRng} from '../../src/shared/bubble-rules.mjs';
import {SurvivalSession} from '../platform/survival.mjs';
import {CharacterSelection} from '../platform/character-selection.mjs';
// Freeze team membership before starting the field. Bots have no human seat or credential.
export function planBubbleTeams(roster,seed=1){
 if(!Array.isArray(roster)||roster.length<2||roster.length>150||new Set(roster.map(p=>p.classId)).size!==1||new Set(roster.map(p=>p.id)).size!==roster.length||roster.some(p=>p.bot||p.id==='bot-team-red'))throw Error('invalid team humans');
 const rng=bRng(seed>>>0),humans=[...roster].sort((a,b)=>a.id.localeCompare(b.id));
 for(let i=humans.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[humans[i],humans[j]]=[humans[j],humans[i]];}
 const rows=humans.map((p,i)=>({...p,teamId:i%2?'red':'blue',bot:false}));
 if(rows.length%2)rows.push({id:'bot-team-red',classId:rows[0].classId,classLabel:rows[0].classLabel,color:rows[0].color,number:null,teamId:'red',bot:true});
 return rows;
}
// A bounded, deliberately simple candidate bot: uses the original aiming guide and real fire commands.
// It does not award itself points, emit attacks, change the board, or bypass the field.
export function botAim(f){
 let best=null;
 for(let i=-6;i<=6;i++){
  const angle=i*B_MAXANG/7,cell=bTrace(f,angle).cell;if(!cell)continue;
  const [r,c]=cell,seen=new Set();let matches=0;
  for(const [a,b] of bNeighbors(f,r,c))if(bGet(f,a,b)===f.cur&&!seen.has(a+','+b)){for(const [x,y] of bCluster(f,a,b)){const key=x+','+y;if(!seen.has(key)){seen.add(key);matches++;}}}
  const value=(f.cur===B_BOMB?bNeighbors(f,r,c).filter(([a,b])=>bGet(f,a,b)).length:matches>=2?8+matches:matches)-r*.04-Math.abs(angle)*.02;
  if(!best||value>best.value)best={angle,value};
 }
 return best?.angle??0;
}
export function shotOrigin(visual){const points=(visual?.pops??[]).map(p=>p.xy).filter(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite));if(!points.length)return null;return {xy:points.reduce((a,p)=>[a[0]+p[0]/points.length,a[1]+p[1]/points.length],[0,0]),points:points.slice(0,24)};}
export class BubbleSurvival{
 #session;#selection;#fields=new Map();#status=new Map();#seq=new Map();#ids;#stage;#seed;#now=0;#start=0;#tick=0;#classShield;#duration;#bots=new Set();#botSeq=new Map();#finals=new Map();
 constructor({roster,stage='std',seed=1,random=Math.random,classShield=true,...settings}={}){
  if(!B_STAGES.some(s=>s.id===stage)||!Number.isSafeInteger(seed)||typeof classShield!=='boolean')throw Error('invalid bubble survival settings');
  const participants=settings.mode==='team'?planBubbleTeams(roster,seed):roster;
  this.#session=new SurvivalSession({roster:participants,...settings});this.#ids=participants.map(p=>p.id).sort();this.#bots=new Set(participants.filter(p=>settings.mode==='team'&&p.bot).map(p=>p.id));
  this.#stage=stage;this.#seed=seed;this.#classShield=classShield;this.#duration=this.#session.durationMs;
  this.#selection=new CharacterSelection({ids:this.#ids,eligible:Object.keys(B_SKILLS),random});
 }
 get round(){return this.#session.round;}get phase(){return this.#session.phase;}get now(){return this.#now;}get waiting(){return this.#selection.waiting;}
 choose(id,character){return !this.#bots.has(id)&&this.#selection.choose(id,character);}
 prepareNextRound(){if(this.phase!=='finished')throw Error('round still active');this.#selection.reopen();}
 startRound(now=this.#now){
  if(!Number.isFinite(now)||now<this.#now||!['lobby','finished'].includes(this.phase)||!this.waiting||this.round>=100)throw Error('cannot start bubble round');
  for(const id of this.#bots)this.#selection.choose(id,'HOJA');const selected=this.#selection.lock();const seed=(this.#seed+Math.imul(this.round,0x9e3779b9))>>>0;
  this.#fields=new Map(this.#ids.map(id=>[id,new BubbleField({stage:this.#stage,seed,character:selected.get(id)})]));
  this.#status=new Map(this.#ids.map(id=>[id,'alive']));this.#seq=new Map(this.#ids.map(id=>[id,0]));this.#start=this.#now=now;this.#tick=0;this.#botSeq=new Map([...this.#bots].map(id=>[id,0]));
  return this.#session.startRound(now);
 }
 #shieldAllowed(){return this.#session.mode==='individual'||this.#classShield;}
 #shield(id){if(!this.#shieldAllowed()||this.#status.get(id)!=='alive')return;const key={round:this.round,id},n=this.#session.pendingCount(key);if(n){const blocked=this.#fields.get(id).blockRows(n);if(blocked)this.#session.cancelRows({...key,rows:blocked,kind:'shield'},this.#now);}}
 command(id,input){
  if(this.#bots.has(id)||this.phase!=='playing'||!input||input.round!==this.round||!['alive','support'].includes(this.#status.get(id)))return false;
  const f=this.#fields.get(id);const ok=f.command(input,{allowShield:this.#shieldAllowed()&&this.#status.get(id)==='alive'});if(ok&&input.action==='skill')this.#shield(id);return ok;
 }
 #serial(id){const n=this.#seq.get(id);this.#seq.set(id,n+1);return n;}
 // Exactly one trusted fixed step. A server driver must supply steps, never client timestamps.
 step(){
  if(this.phase!=='playing')return false;
  this.#tick++;this.#now=Math.min(this.#start+this.#tick*1000/BUBBLE_HZ,this.#start+this.#duration);
  this.#session.advance(this.#now);if(this.phase!=='playing'){this.#captureFinal();return false;}
  // At most one bot decision every 1.2 seconds. Uses the same field and authoritative simulation.
  if(this.#tick%144===1)for(const id of this.#bots){const f=this.#fields.get(id);if(['alive','support'].includes(this.#status.get(id))&&!f.inFlight&&!f.lost){const seq=this.#botSeq.get(id);if(f.command({seq,action:'fire',angle:botAim(f.view())}))this.#botSeq.set(id,seq+1);}}
  const outcomes=new Map(),losses=new Set();
  for(const id of this.#ids){const status=this.#status.get(id);if(status==='out')continue;const f=this.#fields.get(id),r=f.step();if(r?.settled)outcomes.set(id,r);if(status==='alive'&&f.lost)losses.add(id);}
  // All fields step first. Trusted completed outcomes are committed before batch elimination.
  for(const [id,r] of outcomes){
   const key={round:this.round,id};if(this.#status.get(id)==='support'){
    if(r.removed>=3)this.#session.support({...key,seq:this.#serial(id),removed:r.removed,origin:shotOrigin(r.visual)},this.#now);continue;
   }
   let rows=r.attack;
   if(rows&&this.#session.mode==='individual')rows-=this.#session.cancelRows({...key,rows,kind:'self-cancel'},this.#now);
   // Original all-clear bonus is separate from regular self-cancellation.
   const total=rows+(r.clear?2:0);if(total)this.#session.attack({...key,seq:this.#serial(id),rows:total,rocks:rows?r.rocks:0,origin:shotOrigin(r.visual)},this.#now);
  }
  // Every attack is emitted first; active character shield is a distinct cancellation reason.
  for(const id of this.#ids)this.#shield(id);
  for(const [id] of outcomes){if(this.#status.get(id)!=='alive'||losses.has(id))continue;const f=this.#fields.get(id);if(f.inFlight)throw Error('settle while in flight');const row=this.#session.takeRow({round:this.round,id},this.#now);if(row){if(!f.land(row.rocks))throw Error('ready row rejected');if(f.lost)losses.add(id);}}
  if(losses.size){this.#session.eliminate({round:this.round,ids:[...losses]},this.#now);const roster=this.#session.view(this.#ids[0],this.#now).players;for(const p of roster){this.#status.set(p.id,p.status);const f=this.#fields.get(p.id);if(p.status==='support'&&f.role==='alive')f.enterSupport();}}
  if(this.phase==='finished')this.#captureFinal();return this.phase==='playing';
 }
 #captureFinal(){if(this.phase!=='finished'||this.#finals.has(this.round))return;const result=this.#session.history().find(r=>r.round===this.round);if(!result)throw Error('missing completed round');const decorate=p=>({...p,score:this.#fields.get(p.id)?.score??0});this.#finals.set(this.round,{...result,mode:this.#session.mode,rows:result.rows.map(decorate),...(result.bots?{bots:result.bots.map(decorate)}:{})});}
 view(id,{after=0,fieldAfter=0,batch=null}={}){
  if(this.#bots.has(id))throw Error('bot has no student view');const selection=this.#selection.view(id);
  if(this.phase==='lobby'||this.waiting)return {phase:'waiting',round:this.round+1,selection};
  const v=this.#session.view(id,this.#now,after,batch);if(v.phase==='finished'){this.#captureFinal();v.result=structuredClone(this.#finals.get(this.round));}return {...v,selection,field:this.#fields.get(id).view(fieldAfter)};
 }
 scoreboard(){const s=this.#session.scoreboard();return {...s,mode:this.#session.mode,players:s.players.map(p=>({...p,score:this.#fields.get(p.id)?.score??0})),...(this.phase==='finished'?{result:this.history().at(-1)}:{})};}
 history(){this.#captureFinal();return [...this.#finals.values()].map(r=>structuredClone(r));}
}

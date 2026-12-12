// Trusted Puzzle Bubble survival coordinator. No transport or client-authentication layer here.
import {BubbleField,BUBBLE_HZ} from './bubble-field.mjs';
import {B_STAGES,B_SKILLS} from '../../src/shared/bubble-rules.mjs';
import {SurvivalSession} from '../platform/survival.mjs';
import {CharacterSelection} from '../platform/character-selection.mjs';
export class BubbleSurvival{
 #session;#selection;#fields=new Map();#status=new Map();#seq=new Map();#ids;#stage;#seed;#now=0;#start=0;#tick=0;#classShield;#duration;
 constructor({roster,stage='std',seed=1,random=Math.random,classShield=true,...settings}={}){
  if(!B_STAGES.some(s=>s.id===stage)||!Number.isSafeInteger(seed)||typeof classShield!=='boolean')throw Error('invalid bubble survival settings');
  this.#session=new SurvivalSession({roster,...settings});this.#ids=roster.map(p=>p.id).sort();
  this.#stage=stage;this.#seed=seed;this.#classShield=classShield;this.#duration=this.#session.durationMs;
  this.#selection=new CharacterSelection({ids:this.#ids,eligible:Object.keys(B_SKILLS),random});
 }
 get round(){return this.#session.round;}get phase(){return this.#session.phase;}get now(){return this.#now;}get waiting(){return this.#selection.waiting;}
 choose(id,character){return this.#selection.choose(id,character);}
 prepareNextRound(){if(this.phase!=='finished')throw Error('round still active');this.#selection.reopen();}
 startRound(now=this.#now){
  if(!Number.isFinite(now)||now<this.#now||!['lobby','finished'].includes(this.phase)||!this.waiting||this.round>=100)throw Error('cannot start bubble round');
  const selected=this.#selection.lock();const seed=(this.#seed+Math.imul(this.round,0x9e3779b9))>>>0;
  this.#fields=new Map(this.#ids.map(id=>[id,new BubbleField({stage:this.#stage,seed,character:selected.get(id)})]));
  this.#status=new Map(this.#ids.map(id=>[id,'alive']));this.#seq=new Map(this.#ids.map(id=>[id,0]));this.#start=this.#now=now;this.#tick=0;
  return this.#session.startRound(now);
 }
 #shieldAllowed(){return this.#session.mode==='individual'||this.#classShield;}
 #shield(id){if(!this.#shieldAllowed()||this.#status.get(id)!=='alive')return;const key={round:this.round,id},n=this.#session.pendingCount(key);if(n){const blocked=this.#fields.get(id).blockRows(n);if(blocked)this.#session.cancelRows({...key,rows:blocked,kind:'shield'},this.#now);}}
 command(id,input){
  if(this.phase!=='playing'||!input||input.round!==this.round||!['alive','support'].includes(this.#status.get(id)))return false;
  const f=this.#fields.get(id);const ok=f.command(input,{allowShield:this.#shieldAllowed()&&this.#status.get(id)==='alive'});if(ok&&input.action==='skill')this.#shield(id);return ok;
 }
 #serial(id){const n=this.#seq.get(id);this.#seq.set(id,n+1);return n;}
 // Exactly one trusted fixed step. A server driver must supply steps, never client timestamps.
 step(){
  if(this.phase!=='playing')return false;
  this.#tick++;this.#now=Math.min(this.#start+this.#tick*1000/BUBBLE_HZ,this.#start+this.#duration);
  this.#session.advance(this.#now);if(this.phase!=='playing')return false;
  const outcomes=new Map(),losses=new Set();
  for(const id of this.#ids){const status=this.#status.get(id);if(status==='out')continue;const f=this.#fields.get(id),r=f.step();if(r?.settled)outcomes.set(id,r);if(status==='alive'&&f.lost)losses.add(id);}
  // All fields step first. Trusted completed outcomes are committed before batch elimination.
  for(const [id,r] of outcomes){
   const key={round:this.round,id};if(this.#status.get(id)==='support'){
    if(r.removed>=3)this.#session.support({...key,seq:this.#serial(id),removed:r.removed},this.#now);continue;
   }
   let rows=r.attack;
   if(rows&&this.#session.mode==='individual')rows-=this.#session.cancelRows({...key,rows,kind:'self-cancel'},this.#now);
   // Original all-clear bonus is separate from regular self-cancellation.
   const total=rows+(r.clear?2:0);if(total)this.#session.attack({...key,seq:this.#serial(id),rows:total,rocks:rows?r.rocks:0},this.#now);
  }
  // Every attack is emitted first; active character shield is a distinct cancellation reason.
  for(const id of this.#ids)this.#shield(id);
  for(const [id] of outcomes){if(this.#status.get(id)!=='alive'||losses.has(id))continue;const f=this.#fields.get(id);if(f.inFlight)throw Error('settle while in flight');const row=this.#session.takeRow({round:this.round,id},this.#now);if(row){if(!f.land(row.rocks))throw Error('ready row rejected');if(f.lost)losses.add(id);}}
  if(losses.size){this.#session.eliminate({round:this.round,ids:[...losses]},this.#now);const roster=this.#session.view(this.#ids[0],this.#now).players;for(const p of roster){this.#status.set(p.id,p.status);const f=this.#fields.get(p.id);if(p.status==='support'&&f.role==='alive')f.enterSupport();}}
  return this.phase==='playing';
 }
 view(id,{after=0,fieldAfter=0,batch=null}={}){
  const selection=this.#selection.view(id);
  if(this.phase==='lobby'||this.waiting)return {phase:'waiting',round:this.round+1,selection};
  return {...this.#session.view(id,this.#now,after,batch),selection,field:this.#fields.get(id).view(fieldAfter)};
 }
 scoreboard(){const s=this.#session.scoreboard();return {...s,players:s.players.map(p=>({...p,score:this.#fields.get(p.id)?.score??0}))};}
 history(){return this.#session.history();}
}

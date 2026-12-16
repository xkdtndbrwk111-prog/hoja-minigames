// Game-neutral, in-memory candidate session. Teacher owns admission/start; game adapter owns simulation.
import {AdmissionRoster} from './admission.mjs';
import {seriesSummary} from './battle-series.mjs';
export class MatchRoom{
 #admission;#factory;#engine=null;#prefs=new Map();#startAt=null;#nextTick=0;#revision=0;#lastNow=0;#lag=0;#ids=new Set();
 constructor({classes,capacity=150,game,nicknameCheck,scoped=false}){
  if(!game||typeof game.create!=='function'||!Number.isFinite(game.hz)||game.hz<=0||game.hz>240)throw Error('invalid game');
  this.#admission=new AdmissionRoster({classes,capacity,nicknameCheck,scoped});this.#factory=game;
 }
 get sessionId(){return this.#admission.sessionId;}get phase(){return this.#engine?.waiting?'waiting':this.#engine?.phase??'waiting';}get round(){return (this.#engine?.round??0)+(this.phase==='waiting'?1:0);}get lag(){return this.#lag;}
 invitations(){return this.#admission.classInvitations();}
 available(token){return this.#admission.available(token);}
 claim({entryToken,number,name}){const p=this.#admission.claim(entryToken,number,name);this.#admission.ready(p.playerToken);this.#ids.add(p.id);return {...p,sessionId:this.sessionId};}
 issueSeat(v){return this.#admission.issueSeat(v);}
 redeemSeat(v){const p=this.#admission.redeemSeat(v);if(!this.#ids.has(p.id)){this.#admission.ready(p.playerToken);this.#ids.add(p.id);}return {...p,sessionId:this.sessionId};}
 authenticate(token){return this.#admission.self(token);}
 roster(){return this.#admission.publicRoster();}
 teacherRoster(){return this.#admission.teacherRoster();}
 get startAt(){return this.#startAt;}
 get admissionOpen(){return this.#engine===null;}
 self({sessionId,playerToken}){if(sessionId!==this.sessionId)throw Error('stale session');return {...this.#admission.self(playerToken),sessionId};}
 correct({sessionId,playerToken,number,name}){if(sessionId!==this.sessionId||!this.admissionOpen)throw Error('admission closed or stale session');return {...this.#admission.correct(playerToken,number,name),sessionId};}
 release({sessionId,id}){if(sessionId!==this.sessionId||!this.admissionOpen)throw Error('admission closed or stale session');this.#admission.release(id);this.#ids.delete(id);this.#prefs.delete(id);return {released:true};}
 scoreboard(){if(this.phase==='waiting')return {round:this.round,phase:'waiting',remainingMs:this.#startAt===null?null:Math.max(0,this.#startAt-this.#lastNow),players:[]};return this.#engine?.scoreboard?.()??null;}
 history(){return this.#engine?.history?.()??[];}
 resetInput(id){if(!this.#ids.has(id))return false;return this.#engine?.resetInput?.(id)??false;}
 presence(id,online){if(!this.#ids.has(id)||typeof online!=='boolean')return false;return this.#engine?.presence?.(id,online)??false;}
 #clock(now){if(!Number.isFinite(now)||now<this.#lastNow)throw Error('clock regression');this.#lastNow=now;}
 prepare(now,delayMs){
  this.advance(now);if(!Number.isInteger(delayMs)||delayMs<0||delayMs>60000||this.#startAt!==null||this.phase==='playing')throw Error('invalid preparation');
  if(!this.#engine){const roster=this.roster();if(roster.length<2)throw Error('need two players');const engine=this.#factory.create(roster);this.#admission.lock();this.#engine=engine;for(const [id,c] of this.#prefs)this.#engine.choose(id,c);this.#prefs.clear();}
  else if(this.phase==='finished'){if(this.#factory.seriesRounds&&this.#engine.round>=this.#factory.seriesRounds)throw Error('series complete');this.#engine.prepareNextRound();}else throw Error('already preparing');
  this.#startAt=now+delayMs;this.advance(now);return {round:this.round,phase:this.phase,startAt:this.#startAt};
 }
 advance(now){
  this.#clock(now);const e=this.#engine;if(!e)return;
  if(this.#startAt!==null&&now>=this.#startAt){const at=this.#startAt;this.#startAt=null;e.startRound(at);this.#nextTick=at+1000/this.#factory.hz;}
  let n=0;const dt=1000/this.#factory.hz;
  while(e.phase==='playing'&&now+1e-7>=this.#nextTick&&n<240){e.step();this.#nextTick+=dt;n++;}
  this.#lag=e.phase==='playing'?Math.max(0,now-this.#nextTick):0;
 }
 choose(id,{round,character},now){
  this.advance(now);if(this.phase!=='waiting'||round!==this.round||!this.#factory.eligible?.length||!this.#ids.has(id))return false;
  if(character!=='random'&&!this.#factory.eligible.includes(character))return false;
  if(this.#engine)return this.#engine.choose(id,character);
  if(character==='random')this.#prefs.delete(id);else this.#prefs.set(id,character);return true;
 }
 command(id,input,now){this.advance(now);if(this.phase!=='playing'||this.#lag>100)return false;return this.#engine.command(id,input);}
 view(id,{after=0,fieldAfter=0,batch=null,online=null}={}){
  if(!this.#ids.has(id))throw Error('unknown seat');
  let v;if(this.#engine)v=this.#engine.view(id,{after,fieldAfter,batch});
  else v={round:1,phase:'waiting',...(this.#factory.eligible?.length?{selection:{waiting:true,eligible:[...this.#factory.eligible],choice:this.#prefs.get(id)??null,assigned:null}}:{})};
  return {...v,...(this.#factory.seriesRounds?{series:batch?(batch.series??=seriesSummary(this.history(),this.#factory.seriesRounds)):seriesSummary(this.history(),this.#factory.seriesRounds)}:{}),revision:++this.#revision,sessionId:this.sessionId,selfId:id,serverNow:this.#lastNow,startAt:this.#startAt,admissionOpen:this.admissionOpen,...(v.phase==='waiting'?{lobbyTotal:this.#admission.lobbyCapacity(id),players:batch?(batch.waitingRoster??=Object.freeze(this.roster().map(p=>Object.freeze(online?{...p,online:online.has(p.id)}:p)))):this.roster().map(p=>online?{...p,online:online.has(p.id)}:p)}: {})};
 }
}

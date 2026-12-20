// G5 test-only class adapter. NOT imported by host-entry or any deployed path.
// Uses the existing scoped admission and canonical simulation. No network,
// signed-control protocol, ledger, or persistence implementation here.
import {AdmissionRoster,CLASS_COLORS} from '../platform/admission.mjs';
import {HockeyMatch,HOCKEY_PROFILE} from './hockey-game.mjs';
import {createSim} from './hockey-canonical.generated.mjs';

const fail=message=>{throw Error(message)};
const human=p=>({id:p.id,classId:p.classId,number:p.number});
const safeLevel=l=>[1,2,3].includes(l);

// Create only in this isolated adapter, never carry a bot into AdmissionRoster.
// The original HockeyMatch is not edited. Its internal result is NOT persisted
// or passed to the current human-only native serializer for bot duels.
function createBotDuel(humanSeat,bot,level,seed){
  const match=new HockeyMatch({roster:[humanSeat,bot],stage:'basic',seed,bufferMs:25,profile:HOCKEY_PROFILE});
  match.startRound();
  // Recreate with exactly the original selected characters, profile, seed and
  // monotonic clock, but with an explicit existing solo CPU level. No copied physics.
  match.sim=createSim({seed,choices:match.characters,stage:'basic',aiLevel:level,device:HOCKEY_PROFILE.device,tabletH:HOCKEY_PROFILE.tabletH,clockNow:()=>match.nowMs()});
  match.sim.holdSeats();
  return match;
}
function projectBotResult(raw,seat,bot){
  if(!raw||!Array.isArray(raw.rows)||raw.rows.length!==2||raw.rows[0].id!==seat.id||raw.rows[0].number!==seat.number||raw.rows[0].classId!==seat.classId||raw.rows[1].id!==bot.id||'number' in bot||raw.rows[1].number!==undefined||raw.rows[1].classId!==undefined)fail('invalid mixed result identity');
  const h=raw.rows[0],b=raw.rows[1];
  if(raw.decision==='pending' ? raw.winnerId!==null||h.outcome!=='undecided'||b.outcome!=='undecided' : raw.decision!=='final'||!([seat.id,bot.id,null].includes(raw.winnerId)))fail('invalid mixed result outcome');
  // Probe-only schema, intentionally distinct from current signed result.
  return {schema:'g5-probe-v1',gameId:'air-hockey',decision:raw.decision,reason:raw.reason,winnerId:raw.winnerId,
    rows:[{...h,kind:'human'}],bot:{kind:'bot',id:bot.id,side:1,score:b.score,outcome:b.outcome,character:b.character},
    rewards:{hallOfFame:false,coins:false},eligibleForHumanRank:false};
}
export class G5HockeyClassProbe{
  #admission;#expected;#level;#pairs=[];#seats=new Map();#started=false;
  constructor({roster,botLevel}){
    if(!Array.isArray(roster)||![21,22].includes(roster.length)||roster.some(p=>!p||Object.keys(p).some(k=>k!=='number'&&k!=='name')))fail('invalid human roster');
    if(roster.length===21?!safeLevel(botLevel):botLevel!==undefined)fail('explicit existing CPU level required only for 21');
    this.#expected=roster.length;this.#level=botLevel;
    this.#admission=new AdmissionRoster({classes:[{id:'A',label:'1반',color:CLASS_COLORS[0],numbers:roster.map(p=>p.number),roster}],capacity:22,scoped:true});
  }
  issueHuman(number,now){return this.#admission.issueSeat({classId:'A',number,now,expiresAt:now+60000})}
  redeemHuman(ticket,now){
    const p=this.#admission.redeemSeat({...ticket,now});
    if(!this.#started)this.#admission.ready(p.playerToken);
    return p;
  }
  get sessionId(){return this.#admission.sessionId}
  authenticateHuman(token){return this.#admission.self(token)}
  joined(){return this.#admission.publicRoster()}
  start(){
    if(this.#started||this.joined().length!==this.#expected)fail('all registered humans required');
    const roster=this.#admission.lock().map(human);
    for(let i=0;i<roster.length;i+=2){
      const h=roster[i],peer=roster[i+1],seed=1234+i;
      const bot=peer?null:Object.freeze({id:'bot:'+this.#admission.sessionId,kind:'bot'});
      const match=peer?new HockeyMatch({roster:[h,peer],stage:'basic',seed,bufferMs:25,profile:HOCKEY_PROFILE}):createBotDuel(h,bot,this.#level,seed);
      if(peer)match.startRound();
      const pair={match,h,peer,bot};this.#pairs.push(pair);
      this.#seats.set(h.id,pair);if(peer)this.#seats.set(peer.id,pair);
    }
    this.#started=true;
    return {humans:roster.length,bots:this.#expected%2,duels:this.#pairs.length};
  }
  topology(){return this.#pairs.map(({h,peer,bot})=>({humanIds:[h.id,...(peer?[peer.id]:[])],botId:bot?.id??null}))}
  #assigned(token){
    const p=this.#admission.self(token),pair=this.#seats.get(p.id);
    if(!pair)fail('human not assigned');
    return {p,pair};
  }
  command(token,input){const {p,pair}=this.#assigned(token);return pair.match.command(p.id,input)}
  presence(token,online){const {p,pair}=this.#assigned(token);return pair.match.presence(p.id,online)}
  resetInput(token){const {p,pair}=this.#assigned(token);return pair.match.resetInput(p.id)}
  view(token){
    const {p,pair}=this.#assigned(token),view=pair.match.view(p.id);
    if(view.final&&pair.bot)view.final=projectBotResult(view.final,pair.h,pair.bot);
    return view;
  }
  step(){if(!this.#started)fail('not started');for(const {match} of this.#pairs)match.step()}
  // Only test driver can close a synthetic match; pending is never a win.
  stopForProbe(){for(const {match} of this.#pairs)match.forceEnd('teacher-stop')}
  results(){return this.#pairs.map(({match,h,bot})=>{const raw=match.history()[0];return raw&&bot?projectBotResult(raw,h,bot):raw??null})}
}

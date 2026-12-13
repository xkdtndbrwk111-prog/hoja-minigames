// Trusted, in-memory tournament coordinator foundation. No HTTP/WS exposure.
// Reuses class-scoped admission and the existing compact bracket. A transport
// must authorize all calls and persist the frozen roster/round bindings/results
// before this may be used on a field server. No score/physics authority here.
import {AdmissionRoster,CLASS_COLORS} from './admission.mjs';
import {planCrossClassTournament} from './classroom-tournament.mjs';

const clone=x=>JSON.parse(JSON.stringify(x));
const fail=s=>{throw Error(s);};
export function tournamentNickname(s){
 return /^[가-힣A-Za-z]+$/u.test(s)&&Array.from(s).reduce((n,c)=>n+(/[가-힣]/u.test(c)?2:1),0)<=8;
}
const only=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>keys.includes(k));
export class HockeyTournament {
 #roster;#classes;#frozen=null;#rounds=null;#bindings=new Map();#results=new Map();#sessions=new Set();#revision=0;
 constructor({classes}){
  if(!Array.isArray(classes)||!classes.length||classes.length>CLASS_COLORS.length)fail('invalid classes');
  this.#classes=classes.map((c,i)=>{
   if(!only(c,['id','label','capacity','roster'])||!Number.isInteger(c.capacity)||c.capacity<1||c.capacity>40)fail('invalid class configuration');
   const linked=Object.hasOwnProperty.call(c,'roster');
   if(linked&&(!Array.isArray(c.roster)||c.roster.length!==c.capacity))fail('invalid linked roster; no fallback');
   const numbers=linked?c.roster.map(p=>p?.number):Array.from({length:c.capacity},(_,j)=>j+1);
   return {id:c.id,label:c.label,color:CLASS_COLORS[i],numbers,...(linked?{roster:c.roster.map(p=>({number:p.number,name:p.name}))}:{})};
  });
  const total=this.#classes.reduce((n,c)=>n+c.numbers.length,0);
  if(total<2||total>40)fail('candidate tournament capacity 2–40');
  this.#roster=new AdmissionRoster({classes:this.#classes,capacity:total,nicknameCheck:tournamentNickname});
 }
 invitations(){return this.#roster.classInvitations();}
 invitation(entryToken){return this.#roster.available(entryToken);}
 join(entryToken,number,name){if(this.#frozen)fail('admission frozen');const p=this.#roster.claim(entryToken,number,name);this.#roster.ready(p.playerToken);this.#revision++;return {...p,sessionId:this.#roster.sessionId};}
 correct(playerToken,number,name){if(this.#frozen)fail('admission frozen');const p=this.#roster.correct(playerToken,number,name);this.#revision++;return p;}
 self(playerToken){return {...this.#roster.self(playerToken),sessionId:this.#roster.sessionId};}
 #identities(){return this.#frozen??this.#roster.teacherRoster().map(({id,classId,classLabel,color,number,name})=>({id,classId,classLabel,color,number,name}));}
 #project(){
  return {schema:1,sessionId:this.#roster.sessionId,revision:this.#revision,phase:!this.#rounds?'waiting':this.#rounds.at(-1)[0].winner?'finished':'tournament',players:clone(this.#identities()),rounds:this.#rounds?clone(this.#rounds):[],roundIndex:this.#activeRound(),champion:this.#rounds?.at(-1)?.[0]?.winner??null};
 }
 // PRIVATE authorized room participants only; not discovery or public endpoint.
 teacherView(){return this.#project();}
 studentView(playerToken){const p=this.#roster.self(playerToken);return {...this.#project(),selfId:p.id};}
 freeze(seed,expected){
  if(this.#frozen||!Number.isInteger(expected)||expected<2||expected>40)fail('invalid freeze');
  const players=this.#identities();
  if(players.length!==expected)fail('admitted count mismatch');
  const rounds=planCrossClassTournament(players,seed);
  this.#roster.lock();this.#frozen=players;this.#rounds=rounds;this.#revision++;
  return this.teacherView();
 }
 #activeRound(){return this.#rounds?this.#rounds.findIndex(r=>r.some(m=>!m.winner)):-1;}
 #advanceFeeds(){
  for(let r=0;r<this.#rounds.length;r++)for(const m of this.#rounds[r]){
   if(!m.fa||!m.fb)continue;
   const get=x=>x.id??this.#rounds[x.ref[0]][x.ref[1]].winner;
   m.a=get(m.fa);m.b=get(m.fb);
  }
 }
 // Trusted scheduler only. No student command path. Assign every duel of the
 // active round atomically; don't invent a bye win or re-draw after failure.
 bindRound(assignments){
  const r=this.#activeRound();
  if(r<0||!Array.isArray(assignments)||this.#rounds[r].length!==assignments.length||this.#rounds[r].some(m=>!m.a||!m.b||m.winner))fail('round unavailable');
  if([...this.#bindings.values()].some(b=>b.roundIndex===r))fail('round already bound');
  const slots=new Set(),sessions=new Set();
  for(const x of assignments){
   if(!only(x,['slot','sessionId'])||!Number.isInteger(x.slot)||x.slot<0||x.slot>=assignments.length||slots.has(x.slot)||typeof x.sessionId!=='string'||!/^[a-f0-9]{48}$/.test(x.sessionId)||x.sessionId===this.#roster.sessionId||this.#sessions.has(x.sessionId)||sessions.has(x.sessionId))fail('invalid duel assignment');
   slots.add(x.slot);sessions.add(x.sessionId);
  }
  for(const x of assignments){const m=this.#rounds[r][x.slot],binding={roundIndex:r,slot:x.slot,sessionId:x.sessionId,a:m.a,b:m.b};this.#bindings.set(x.sessionId,binding);this.#sessions.add(x.sessionId);}
  this.#revision++;return assignments.map(x=>({...this.#bindings.get(x.sessionId)}));
 }
 // CALLER MUST verify the immutable native result digest, exact session,
 // seat-ID mapping and result outcome BEFORE invoking. This method only
 // checks the resulting normalized trusted receipt and round binding.
 acceptVerifiedResult(receipt){
  if(!only(receipt,['sessionId','digest','winner','outcome'])||typeof receipt.sessionId!=='string'||typeof receipt.digest!=='string'||!/^[a-f0-9]{64}$/.test(receipt.digest)||!['win','draw','undecided'].includes(receipt.outcome))fail('invalid verified receipt');
  const b=this.#bindings.get(receipt.sessionId);if(!b)fail('unknown duel binding');
  const old=this.#results.get(receipt.sessionId);
  if(old){if(old.digest!==receipt.digest||old.winner!==receipt.winner||old.outcome!==receipt.outcome)fail('result conflict');return this.teacherView();}
  if(b.roundIndex!==this.#activeRound())fail('stale round');
  if(receipt.outcome==='win'?![b.a,b.b].includes(receipt.winner):receipt.winner!==null)fail('invalid winner');
  this.#results.set(receipt.sessionId,{...receipt});
  const m=this.#rounds[b.roundIndex][b.slot];
  if(receipt.outcome==='win'){m.winner=receipt.winner;this.#advanceFeeds();}
  else m.pendingOutcome=receipt.outcome; // No lottery, replay, bye or advancement invented.
  this.#revision++;return this.teacherView();
 }
}

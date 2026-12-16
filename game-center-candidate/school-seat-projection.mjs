// Server-side candidate only. Input is a trusted frozen school plan plus
// independently verified registration evidence, NOT student JSON.
// The host sees match-local contiguous numbers, not permanent IDs/classes.
// Does not reserve a room, authenticate a registration, debit or grant.
import {createHash} from 'node:crypto';
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(x);
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const fail=()=>{throw Error('SCHOOL_SEAT_DENIED')};
const check=x=>{if(!x)fail()};
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const key=(c,s)=>c+'|'+s;
const validName=x=>typeof x==='string'&&x.trim().length>0&&[...x].length<=64;
const num=x=>Number.isInteger(x)&&x>=1&&x<=150;
const clone=x=>JSON.parse(JSON.stringify(x));
const cmp=(a,b)=>a<b?-1:a>b?1:0;
export function freezeSchoolSeats(plan,evidence){
 check(plan?.operational===false&&id(plan.school)&&id(plan.matchId)&&['bubble','hockey'].includes(plan.gameId)&&Array.isArray(plan.allocations)&&plan.allocations.length>=2&&Array.isArray(evidence));
 check(Number.isSafeInteger(plan.warningAt)&&plan.warningAt>=0&&plan.stopAt===plan.warningAt+30000);
 const wanted=new Map(),classes=new Set();
 for(const a of plan.allocations){
  check(id(a.classId)&&!classes.has(a.classId)&&id(a.registrationRevision)&&Array.isArray(a.ids)&&a.ids.length>0&&a.ids.every(id)&&new Set(a.ids).size===a.ids.length);
  classes.add(a.classId);
  for(const studentId of a.ids)wanted.set(key(a.classId,studentId),{classId:a.classId,studentId,revision:a.registrationRevision});
 }
 check(wanted.size>=2&&wanted.size<=22&&evidence.length===wanted.size&&(plan.gameId!=='hockey'||wanted.size%2===0));
 const numbers=new Set(),rows=[],seen=new Set();
 for(const e of evidence){
  const k=key(e.classId,e.studentId),w=wanted.get(k),n=e.classId+'|'+e.number;
  check(w&&!seen.has(k)&&e.school===plan.school&&e.registrationRevision===w.revision&&hex(e.registrationProof)&&num(e.number)&&!numbers.has(n)&&validName(e.name));
  numbers.add(n);seen.add(k);rows.push({classId:e.classId,studentId:e.studentId,registrationRevision:e.registrationRevision,registrationProof:e.registrationProof,number:e.number,name:e.name});
 }
 rows.sort((a,b)=>cmp(a.classId,b.classId)||a.number-b.number);
 // Interleave classes to avoid same-class adjacent opening pairs when possible.
 const byClass=new Map();for(const row of rows){if(!byClass.has(row.classId))byClass.set(row.classId,[]);byClass.get(row.classId).push(row)}
 const ordered=[];
 while(byClass.size){
  const lists=[...byClass.entries()].sort((a,b)=>b[1].length-a[1].length||cmp(a[0],b[0]));
  const [c,q]=lists[0];ordered.push(q.shift());if(!q.length)byClass.delete(c);
  const other=lists.find(([k,v])=>k!==c&&v.length);
  if(other){ordered.push(other[1].shift());if(!other[1].length)byClass.delete(other[0]);}
 }
 const data={version:1,school:plan.school,matchId:plan.matchId,gameId:plan.gameId,warningAt:plan.warningAt,stopAt:plan.stopAt,seats:ordered.map((v,i)=>({...v,hostNumber:i+1}))};
 return {...data,digest:digest(data)};
}
function verified(m){
 check(m?.version===1&&hex(m.digest)&&Array.isArray(m.seats));
 const {digest:hash,...data}=m;check(digest(data)===hash);
 check(id(m.school)&&id(m.matchId)&&['bubble','hockey'].includes(m.gameId)&&m.seats.length>=2&&m.seats.length<=22&&new Set(m.seats.map(x=>key(x.classId,x.studentId))).size===m.seats.length);
 check(m.seats.every((x,i)=>x.hostNumber===i+1&&id(x.classId)&&id(x.studentId)&&num(x.number)&&validName(x.name)&&hex(x.registrationProof)&&id(x.registrationRevision)));
 return m;
}
export function schoolHostRoster(mapping){
 const m=verified(mapping);
 // Compatible shape for the current single-class individual host protocol.
 // Actual native host qualification and coordinator binding are still gates.
 return {mode:'individual',expected:m.seats.length,classes:[{label:'학교 친구',capacity:m.seats.length,roster:m.seats.map(x=>({number:x.hostNumber,name:x.name}))}]};
}
export function schoolSeatFor(mapping,principal){
 const m=verified(mapping);
 check(principal?.school===m.school);
 const x=m.seats.find(v=>v.classId===principal.classId&&v.studentId===principal.studentId);
 check(x&&x.registrationProof===principal.registrationProof&&x.registrationRevision===principal.registrationRevision);
 return {classId:'A',number:x.hostNumber,name:x.name};
}
export function schoolResultIdentity(mapping,rows){
 const m=verified(mapping);check(Array.isArray(rows)&&rows.length===m.seats.length);
 const seen=new Set(),out=[];
 for(const r of rows){
  check(r?.classId==='A'&&num(r.number)&&!seen.has(r.number));
  const x=m.seats[r.number-1];check(x&&x.hostNumber===r.number);
  if(r.name!==undefined)check(r.name===x.name);
  seen.add(r.number);
  // Result metrics are deliberately not accepted here; original signed
  // result digest/game-specific validation must happen before mapping.
  out.push({hostNumber:r.number,classId:x.classId,studentId:x.studentId,number:x.number});
 }
 return clone(out.sort((a,b)=>a.hostNumber-b.hostNumber));
}

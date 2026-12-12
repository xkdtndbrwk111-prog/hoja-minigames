// Common admission reference. One session, many class-scoped entry grants.
// Trusted controller owns this object. No network endpoints, persistent storage or production auth.
import {randomBytes} from 'node:crypto';
export const CLASS_COLORS=Object.freeze(['#3779ca','#c94b4b','#278965','#a37420','#8553ae','#af5b28','#197f91','#656b80']);
const token=()=>randomBytes(24).toString('hex');
const bad=m=>{throw Error(m);};
const validId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(s);
const labelOK=s=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=24&&!/\p{C}/u.test(s);
let segmenter;
function defaultNicknameCheck(s){segmenter??=new Intl.Segmenter('ko',{granularity:'grapheme'});return [...segmenter.segment(s)].length<=5&&/^[\p{L}\p{M}\p{N} ]+$/u.test(s);}
function nickname(raw,check){
 if(typeof raw!=='string'||raw.length>64)bad('invalid nickname');
 const s=raw.normalize('NFC').trim();
 if(!s||check(s)!==true)bad('invalid nickname');
 return s;
}
export class AdmissionRoster {
 #classes=new Map();#entry=new Map();#players=new Map();#keys=new Map();#occupied=new Map();#locked=false;#nicknameCheck;
 constructor({classes,capacity=150,nicknameCheck=defaultNicknameCheck}){
  if(typeof nicknameCheck!=='function')bad('invalid nickname policy');this.#nicknameCheck=nicknameCheck;
  if(!Number.isInteger(capacity)||capacity<2||capacity>150||!Array.isArray(classes)||classes.length<1||classes.length>CLASS_COLORS.length)bad('invalid roster');
  let total=0;const usedColors=new Set(),usedLabels=new Set();
  for(const c of classes){
   if(!c||!validId(c.id)||this.#classes.has(c.id)||!labelOK(c.label)||usedLabels.has(c.label)||!CLASS_COLORS.includes(c.color)||usedColors.has(c.color)||!Array.isArray(c.numbers)||!c.numbers.length||new Set(c.numbers).size!==c.numbers.length||c.numbers.some(n=>!Number.isInteger(n)||n<1||n>150))bad('invalid class');
   total+=c.numbers.length;usedColors.add(c.color);usedLabels.add(c.label);
   const t=token(),row={id:c.id,label:c.label,color:c.color,numbers:[...c.numbers].sort((a,b)=>a-b),entry:t};this.#classes.set(c.id,row);this.#entry.set(t,row);
  }
  if(total>capacity)bad('roster exceeds capacity');
  this.capacity=capacity;this.sessionId=token();
 }
 // Only trusted teacher-facing code may call this. Never include entry tokens in public observation.
 classInvitations(){return [...this.#classes.values()].map(c=>({classId:c.id,classLabel:c.label,color:c.color,entryToken:c.entry}));}
 #classFor(t){const c=this.#entry.get(t);if(!c)bad('invalid invitation');return c;}
 #slot(c,n){return c.id+':'+n;}
 available(entryToken){const c=this.#classFor(entryToken);return {sessionId:this.sessionId,classId:c.id,classLabel:c.label,color:c.color,closed:this.#locked,numbers:c.numbers.map(number=>({number,occupied:this.#occupied.has(this.#slot(c,number))}))};}
 claim(entryToken,number,rawName){
  const c=this.#classFor(entryToken);if(this.#locked)bad('admission closed');
  if(!c.numbers.includes(number))bad('invalid student number');const slot=this.#slot(c,number);
  if(this.#occupied.has(slot))bad('number occupied');
  const name=nickname(rawName,this.#nicknameCheck),id=token(),key=token(),p={id,key,classId:c.id,classLabel:c.label,color:c.color,number,name,ready:false};
  this.#players.set(id,p);this.#keys.set(key,p);this.#occupied.set(slot,id);
  return {...this.#public(p),name,playerToken:key};
 }
 #get(key){const p=this.#keys.get(key);if(!p)bad('unauthorized');return p;}
 #public(p){return {id:p.id,classId:p.classId,classLabel:p.classLabel,color:p.color,number:p.number,ready:p.ready};}
 self(key){const p=this.#get(key);return {...this.#public(p),name:p.name};}
 ready(key){if(this.#locked)bad('admission closed');const p=this.#get(key);p.ready=true;return this.self(key);}
 // Teacher/controller only; releasing a pre-start seat invalidates its old credential.
 release(id){if(this.#locked)bad('admission closed');const p=this.#players.get(id);if(!p)bad('unknown seat');this.#players.delete(id);this.#keys.delete(p.key);this.#occupied.delete(p.classId+':'+p.number);}
 lock(){if(this.#locked||this.#players.size<2||[...this.#players.values()].some(p=>!p.ready))bad('not ready');this.#locked=true;return this.publicRoster();}
 publicRoster(){return [...this.#players.values()].map(p=>this.#public(p)).sort((a,b)=>a.classId.localeCompare(b.classId)||a.number-b.number);}
 teacherRoster(){return this.publicRoster().map(p=>({...p,name:this.#players.get(p.id).name}));}
}

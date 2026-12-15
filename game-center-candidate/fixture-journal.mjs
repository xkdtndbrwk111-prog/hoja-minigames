// Isolated fixture-only persistent settlement journal. NOT a production coin authority.
// A single writer owns this store. External P5/board transactions are not performed here.
import {readFileSync,writeFileSync,openSync,closeSync,fsyncSync,renameSync,unlinkSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
const copy=x=>JSON.parse(JSON.stringify(x));
const check=(v,m)=>{if(!v)throw Error(m)};
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(x);
const amount=x=>Number.isSafeInteger(x)&&x>=0;
export function openFixtureJournal(dir,initial={}){
 mkdirSync(dir,{recursive:true,mode:0o700});
 const path=join(dir,'fixture-ledger.json');
 let state,poisoned=false;
 try{state=JSON.parse(readFileSync(path,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e;state={schema:1,balances:{...initial},transactions:{}}}
 function validate(s){
  check(s.schema===1&&s.balances&&s.transactions,'BAD_JOURNAL');
  for(const [k,v] of Object.entries(s.balances))check(id(k)&&amount(v),'BAD_BALANCE');
  for(const [k,t] of Object.entries(s.transactions))check(id(k)&&t.txId===k&&id(t.matchId)&&Object.hasOwn(s.balances,t.seat)&&amount(t.price)&&['charged','settled','refunded'].includes(t.status)&&((t.status==='charged'&&t.receipt===null)||(t.status!=='charged'&&t.receipt?.txId===k&&t.receipt?.status===t.status)),'BAD_TRANSACTION');
 }
 validate(state);
 function persist(next){
  validate(next);const tmp=join(dir,'.pending-'+randomUUID());
  try{const fd=openSync(tmp,'wx',0o600);try{writeFileSync(fd,JSON.stringify(next));fsyncSync(fd)}finally{closeSync(fd)}renameSync(tmp,path);const d=openSync(dir,'r');try{fsyncSync(d)}finally{closeSync(d)}}
  catch(e){poisoned=true;try{unlinkSync(tmp)}catch{}throw e}
 }
 function change(fn){check(!poisoned,'REOPEN_REQUIRED');const next=copy(state),out=fn(next);persist(next);state=next;return copy(out)}
 if(!Object.keys(state.transactions).length)persist(state);
 return Object.freeze({
  charge({txId,matchId,seat,price}){
   check(id(txId)&&id(matchId)&&id(seat)&&amount(price),'BAD_CHARGE');
   return change(s=>{const old=Object.hasOwn(s.transactions,txId)?s.transactions[txId]:null;if(old){check(old.matchId===matchId&&old.seat===seat&&old.price===price,'TX_CONFLICT');return old}
   check(Object.hasOwn(s.balances,seat)&&s.balances[seat]>=price,'INSUFFICIENT');
   check(!Object.values(s.transactions).some(t=>t.matchId===matchId&&t.seat===seat),'DUPLICATE_SEAT_MATCH');
   s.balances[seat]-=price;return s.transactions[txId]={txId,matchId,seat,price,status:'charged',receipt:null}})
  },
  finalize({txId,matchId,evidence}){
   check(id(txId)&&id(matchId)&&evidence&&id(evidence.evidenceId),'BAD_EVIDENCE');
   // Evidence is injected by the fixture authority, never a student browser.
   check(['normal','confirmed-failure','unconfirmed-expired'].includes(evidence.kind),'BAD_EVIDENCE');
   check(evidence.kind!=='unconfirmed-expired'||evidence.deadlinePassed===true,'PENDING');
   return change(s=>{const t=Object.hasOwn(s.transactions,txId)?s.transactions[txId]:null;check(t&&t.matchId===matchId,'UNKNOWN_TX');
    if(t.receipt)return t.receipt;const refund=evidence.kind!=='normal';if(refund)s.balances[t.seat]+=t.price;t.status=refund?'refunded':'settled';t.receipt={txId,matchId,status:t.status,evidenceId:evidence.evidenceId,balance:s.balances[t.seat]};return t.receipt})
  },
  pending(){check(!poisoned,'REOPEN_REQUIRED');return copy(Object.values(state.transactions).filter(t=>t.status==='charged'))},
  snapshot(){check(!poisoned,'REOPEN_REQUIRED');return copy(state)}
 });
}

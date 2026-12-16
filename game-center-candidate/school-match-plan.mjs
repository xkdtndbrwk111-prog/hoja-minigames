// Internal school-mode planning only. No HTTP, reservation, ledger mutation
// or grant. Each class retains its own authority, fee and transaction.
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,96}$/.test(x);
const ms=x=>Number.isSafeInteger(x)&&x>=0;
const fail=()=>{throw Error('SCHOOL_PLAN_DENIED')};
export function planSchoolMatch({school,matchId,gameId,capacity,now,members,permits}){
 if(!id(school)||!id(matchId)||!id(gameId)||!ms(now)||!Number.isInteger(capacity)||capacity<2||capacity>22||!Array.isArray(members)||members.length!==capacity||!Array.isArray(permits))fail();
 const keys=new Set(),groups=new Map();
 for(const m of members){if(m.school!==school||!id(m.classId)||!id(m.studentId)||!id(m.registrationRevision))fail();const key=m.classId+'|'+m.studentId;if(keys.has(key))fail();keys.add(key);if(!groups.has(m.classId))groups.set(m.classId,[]);groups.get(m.classId).push(m)}
 if(groups.size<2||permits.length!==groups.size)fail();
 const allocations=[];let warningAt=Infinity,stopAt=Infinity;
 for(const [classId,students] of groups){
  const list=permits.filter(p=>p.classId===classId);if(list.length!==1)fail();const p=list[0];
  if(p.school!==school||p.matchId!==matchId||p.gameId!==gameId||p.mode!=='friends'||p.available!==true||!id(p.boardId)||!id(p.policyRevision)||!id(p.registrationRevision)||!Number.isSafeInteger(p.epoch)||p.epoch<1||!ms(p.validUntil)||p.validUntil<=now||!ms(p.warningAt)||p.warningAt<=now||p.stopAt!==p.warningAt+30000||!Number.isSafeInteger(p.fee)||p.fee<0||!Array.isArray(p.students))fail();
  const expected=students.map(m=>m.studentId).sort(),actual=p.students.map(m=>m.studentId).sort();
  if(JSON.stringify(expected)!==JSON.stringify(actual)||students.some(m=>m.registrationRevision!==p.registrationRevision)||p.students.some(m=>m.consented!==true||!Number.isSafeInteger(m.balance)||m.balance<p.fee))fail();
  warningAt=Math.min(warningAt,p.warningAt);stopAt=Math.min(stopAt,p.stopAt);
  allocations.push({classId,boardId:p.boardId,epoch:p.epoch,policyRevision:p.policyRevision,registrationRevision:p.registrationRevision,ids:expected,fee:p.fee,validUntil:p.validUntil});
 }
 return {school,matchId,gameId,warningAt,stopAt,allocations:allocations.sort((a,b)=>a.classId.localeCompare(b.classId)),operational:false};
}
// Receipts are only evidence from an independently authenticated port.
// Partial/ambiguous outcomes cannot produce a start; no mutation performed.
export function schoolChargeBarrier(plan,receipts,now){
 if(!plan||!ms(now)||now>=plan.warningAt||plan.allocations.some(a=>now>=a.validUntil)||!Array.isArray(receipts))return 'blocked';
 const tx=new Set();let committed=0;
 for(const a of plan.allocations){
  const matches=receipts.filter(r=>r.classId===a.classId);
  if(matches.length!==1)continue;
  const r=matches[0];
  if(r.matchId!==plan.matchId||r.boardId!==a.boardId||r.epoch!==a.epoch||r.policyRevision!==a.policyRevision||r.registrationRevision!==a.registrationRevision||r.fee!==a.fee||JSON.stringify(r.ids)!==JSON.stringify(a.ids)||!id(r.txId)||tx.has(r.txId)||r.state!=='committed')continue;
  tx.add(r.txId);committed++;
 }
 if(committed===plan.allocations.length&&receipts.length===committed)return 'all-committed';
 return committed?'partial-reconcile':'blocked';
}

// Pure recovery plan. Inputs are already authenticated board observations.
// The caller persists the exact transaction IDs before dispatch. Never issue
// a second debit or infer not-charged from silence. A compensation command
// may be dispatched once; a lost reply becomes a read of that same tx.
export function planSchoolRecovery(plan,intents,observations,{aborted=false,now}={}){
 if(!plan||!ms(now)||!Array.isArray(intents)||!Array.isArray(observations)||intents.length!==plan.allocations.length||new Set(intents.map(i=>i.txId)).size!==intents.length)fail();
 const actions=[],txs=new Set(intents.map(i=>i.txId));if(observations.some(o=>!txs.has(o.txId))||new Set(observations.map(o=>o.txId)).size!==observations.length)fail();
 const stop=aborted||now>=plan.warningAt||plan.allocations.some(a=>now>=a.validUntil);
 let committed=0,terminal=0;
 for(const a of plan.allocations){
  const list=intents.filter(i=>i.classId===a.classId);if(list.length!==1)fail();const i=list[0];
  if(!id(i.txId)||i.matchId!==plan.matchId||i.boardId!==a.boardId||i.epoch!==a.epoch||i.fee!==a.fee||i.policyRevision!==a.policyRevision||i.registrationRevision!==a.registrationRevision||JSON.stringify(i.ids)!==JSON.stringify(a.ids)||typeof i.compensationDispatched!=='boolean')fail();
  const o=observations.find(x=>x.txId===i.txId);
  const action=kind=>actions.push({classId:a.classId,txId:i.txId,kind});
  if(!o){action('read-only');continue}
  if(o.classId!==a.classId||o.matchId!==plan.matchId||o.boardId!==a.boardId||o.epoch!==a.epoch||o.fee!==a.fee||o.policyRevision!==a.policyRevision||o.registrationRevision!==a.registrationRevision||JSON.stringify(o.ids)!==JSON.stringify(a.ids)||!['committed','not-charged','refunded','unknown'].includes(o.state))fail();
  if(o.state==='unknown'){action('read-only');continue}
  if(!id(o.receiptId))fail();
  if(o.state==='committed'){
   committed++;
   if(stop)action(i.compensationDispatched?'read-only':'request-compensation');
  }else{terminal++;if(!stop)action('hold')}
 }
 return {state:stop?(terminal===plan.allocations.length?'cancelled':'reconcile'):committed===plan.allocations.length?'all-committed':'blocked',actions,operational:false};
}

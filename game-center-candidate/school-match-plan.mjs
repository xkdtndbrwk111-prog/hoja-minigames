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
  allocations.push({classId,boardId:p.boardId,epoch:p.epoch,policyRevision:p.policyRevision,registrationRevision:p.registrationRevision,ids:expected,fee:p.fee});
 }
 return {school,matchId,gameId,warningAt,stopAt,allocations:allocations.sort((a,b)=>a.classId.localeCompare(b.classId)),operational:false};
}
// Receipts are only evidence from an independently authenticated port.
// Partial/ambiguous outcomes cannot produce a start; no mutation performed.
export function schoolChargeBarrier(plan,receipts,now){
 if(!plan||!ms(now)||now>=plan.warningAt||!Array.isArray(receipts))return 'blocked';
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

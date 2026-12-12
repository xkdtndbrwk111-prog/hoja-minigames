// Trusted completed survival records only. Ties stay ties.
export function seriesSummary(history,limit){
 if(![1,3,5].includes(limit)||!Array.isArray(history)||history.length>limit)throw Error('invalid series');
 const scores=new Map();let prior=null;
 for(let i=0;i<history.length;i++){const r=history[i];if(!r||r.round!==i+1||!Array.isArray(r.rows)||r.rows.length<2)throw Error('invalid round');const ids=new Set(r.rows.map(p=>p.id));if(ids.size!==r.rows.length||prior&&([...ids].some(id=>!prior.has(id))||ids.size!==prior.size))throw Error('roster drift');prior=ids;
 for(const p of r.rows){if(typeof p.id!=='string'||!['alive','out','support'].includes(p.status)||!Number.isInteger(p.number)||!Number.isSafeInteger(p.attacks)||p.attacks<0)throw Error('invalid result row');let v=scores.get(p.id);if(!v){v={id:p.id,number:p.number,wins:0,survived:0,attacks:0};scores.set(p.id,v);}v.wins+=Number(r.winner?.playerId===p.id);v.survived+=Number(p.status==='alive');v.attacks+=p.attacks;}
 }
 const rows=[...scores.values()].sort((a,b)=>b.wins-a.wins||b.survived-a.survived||a.number-b.number);let rank=0;rows.forEach((p,i)=>{if(i===0||p.wins!==rows[i-1].wins||p.survived!==rows[i-1].survived)rank=i+1;p.rank=rank;});return {limit,completed:history.length,finished:history.length===limit,rows};
}

// Isolated pairing foundation. Not wired into any live host or bracket.
// groupId = classId for class competition; teamId for intra-class team competition.
// Caller determines match count and advancement; no synthetic wins or bots.
export function planTeamPairs(entrants, matchCount, seed) {
  if(!Array.isArray(entrants)||entrants.length<2||entrants.length>150||!Number.isSafeInteger(matchCount)||matchCount<1||matchCount>Math.floor(entrants.length/2)||!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw Error('invalid round plan');
  if(entrants.some(p=>!p||typeof p.id!=='string'||!p.id||typeof p.groupId!=='string'||!p.groupId)||new Set(entrants.map(p=>p.id)).size!==entrants.length)throw Error('invalid entrant identity');
  const cmp=(a,b)=>a<b?-1:a>b?1:0;
  let state=seed>>>0;
  const next=()=>{state=(state+0x6D2B79F5)>>>0;let t=state;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
  const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(next()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
  const grouped=new Map();
  for(const p of [...entrants].sort((a,b)=>cmp(a.id,b.id))){if(!grouped.has(p.groupId))grouped.set(p.groupId,[]);grouped.get(p.groupId).push(p.id);}
  const buckets=shuffle([...grouped].sort((a,b)=>cmp(a[0],b[0]))).map(([groupId,ids],rank)=>({groupId,ids:shuffle(ids),rank}));
  const pairs=[];
  for(let i=0;i<matchCount;i++){
    buckets.sort((a,b)=>b.ids.length-a.ids.length||a.rank-b.rank);
    const a=buckets[0],b=buckets[1]?.ids.length?buckets[1]:a;
    const first=a.ids.pop(),second=b.ids.pop();
    pairs.push({a:first,b:second,sameGroup:a===b});
  }
  for(const p of pairs)if(next()<.5)[p.a,p.b]=[p.b,p.a];
  return {pairs:shuffle(pairs),unpaired:shuffle(buckets.flatMap(b=>b.ids))};
}

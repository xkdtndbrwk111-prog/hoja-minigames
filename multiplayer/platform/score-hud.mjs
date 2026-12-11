// Transport-neutral compact score projection. Score rank is NOT the official result tie-break.
export function scoreHud(rows,selfId,{limit=7,final=false}={}){
 const sorted=rows.filter(r=>typeof r.id==='string'&&Number.isFinite(r.score)).map(r=>({id:r.id,score:r.score,stale:!!r.stale,done:!!r.done,rank:Number.isInteger(r.rank)?r.rank:null,outcome:r.outcome??null})).sort((a,b)=>final?((a.rank??Infinity)-(b.rank??Infinity)||a.id.localeCompare(b.id)):b.score-a.score||a.id.localeCompare(b.id));
 if(!final)sorted.forEach((r,i)=>{r.rank=i&&r.score===sorted[i-1].score?sorted[i-1].rank:i+1;});
 const idx=sorted.findIndex(r=>r.id===selfId);if(idx<0)return null;
 const self=sorted[idx],cap=Math.max(3,Math.min(9,Math.floor(limit)||7)),chosen=new Set([0,idx]);
 for(let d=1;chosen.size<Math.min(cap,sorted.length)&&d<sorted.length;d++){if(idx-d>=0)chosen.add(idx-d);if(chosen.size<cap&&idx+d<sorted.length)chosen.add(idx+d);}
 return {schema:1,kind:'score',final,total:sorted.length,selfId,selfRank:self.rank,selfScore:self.score,rows:[...chosen].sort((a,b)=>a-b).map(i=>({...sorted[i],delta:sorted[i].score-self.score}))};
}
export function decorateScoreHud(hud,identities){if(!hud)return hud;return {...hud,rows:hud.rows.map(r=>{const p=identities.get(r.id);return p?{...r,classId:p.classId,classLabel:p.classLabel,color:p.color,number:p.number}:r;})};}

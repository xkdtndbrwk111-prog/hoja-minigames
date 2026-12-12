// No local start timer, ready gate, random draw or game authority.
export function selectionModel(view,cards){
 if(!view||!Number.isSafeInteger(view.round)||view.round<1||!view.selection||!Array.isArray(cards))return null;
 const s=view.selection;if(typeof s.waiting!=='boolean'||!Array.isArray(s.eligible)||!s.eligible.length||new Set(s.eligible).size!==s.eligible.length)return null;
 const byId=new Map(cards.map(c=>[c.id,c]));if(s.eligible.some(id=>!byId.has(id)))return null;
 if(s.choice!==null&&!s.eligible.includes(s.choice)||s.waiting&&s.assigned!==null||!s.waiting&&!s.eligible.includes(s.assigned))return null;
 return {round:view.round,waiting:view.phase==='waiting'&&s.waiting,choice:s.choice??'random',assigned:s.assigned,eligible:s.eligible.map(id=>byId.get(id))};
}

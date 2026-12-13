// Transport-neutral display contract. No game simulation or network calls.
export const HUD_TYPES=Object.freeze(['position-x','position-y','score','duel','notice','survival','coop']);
export const HUD_SIZES=Object.freeze(['compact','normal']);
export function validColor(c){return typeof c==='string'&&/^#[a-f0-9]{6}$/i.test(c)?c:null;}
export function playerLabel(p){return (p.classLabel?p.classLabel+' ':'')+String(p.number??p.id??'?')+'번';}
// Position is an explicitly supplied normalized coordinate in a game-specific common scope.
// Never synthesize position from arbitrary score or compare incompatible map sections.
export function positionModel(data){
 if(!data||typeof data.scope!=='string'||!data.scope||!Array.isArray(data.rows)||data.rows.length>150)return null;
 const byId=new Map();
 for(const p of data.rows){if(!p||typeof p.id!=='string'||p.scope!==data.scope||!Number.isFinite(p.position)||p.position<0||p.position>1)continue;byId.set(p.id,{id:p.id,number:p.number,classLabel:p.classLabel,color:validColor(p.color),position:p.position,value:Number.isSafeInteger(p.value)&&p.value>=0?p.value:null,done:!!p.done,stale:!!p.stale});}
 const rows=[...byId.values()].sort((a,b)=>a.position-b.position||a.id.localeCompare(b.id));if(!rows.length)return null;
 // Collision-safe clusters on a fixed normalized grid; self is the representative when clustered.
 const groups=new Map();for(const p of rows){const k=Math.min(9,Math.floor(p.position*10));if(!groups.has(k))groups.set(k,[]);groups.get(k).push(p);}
 return {scope:data.scope,selfId:data.selfId,unit:typeof data.unit==='string'?data.unit.slice(0,8):'',extent:Number.isSafeInteger(data.extent)&&data.extent>0?data.extent:null,groups:[...groups.values()].map(members=>{const representative=members.find(p=>p.id===data.selfId)||members[0];return {position:representative.position,representative,members};})};
}
export function duelModel(data){
 if(!data||!Array.isArray(data.players)||data.players.length!==2)return null;
 const players=data.players.map(p=>p&&typeof p.id==='string'&&Number.isFinite(p.score)?{id:p.id,number:p.number,name:typeof p.name==='string'&&p.name.trim()?p.name.trim():null,label:typeof p.label==='string'&&p.label.trim()?p.label.trim():null,classLabel:p.classLabel,color:validColor(p.color),score:p.score}:null);
 if(players.some(p=>!p)||players[0].id===players[1].id)return null;
 return {players,selfId:data.selfId,final:!!data.final};
}
// Game definitions select layout; match mode takes priority. Available types are data capabilities,
// not promises about every transport. Explicit fallback is for games without position data.
const POSITION=Object.freeze({flap:'position-x',jump:'position-y',stairs:'position-y',hoja15:'position-x'});
export function hudPolicy({game,mode,available=[]}){
 const has=t=>available.includes(t);
 if(mode==='coop')return has('coop')?['coop']:[];
 if(mode==='duel'||mode==='tournament')return [...(has('duel')?['duel']:[]),...(mode==='tournament'&&has('notice')?['notice']:[])];
 if(mode==='survival'||mode==='individual-survival'||mode==='class-survival'||(mode==='individual'||mode==='class'||mode==='team')&&has('survival'))return has('survival')?['survival']:[];
 if(mode==='race'||mode==='class'){
  const preferred=POSITION[game];return preferred&&has(preferred)?[preferred]:has('score')?['score']:[];
 }
 return [];
}

export function coopModel(d){
 if(!d||!['bakery','dance'].includes(d.game)||!Array.isArray(d.metrics)||!d.metrics.length||d.metrics.length>5)return null;
 const keys=new Set(),metrics=[];
 for(const v of d.metrics){if(!v||typeof v.key!=='string'||keys.has(v.key)||typeof v.label!=='string'||v.label.length>24||!Number.isSafeInteger(v.value)||v.value<0||v.value>1e9||typeof v.unit!=='string'||v.unit.length>8)return null;keys.add(v.key);metrics.push({key:v.key,label:v.label,value:v.value,unit:v.unit});}
 return {game:d.game,metrics,role:typeof d.role==='string'?d.role.slice(0,60):'',turn:typeof d.turn==='string'?d.turn.slice(0,60):'',final:d.final===true};
}

// Student lobby projection: own class only, no names or credentials.
export function lobbyModel(view,selfIdentity=null){
 if(view?.phase!=='waiting'||!Array.isArray(view.players)||view.players.length>150||typeof view.selfId!=='string')return null;
 const self=view.players.find(p=>p?.id===view.selfId);if(!self||typeof self.classId!=='string')return null;
 const ids=new Set(),numbers=new Set(),rows=[];
 for(const p of view.players){if(!p||p.classId!==self.classId)continue;if(typeof p.id!=='string'||!Number.isInteger(p.number)||p.number<1||p.number>150||ids.has(p.id)||numbers.has(p.number))return null;ids.add(p.id);numbers.add(p.number);const own=p.id===view.selfId,known=own&&selfIdentity?.id===p.id&&selfIdentity?.number===p.number?selfIdentity.name:null;const name=typeof known==='string'?known.normalize('NFC').trim():'';rows.push({number:p.number,own,online:typeof p.online==='boolean'?p.online:null,...(name&&name.length<=64&&!/[\p{C}]/u.test(name)?{name}:{})});}
 rows.sort((a,b)=>a.number-b.number);const total=Number.isInteger(view.lobbyTotal)&&view.lobbyTotal>=rows.length&&view.lobbyTotal<=150?view.lobbyTotal:null;
 return {rows,joined:rows.length,total,connected:rows.every(p=>p.online!==null)?rows.filter(p=>p.online).length:null};
}

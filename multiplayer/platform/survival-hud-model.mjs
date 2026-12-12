// Presentation-only projection of trusted survival snapshots; never calculates game outcomes.
import {validColor,playerLabel} from './hud-model.mjs';
const states=['alive','support','out'];
const positiveInt=n=>Number.isSafeInteger(n)&&n>0;
const order=(a,b)=>a.number-b.number||a.id.localeCompare(b.id);
export function survivalRoster(data){
 if(!data||!positiveInt(data.round)||!Array.isArray(data.players)||!data.players.length||data.players.length>150||!['playing','finished'].includes(data.phase))return null;
 const ids=new Set(),seats=new Set(),groups=new Map();let self=null;
 for(const p of data.players){
  if(!p||typeof p.id!=='string'||!p.id||ids.has(p.id)||typeof p.classId!=='string'||!p.classId||typeof p.classLabel!=='string'||!p.classLabel||!positiveInt(p.number)||p.number>150||!states.includes(p.status)||seats.has(p.classId+':'+p.number))return null;
  ids.add(p.id);seats.add(p.classId+':'+p.number);
  const color=validColor(p.color),row={id:p.id,classId:p.classId,classLabel:p.classLabel,number:p.number,color,status:p.status,active:p.status==='support'&&p.active===true};
  if(!groups.has(row.classId))groups.set(row.classId,{id:row.classId,label:row.classLabel,color,players:[],alive:0,support:0,out:0});
  const g=groups.get(row.classId);if(g.label!==row.classLabel||g.color!==color)return null;g.players.push(row);g[row.status]++;if(p.id===data.selfId)self=row;
 }
 if(!self)return null;
 const classes=[...groups.values()].sort((a,b)=>Number(b.id===self.classId)-Number(a.id===self.classId)||Number(b.alive>0)-Number(a.alive>0)||a.label.localeCompare(b.label,'ko',{numeric:true})||a.id.localeCompare(b.id));
 for(const g of classes)g.players.sort(order);
 const counts={alive:0,support:0,out:0,total:ids.size};for(const g of classes)for(const k of states)counts[k]+=g[k];
 return {round:data.round,phase:data.phase,self,classes,counts};
}
// Rows are fixed-size, bounded by the actual logical slot. No scrolling or hidden overflow roster.
export function survivalPlan(roster,{width,height,compact=false}={}){
 if(!roster||!Number.isFinite(width)||!Number.isFinite(height)||width<0||height<0)return null;
 const rowHeight=compact?24:28,headHeight=36,noticeHeight=height>=148?32:0;
 const available=Math.max(0,Math.floor((height-headHeight-noticeHeight)/rowHeight)),columns=Math.max(1,Math.floor((width-4)/(compact?27:31)));
 const groups=roster.classes,show=[];
 // Keep own class header and at least one marker row when possible, then other class headings.
 let headings=Math.min(groups.length,Math.max(0,available-1));
 if(!headings&&available)headings=1;
 let overflow=groups.length>headings;
 if(overflow&&headings>1)headings=Math.min(headings,Math.max(1,available-2));
 overflow=groups.length>headings;
 const overflowRow=overflow&&available-headings>=2?1:0;
 let spare=Math.max(0,available-headings-overflowRow);
 for(const g of groups.slice(0,headings))show.push({...g,markerRows:0});
 // First show own marker, then give each visible class a row before extra rows.
 for(const g of show){if(spare&&g.players.length){g.markerRows++;spare--;}}
 while(spare){let added=false;for(const g of show){if(spare&&g.markerRows*columns<g.players.length){g.markerRows++;spare--;added=true;}}if(!added)break;}
 for(const g of show){
  const ranked=[...g.players].sort((a,b)=>Number(b.id===roster.self.id)-Number(a.id===roster.self.id)||states.indexOf(a.status)-states.indexOf(b.status)||Number(b.active)-Number(a.active)||order(a,b));
  g.markers=ranked.slice(0,g.markerRows*columns).sort(order);g.hidden=g.players.length-g.markers.length;delete g.players;
 }
 return {rowHeight,headHeight,noticeHeight,columns,groups:show,omittedClasses:groups.length-show.length,overflowRow:!!overflowRow,insufficient:width<54||height<headHeight+2*rowHeight,counts:roster.counts,self:roster.self};
}
// Cursor is scoped to round. Initial/reconnect snapshot is baseline, not an animation replay.
export function survivalEvents(data,previous=null){
 const round=data.round,events=Array.isArray(data.events)?data.events.filter(e=>e?.round===round&&positiveInt(e.seq)).sort((a,b)=>a.seq-b.seq):[];
 const latest=Math.max(Number.isSafeInteger(data.eventSeq)?data.eventSeq:0,...events.map(e=>e.seq),0);
 if(!previous||round!==previous.round)return {cursor:{round,seq:latest},fresh:[]};
 let seq=previous.seq;const fresh=[];for(const e of events)if(e.seq>seq){fresh.push(e);seq=e.seq;}
 return {cursor:{round,seq:Math.max(seq,latest)},fresh};
}
export function survivalNotice(event,roster){
 if(!event||!roster)return null;const players=roster.classes.flatMap(g=>g.players),byId=id=>players.find(p=>p.id===id);
 if(event.type==='defense'&&(event.target===roster.self.id||event.helper===roster.self.id)&&positiveInt(event.attackId)){
  const p=byId(event.helper);if(!p)return null;
  return {text:playerLabel(p)+' 방어 성공!',color:p.color,type:'defense',attackId:event.attackId};
 }
 if(event.type==='round-end'){
  const p=byId(event.winner?.playerId),g=roster.classes.find(q=>q.id===event.winner?.classId);
  if(p)return {text:playerLabel(p)+' 승리!',color:p.color,type:'result'};
  if(g)return {text:g.label+' 승리!',color:g.color,type:'result'};
 }
 return null;
}

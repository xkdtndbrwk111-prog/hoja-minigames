// Presentation-only projection of trusted survival snapshots; never calculates game outcomes.
import {validColor,playerLabel} from './hud-model.mjs';
const states=['alive','support','out'];
const positiveInt=n=>Number.isSafeInteger(n)&&n>0;
const order=(a,b)=>Number(!!a.bot)-Number(!!b.bot)||(a.number??151)-(b.number??151)||a.id.localeCompare(b.id);
export function survivalRoster(data){
 if(!data||!positiveInt(data.round)||!Array.isArray(data.players)||!data.players.length||data.players.length>150||!['playing','finished'].includes(data.phase))return null;
 const ids=new Set(),seats=new Set(),groups=new Map(),team=data.mode==='team';let self=null;
 for(const p of data.players){
  if(!p||typeof p.id!=='string'||!p.id||ids.has(p.id)||typeof p.classId!=='string'||!p.classId||typeof p.classLabel!=='string'||!p.classLabel||!(team&&p.bot===true?p.number===null:positiveInt(p.number)&&p.number<=150)||!states.includes(p.status)||(!p.bot&&seats.has(p.classId+':'+p.number))||team&&!['blue','red'].includes(p.teamId)||!team&&p.bot===true)return null;
  ids.add(p.id);if(!p.bot)seats.add(p.classId+':'+p.number);
  const color=team?(p.teamId==='blue'?'#3779ca':'#c94b4b'):validColor(p.color),row={id:p.id,classId:p.classId,classLabel:p.classLabel,number:p.number,color,status:p.status,active:p.status==='support'&&p.active===true,...(team?{teamId:p.teamId,bot:p.bot===true}: {})};const groupId=team?p.teamId:p.classId,label=team?(p.teamId==='blue'?'파랑 팀':'빨강 팀'):row.classLabel;
  if(!groups.has(groupId))groups.set(groupId,{id:groupId,label,color,players:[],alive:0,support:0,out:0});
  const g=groups.get(groupId);if(g.label!==label||g.color!==color)return null;g.players.push(row);g[row.status]++;if(p.id===data.selfId)self=row;
 }
 if(!self)return null;
 const classes=[...groups.values()].sort((a,b)=>Number(b.id===(team?self.teamId:self.classId))-Number(a.id===(team?self.teamId:self.classId))||a.label.localeCompare(b.label,'ko',{numeric:true})||a.id.localeCompare(b.id));
 for(const g of classes)g.players.sort(order);
 const counts={alive:0,support:0,out:0,total:ids.size};for(const g of classes)for(const k of states)counts[k]+=g[k];
 return {round:data.round,phase:data.phase,self,classes,counts};
}
// Try largest readable markers first; only aggregate when no candidate fits all.
// Density depends on roster and logical slot dimensions, not alive count, to avoid size jumps on elimination.
function densityPlan(roster,{width,height,diameter,expanded=false}){
 const titleFont=expanded?Math.max(12,Math.min(32,Math.floor(width*.12),Math.floor(height*.045))):11,detailFont=expanded?Math.max(10,Math.min(24,Math.floor(width*.08),Math.floor(height*.032))):9;
 const rowHeight=diameter+4,headHeight=expanded?Math.max(36,titleFont+detailFont+12):36,noticeHeight=height>=148?32:0,classHeight=expanded?Math.max(18,detailFont+7):18;
 const space=Math.max(0,height-headHeight-noticeHeight),columns=Math.max(1,Math.floor((width-4)/(diameter+4)));
 const groups=roster.classes,show=[];
 // Keep own class and own marker, then admit as many other class headers as possible.
 let headings=Math.min(groups.length,Math.max(0,Math.floor((space-rowHeight)/classHeight)));
 if(!headings&&space>=classHeight)headings=1;
 let overflow=groups.length>headings;
 if(overflow&&headings>1&&space-headings*classHeight-rowHeight<classHeight)headings--;
 overflow=groups.length>headings;
 const overflowRow=overflow&&space-headings*classHeight-rowHeight>=classHeight?1:0;
 let spare=Math.max(0,Math.floor((space-headings*classHeight-overflowRow*classHeight)/rowHeight));
 for(const g of groups.slice(0,headings))show.push({...g,markerRows:0});
 for(const g of show){if(spare&&g.players.length){g.markerRows++;spare--;}}
 while(spare){let added=false;for(const g of show){if(spare&&g.markerRows*columns<g.players.length){g.markerRows++;spare--;added=true;}}if(!added)break;}
 for(const g of show){
  const ranked=[...g.players].sort((a,b)=>Number(b.id===roster.self.id)-Number(a.id===roster.self.id)||order(a,b));
  g.markers=ranked.slice(0,g.markerRows*columns).sort(order);g.hidden=g.players.length-g.markers.length;delete g.players;
 }
 const shown=show.reduce((n,g)=>n+g.markers.length,0);
 return {diameter,rowHeight,headHeight,classHeight,noticeHeight,...(expanded?{titleFont,detailFont}:{}),columns,groups:show,shown,hidden:roster.counts.total-shown,omittedClasses:groups.length-show.length,overflowRow:!!overflowRow,insufficient:width<54||height<headHeight+classHeight+rowHeight,counts:roster.counts,self:roster.self};
}
export function survivalPlan(roster,{width,height,compact=false,expanded=false}={}){
 if(!roster||!Number.isFinite(width)||!Number.isFinite(height)||width<0||height<0)return null;
 const threeDigits=roster.classes.some(g=>g.players.some(p=>p.number>=100));
 const max=Math.max(16,Math.min(expanded?120:100,Math.floor((width-4)/2)*2));
 const tiers=Array.from({length:Math.floor((max-16)/2)+1},(_,i)=>max-i*2).filter(d=>!threeDigits||d>=18);
 let best=null;
 for(const diameter of tiers){
  const p=densityPlan(roster,{width,height,diameter,expanded});
  if(p.hidden===0)return p;
  if(!best||p.shown>best.shown||p.shown===best.shown&&p.omittedClasses<best.omittedClasses)best=p;
 }
 return best;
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
  return {text:(p.bot?'BOT':p.name||p.number+'번')+' 방어 성공!',color:p.color,type:'defense',attackId:event.attackId};
 }
 if(event.type==='round-end'){
  const p=byId(event.winner?.playerId),g=roster.classes.find(q=>q.id===(event.winner?.teamId??event.winner?.classId));
  if(p)return {text:playerLabel(p)+' 승리!',color:p.color,type:'result'};
  if(g)return {text:g.label+' 승리!',color:g.color,type:'result'};
 }
 return null;
}

// Stable side assignment based only on classes, not current survival counts.
export function survivalSide(roster,side='all',{splitSingle=false}={}){if(!roster||side==='all')return roster;const classes=roster.classes,n=classes.length,cut=n===1?0:Math.floor(n/2);let chosen=side==='left'?classes.slice(0,cut):classes.slice(cut);
 // Bubble individual play can use both protected rails, without splitting team/class matches.
 if(splitSingle&&n===1&&classes[0].players.length>1){const g=classes[0],mid=Math.ceil(g.players.length/2),players=side==='left'?g.players.slice(0,mid):g.players.slice(mid);const counts={alive:0,support:0,out:0};for(const p of players)counts[p.status]++;chosen=[{...g,...counts,players}];}if(!chosen.length)return null;const counts={alive:0,support:0,out:0,total:0};for(const g of chosen){for(const k of states)counts[k]+=g[k];counts.total+=g.players.length;}return {...roster,classes:chosen,counts};}

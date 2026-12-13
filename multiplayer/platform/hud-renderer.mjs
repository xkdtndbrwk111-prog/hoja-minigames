import {HUD_TYPES,HUD_SIZES,validColor,playerLabel,positionModel,duelModel,coopModel} from './hud-model.mjs';
import {mountSurvivalHud} from './survival-hud-renderer.mjs';
const el=(tag,cls='',text='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;};
function accent(e,c){const color=validColor(c);if(color)e.style.setProperty('--class-color',color);}
function score(bar,d){
 if(!Array.isArray(d?.rows)||!d.rows.length)return false;
 const summary=el('span','score-summary',d.final?'최종 '+(d.selfRank?d.selfRank+'위':'미완료'):'점수 순위 '+d.selfRank+'/'+d.total),strip=el('div','score-strip');
 for(const p of d.rows.slice(0,9)){const chip=el('div','score-chip'+(p.id===d.selfId?' own':'')+(p.stale?' stale':''));accent(chip,p.color);
  chip.append(el('span','score-label',(p.rank?p.rank+'위 ':'')+playerLabel(p)+(p.id===d.selfId?' (나)':'')),el('strong','',p.score+'점'),el('small','',p.id===d.selfId?'내 점수':p.stale?'연결 대기':p.delta===0?'동점':(p.delta>0?'+':'')+p.delta));strip.append(chip);}
 bar.replaceChildren(summary,strip);
 const own=strip.querySelector('.own');if(own&&d.rows.length>4)strip.scrollLeft=Math.max(0,own.offsetLeft-strip.offsetLeft-strip.clientWidth/2+own.offsetWidth/2);
 return true;
}
function position(bar,d){const m=positionModel(d);if(!m)return false;const vertical=bar.dataset.kind==='position-y',track=el('div','hud-track');
 for(const q of m.groups){const p=q.representative,marker=el('span','hud-marker'+(p.id===m.selfId?' own':'')+(p.stale?' stale':'')+(p.done?' done':''),String(p.number??p.id)+(q.members.length>1?'+'+(q.members.length-1):''));accent(marker,p.color);marker.style.setProperty('--position',String(q.position*100)+'%');
  const label=q.members.map(v=>playerLabel(v)+(v.value!==null?' · '+v.value+m.unit:'')+(v.id===m.selfId?' (나)':'')+(v.done?' 종료':'')+(v.stale?' 연결 대기':'')).join(', ');marker.title=label;marker.setAttribute('aria-label',label);track.append(marker);}
 track.setAttribute('aria-label',vertical?'세로 진행 위치':'가로 진행 위치');bar.replaceChildren(track);if(m.extent!==null&&m.unit){const top=el('span','hud-axis-max',m.extent+m.unit),bottom=el('span','hud-axis-min','0'+m.unit);bar.append(top,bottom);}return true;
}
function duel(bar,d){const m=duelModel(d);if(!m)return false;
 const side=p=>{const e=el('span','hud-duel-side'+(p.id===m.selfId?' own':''));accent(e,p.color);const name=el('span','hud-duel-name'),full=p.name||p.label||playerLabel(p),short=Number.isInteger(p.number)?String(p.number)+'번':p.label||full;name.append(el('span','hud-duel-full',full),el('span','hud-duel-short',short));name.title=full;e.append(name,el('strong','hud-duel-points',String(p.score)));return e;};
 bar.replaceChildren(side(m.players[0]),el('span','hud-duel-sep',':'),side(m.players[1]));return true;
}
function notice(bar,d){if(!d?.progress)return false;const e=d.event,dot=el('span','notice-dot'),msg=el('span','hud-notice-text',e?playerLabel(e.winner)+' 승리!':d.round+'라운드 · '+d.progress.completed+'/'+d.progress.total+'경기 종료');accent(dot,e?.winner?.color);bar.replaceChildren(dot,msg);return true;}
function coop(bar,d){const m=coopModel(d);if(!m)return false;const group=el('div','hud-coop-metrics');for(const v of m.metrics){const row=el('div','hud-coop-metric');row.append(el('span','',v.label),el('strong','',v.value.toLocaleString('ko-KR')+v.unit));group.append(row);}bar.replaceChildren(el('strong','hud-coop-heading',m.final?'협동 결과':'우리 팀'),group);if(m.role)bar.append(el('span','hud-coop-role',m.role));if(m.turn)bar.append(el('span','hud-coop-turn',m.turn));return true;}
const renderers={'position-x':position,'position-y':position,score,duel,notice,coop};
const labels={'position-x':'가로 위치 HUD','position-y':'세로 위치 HUD',score:'상대 점수 HUD',duel:'일대일 점수판',notice:'토너먼트 경기 소식',survival:'학급별 생존자 HUD',coop:'협동 게임 공동 현황'};
export function mountHud(host,{kind,size='normal',placement='inside',side='all'}={}){
 if(!host||!HUD_TYPES.includes(kind)||!HUD_SIZES.includes(size)||!['inside','after','before'].includes(placement))throw Error('invalid HUD layout');
 const bar=el('section','hoja-hud hoja-hud-'+kind+(kind==='score'?' hoja-score-hud':kind==='notice'?' hoja-tournament-notice':''));bar.dataset.kind=kind;bar.dataset.size=size;bar.hidden=true;bar.setAttribute('aria-label',labels[kind]);if(kind==='notice')bar.setAttribute('aria-live','polite');
 if(placement==='inside')host.append(bar);else host.insertAdjacentElement(placement==='after'?'afterend':'beforebegin',bar);
 if(kind==='survival'){const view=mountSurvivalHud(bar,{side});return {element:bar,update(data){const visible=view.update(data);bar.hidden=!visible;if(visible)view.refresh();},destroy(){view.destroy();bar.remove();}};}
 let last=null,visible=false,destroyed=false;
 const resize=kind==='duel'&&typeof ResizeObserver!=='undefined'?new ResizeObserver(()=>{bar.dataset.narrow=String(host.clientWidth<380);}):null;if(resize){bar.dataset.narrow=String(host.clientWidth<380);resize.observe(host);}
 return {element:bar,update(data){if(destroyed)return;const sig=JSON.stringify(data??null);if(last===sig)return;last=sig;visible=renderers[kind](bar,data);bar.hidden=!visible;if(!visible)bar.replaceChildren();},destroy(){if(destroyed)return;destroyed=true;resize?.disconnect();bar.remove();}};
}

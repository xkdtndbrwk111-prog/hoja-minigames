import {survivalRoster,survivalPlan,survivalEvents,survivalNotice,survivalSide} from './survival-hud-model.mjs';
import {playerLabel} from './hud-model.mjs';
const make=(tag,cls,txt='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=txt;return e;};
const labelState={alive:'생존',support:'지원',out:'탈락'};
function accent(e,c){if(c)e.style.setProperty('--class-color',c);}
export function mountSurvivalHud(bar,{side='all'}={}){
 const body=make('div','survival-body'),fx=make('div','survival-fx');fx.setAttribute('aria-hidden','true');bar.append(body,fx);
 let data=null,cursor=null,roster=null,notice=null,timer=null,last='',round=null,asOf=-Infinity,destroyed=false;
 const markers=new Map();
 const clearNotice=()=>{if(timer!==null)clearTimeout(timer);timer=null;notice=null;};
 function flash(n){clearNotice();notice=n;timer=setTimeout(()=>{timer=null;notice=null;render();},2500);}
 function drop(id){
  const marker=markers.get(id);if(!marker||marker.dataset.status!=='alive'||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
  if(fx.childElementCount>=8)fx.firstElementChild.remove();
  let x=0,y=0,e=marker;while(e&&e!==bar){x+=e.offsetLeft;y+=e.offsetTop;e=e.offsetParent;}if(e!==bar)return;
  const ghost=marker.cloneNode(true);ghost.classList.add('survival-fall');ghost.style.left=x+'px';ghost.style.top=y+'px';ghost.style.fontSize=getComputedStyle(marker).fontSize;ghost.style.width=marker.offsetWidth+'px';ghost.style.height=marker.offsetHeight+'px';ghost.addEventListener('animationend',()=>ghost.remove(),{once:true});fx.append(ghost);
 }
 function render(){
  if(destroyed||!roster)return;
  const width=bar.clientWidth,height=bar.clientHeight,compact=bar.dataset.size==='compact'||width<120;
  const expanded=!!bar.closest('.bubble-match');const plan=survivalPlan(roster,{width,height,compact,expanded});if(!plan)return;
  const sig=JSON.stringify([plan,notice]);if(last===sig)return;last=sig;bar.dataset.insufficient=String(plan.insufficient);
  bar.dataset.diameter=String(plan.diameter);bar.style.setProperty('--survival-diameter',plan.diameter+'px');bar.style.setProperty('--survival-font',Math.max(10,Math.floor(plan.diameter*.57))+'px');bar.style.setProperty('--survival-class-row',plan.classHeight+'px');bar.style.setProperty('--survival-row',plan.rowHeight+'px');bar.style.setProperty('--survival-cols',String(plan.columns));if(expanded){bar.style.setProperty('--survival-head-row',plan.headHeight+'px');bar.style.setProperty('--survival-head-font',plan.titleFont+'px');bar.style.setProperty('--survival-detail-font',plan.detailFont+'px');}
  markers.clear();
  const head=make('div','survival-summary');head.append(make('strong','','생존 '+plan.counts.alive+'/'+plan.counts.total),make('span','','지원 '+plan.counts.support+' · 탈락 '+plan.counts.out));head.title=head.textContent;
  const parts=[head];
  for(const g of plan.groups){
   const title=make('div','survival-class');accent(title,g.color);title.append(make('strong','',g.label),make('span','',g.alive+'/'+(g.alive+g.support+g.out)));title.title=g.label+' 생존 '+g.alive+' · 지원 '+g.support+' · 탈락 '+g.out+(g.hidden?' · '+g.hidden+'명 번호 생략':'');title.setAttribute('aria-label',title.title);parts.push(title);
   if(g.markerRows){
    const grid=make('div','survival-markers');grid.style.height=(g.markerRows*plan.rowHeight)+'px';
    for(const p of g.markers){
     const m=make('span','survival-marker'+(p.id===plan.self.id?' own':'')+(p.active?' active':''),p.bot?'BOT':String(p.number));if(p.bot)m.style.fontSize=Math.max(9,Math.floor(plan.diameter*.27))+'px';accent(m,p.color);m.dataset.status=p.status;m.dataset.playerId=p.id;
     if(p.status!=='alive')m.append(make('small','survival-state',p.status==='support'?'＋':'×'));
     m.title=(p.bot?'BOT':playerLabel(p))+(p.id===plan.self.id?' (본인)':'')+' '+labelState[p.status]+(p.active?' 활동 중':'');m.setAttribute('aria-label',m.title);grid.append(m);markers.set(p.id,m);
    }parts.push(grid);
   }
  }
  if(plan.overflowRow)parts.push(make('div','survival-omitted','외 '+plan.omittedClasses+'개 반'));
  else if(plan.omittedClasses){head.title+=' · 외 '+plan.omittedClasses+'개 반';head.setAttribute('aria-label',head.title);head.append(make('small','survival-extra','외 '+plan.omittedClasses+'개 반'));}
  if(plan.noticeHeight){const n=make('div','survival-notice',notice?.text??'');n.setAttribute('aria-live','polite');if(notice)accent(n,notice.color);parts.push(n);}
  body.replaceChildren(...parts);
 }
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(render):null;observer?.observe(bar);
 return {update(next){
  if(destroyed)return false;const full=survivalRoster(next),bubble=bar.closest('.bubble-match'),splitSingle=!!bubble&&next.mode==='individual'&&!bubble.querySelector('.hoja-game-slot-left')?.hidden&&!bubble.querySelector('.hoja-game-slot-right')?.hidden,r=survivalSide(full,side,{splitSingle});if(!r){data=null;roster=null;cursor=null;round=null;asOf=-Infinity;clearNotice();last='';body.replaceChildren();fx.replaceChildren();markers.clear();return false;}
  const t=Number.isFinite(next.asOf)?next.asOf:null;
  if(round!==null&&(r.round<round||r.round===round&&t!==null&&(t<asOf||t===asOf&&Number.isSafeInteger(next.eventSeq)&&next.eventSeq<cursor.seq)))return true;
  if(round!==r.round){clearNotice();fx.replaceChildren();last='';asOf=-Infinity;}
  const delta=survivalEvents(next,cursor);cursor=delta.cursor;round=r.round;if(t!==null)asOf=t;
  for(const e of delta.fresh){if(e.type==='eliminate')drop(e.id);const n=survivalNotice(e,full);if(n&&(n.type!=='defense'||r.classes.some(g=>g.players.some(p=>p.id===e.helper))))flash(n);}
  data=next;roster=r;render();return true;
 },refresh:render,destroy(){destroyed=true;observer?.disconnect();clearNotice();markers.clear();fx.replaceChildren();}};
}

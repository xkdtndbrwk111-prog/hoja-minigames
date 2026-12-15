const el=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;n.className=cls;return n;};
const spec=(kind,slot,key)=>({kind,slot,project:v=>v[key]});
const roleLabels={prep:'반죽',mold:'굽기',throw:'정리',pack:'포장',dismiss:'쫓아내기',pay:'계산'};
const fills=['팥','슈크림','초코'];
// Source-aligned keyboard actions. No client-side scoring or timing authority.
export function extraKey(game,code,view){
 if(game==='stairs'){if(['KeyA','ArrowLeft'].includes(code))return {value:'turn'};if(['KeyD','ArrowRight'].includes(code))return {value:'forward'};}
 if(game==='dance'&&['Space','Enter','KeyA','KeyL'].includes(code)){return view?.state?.event?.owner===view?.side&&view?.state?.event?{type:'tap',event:view.state.next}:null;}
 return null;
}
export function handlesExtraKey(game,code){return game==='stairs'?['KeyA','ArrowLeft','KeyD','ArrowRight'].includes(code):game==='dance'?['Space','Enter','KeyA','KeyL'].includes(code):false;}
export function adapterFor(game){
 const vertical=game==='stairs';
 return {layout:vertical?{axis:'vertical',gameWidth:360,gameHeight:640,slots:{right:{min:55,ideal:90,required:true},left:{min:65,ideal:120}}}:{axis:'both',gameWidth:640,gameHeight:580,slots:{right:{min:104,ideal:200,required:true}}},huds:vertical?[spec('position-y','right','position')]:[spec('coop','right','coop')],
 mount({shell,command}){
  shell.root.classList.add('classroom-probe');const main=el('section','','probe-game'),heading=el('h2'),info=el('p'),field=el('div','','probe-field'),controls=el('div','','probe-controls');main.append(heading,info,field,controls);shell.game.append(main);
  let last='',view=null,busy=false,connected=false,seq=-1,destroyed=false;
  const buttons=new Map();let used=new Set();
  const available=()=>!destroyed&&!busy&&connected&&view?.phase==='playing'&&!document.hidden;
  async function submit(action){if(!available()||!action)return;const button=buttons.get(JSON.stringify(action));if(!button||button.disabled||!used.has(JSON.stringify(action)))return;busy=true;const n=++seq;for(const x of main.querySelectorAll('button'))x.disabled=true;try{await command({seq:n,action});}finally{busy=false;last='';if(!destroyed)paint();}}
  function keydown(e){if(destroyed||!main.isConnected||e.ctrlKey||e.altKey||e.metaKey||e.isComposing||!handlesExtraKey(game,e.code))return;const focus=document.activeElement;if(focus!==document.body&&focus!==document.documentElement&&!main.contains(focus))return;if(focus?.matches?.('input,textarea,select,[contenteditable=true]'))return;e.preventDefault();if(!e.repeat&&available())void submit(extraKey(game,e.code,view));}
  if(game==='stairs'||game==='dance')window.addEventListener('keydown',keydown);
  function b(label,action,disabled=false){const key=JSON.stringify(action);used.add(key);let button=buttons.get(key);if(!button){button=el('button',label);button.type='button';buttons.set(key,button);}button.textContent=label;button.disabled=disabled||busy||!connected||view.phase!=='playing';button.onclick=()=>submit(action);return button;}
  function paint(){if(!view)return;const s=view.state;if(!s)return;const structural=vertical?{...s,now:undefined,leaders:undefined}:game==='bakery'?{...s,tick:undefined,time:undefined,molds:s.molds.map((m,i)=>i),prep:undefined,tickets:s.tickets.map(({patience,maxP,...t})=>t),packing:s.packing?{ticket:s.packing.ticket}:null,rush:undefined}: {...s,time:undefined};const sig=JSON.stringify([view.phase,view.ack,structural,connected,busy]);
   if(view.phase==='playing'){if(vertical)info.textContent=s.score+'층 · '+Math.max(0,Math.ceil((s.endAt-s.now)/1000))+'초';else if(game==='bakery')info.textContent='남은 시간 '+Math.max(0,Math.ceil(120-s.time))+'초 · '+s.roles[view.side].map(k=>roleLabels[k]).join(' / ');else {const e=s.event;const beat=field.querySelector('.probe-beat');if(beat)beat.textContent=e?Math.max(0,e.at-s.time).toFixed(2)+'초':'마무리 중';}}if(sig===last)return;last=sig;seq=Math.max(seq,view.ack??-1);
   heading.textContent=vertical?'무한의 계단':game==='bakery'?'붕어빵 가게':'댄스 게임';field.replaceChildren();controls.replaceChildren();used=new Set();
   if(view.phase==='finished'){info.textContent='경기 종료';field.append(el('strong',vertical?'내 기록 '+s.score+'층':game==='bakery'?'공동 매출 '+s.earned+'원':'공동 점수 '+s.score+'점'));return;}
   if(vertical){info.textContent=s.score+'층 · '+Math.max(0,Math.ceil((s.endAt-s.now)/1000))+'초';for(let i=s.path.length-1;i>=0;i--)field.append(el('div',s.path[i]===1?'→':'←','probe-step'));controls.append(b('직진',{value:'forward'},s.stunned||s.done||s.locked),b('방향 전환',{value:'turn'},s.stunned||s.done||s.locked));controls.append(el('small','키보드: A / ← 방향 전환 · D / → 직진'));}
   else if(game==='bakery'){const role=s.roles[view.side];info.textContent='남은 시간 '+Math.max(0,Math.ceil(120-s.time))+'초 · '+role.map(k=>roleLabels[k]).join(' / ');field.append(el('p','반죽 '+s.raw.length+' · 익힌 빵 '+s.cooked.length+' · 대기 '+s.tickets.length));for(const ticket of s.tickets){const row=el('div','#'+ticket.id+' · '+ticket.total+'개','probe-order');if(role.includes('pack'))row.append(b('포장',{type:'pack',ticket:ticket.id},ticket.packed));if(role.includes('dismiss'))row.append(b('쫓아내기',{type:'dismiss',ticket:ticket.id}));field.append(row);}if(role.includes('prep'))fills.forEach((f,i)=>controls.append(b(f+' 반죽',{type:'prep',fill:i})));if(role.includes('mold'))s.molds.forEach((_,i)=>controls.append(b((i+1)+'번 틀',{type:'mold',index:i})));if(role.includes('throw'))fills.forEach((f,i)=>controls.append(b(f+' 정리',{type:'throw',fill:i})));if(role.includes('pay'))for(const bag of s.bags){const row=el('div','받은 돈 '+bag.paid+'원 · 가격 '+bag.due+'원','probe-order');for(const v of bag.opts)row.append(b(v+'원',{type:'pay',ticket:bag.ticket,value:v}));field.append(row);}if(s.offer&&view.side===s.offerSlot)controls.append(b('업그레이드',{type:'upgrade',id:s.offer.id,slot:view.side}));}
   else {const e=s.event;info.textContent=s.next+'/'+s.total+' · '+(e?.owner===view.side?'내 차례':'친구 차례');field.append(el('strong',e?Math.max(0,e.at-s.time).toFixed(2)+'초':'마무리 중','probe-beat'));controls.append(b('박자 누르기',{type:'tap',event:s.next},!e||e.owner!==view.side),el('small','키보드: 스페이스 / Enter / A / L'));}
   for(const k of buttons.keys())if(!used.has(k))buttons.delete(k);
  }
  return {update(v){view=v;paint();},connectionChanged(v){connected=v==='connected';last='';paint();},releaseInputs(){},destroy(){destroyed=true;window.removeEventListener('keydown',keydown);main.remove();}};
 }};
}

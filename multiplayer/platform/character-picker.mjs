import {selectionModel} from './character-picker-model.mjs';
const el=(tag,cls='',text='')=>{const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;};
export function mountCharacterPicker(host,{cards,submitChoice}={}){
 if(!host||!Array.isArray(cards)||typeof submitChoice!=='function')throw Error('invalid picker');
 const root=el('section','hoja-character-picker'),head=el('header','picker-head'),heading=el('h2','','캐릭터 선택'),status=el('p','picker-status'),hero=el('div','picker-hero'),heroArt=el('div','picker-hero-art'),heroDetails=el('div','picker-hero-details'),heroName=el('strong','picker-hero-name'),heroSkill=el('p','picker-hero-skill'),heroDesc=el('p','picker-hero-desc'),grid=el('div','picker-grid'),foot=el('p','picker-foot','선택하지 않으면 경기 시작 시 랜덤 배정됩니다.');
 status.setAttribute('aria-live','polite');head.append(heading,status);heroDetails.append(heroName,heroSkill,heroDesc);hero.append(heroArt,heroDetails);root.append(head,hero,grid,foot);root.hidden=true;host.append(root);
 let current=null,desired=null,inFlight=null,epoch=0,destroyed=false,signature='',heroKey='',buttons=new Map(),error=false;
 function paint(){
  if(!current||!current.waiting){root.hidden=true;return;}root.hidden=false;
  heading.textContent=current.round+'라운드 · 캐릭터 선택';
  const key=JSON.stringify(current.eligible);if(key!==signature){signature=key;buttons.clear();grid.replaceChildren();
   const add=c=>{const b=el('button','picker-card');b.type='button';b.dataset.character=c.id;
    if(c.color)b.style.setProperty('--picker-accent',c.color);
    if(c.portrait){const im=el('img','picker-portrait');im.src=c.portrait;im.alt='';im.draggable=false;b.append(im);}else b.append(el('span','picker-random-icon','?'));
    b.append(el('strong','picker-name',c.name));b.title=c.skill+' · '+c.description;b.onclick=()=>choose(c.id);grid.append(b);buttons.set(c.id,b);
   };
   grid.style.setProperty('--picker-count',String(current.eligible.length+1));for(const c of current.eligible)add(c);add({id:'random',name:'랜덤',skill:'자동 배정',description:'경기 시작 시 무작위 선택'});
  }
  const shown=desired??current.choice;
  const card=current.eligible.find(c=>c.id===shown);if(heroKey!==shown){heroKey=shown;heroArt.replaceChildren();if(card){const img=el('img','picker-hero-portrait');img.src=card.portrait;img.alt=card.name;img.draggable=false;heroArt.append(img);}else heroArt.append(el('span','picker-hero-random','?'));heroName.textContent=card?.name??'랜덤';heroSkill.textContent=card?.skill??'자동 배정';heroDesc.textContent=card?.description??'경기 시작 시 캐릭터가 무작위로 배정됩니다.';hero.style.setProperty('--picker-accent',card?.color??'#b29a65');}
  for(const [id,b] of buttons){b.setAttribute('aria-pressed',String(id===shown));b.classList.toggle('selected',id===shown);b.classList.toggle('pending',id===shown&&desired!==null);}
  const name=current.eligible.find(c=>c.id===current.choice)?.name??'랜덤';
  status.textContent=error?'선택을 반영하지 못했어요. 다시 선택할 수 있어요.':desired!==null?'선택 반영 중…':'현재 선택: '+name+' · 경기 시작 대기 중';
 }
 function choose(id){if(destroyed||!current?.waiting||!buttons.has(id))return;error=false;desired=id;paint();flush();}
 function flush(){
  if(destroyed||!current?.waiting||inFlight||desired===null)return;
  const id=desired,round=current.round,token=epoch;inFlight={id,token};
  // Serialized requests prevent an older click overtaking a newer click. Server still owns start.
  Promise.resolve().then(()=>{if(destroyed||epoch!==token||!current?.waiting)return null;return submitChoice({round,character:id});}).then(view=>{
   if(destroyed||epoch!==token)return;
   const next=selectionModel(view,cards);
   if(next&&next.round===round){current=next;if(!next.waiting){desired=null;epoch++;inFlight=null;paint();return;}if(desired===id){error=next.choice!==id;desired=null;}}
   else if(desired===id){desired=null;error=true;}
  },()=>{if(!destroyed&&epoch===token&&desired===id){desired=null;error=true;}}).finally(()=>{
   if(destroyed||epoch!==token)return;inFlight=null;paint();flush();
  });
 }
 return {element:root,update(view){
  if(destroyed)return;const next=selectionModel(view,cards);
  if(!next){current=null;desired=null;inFlight=null;epoch++;paint();return;}
  if(current&&(next.round<current.round||next.round===current.round&&!current.waiting&&next.waiting))return;
  if(!current||next.round!==current.round||!next.waiting){epoch++;desired=null;inFlight=null;error=false;}
  current=next;paint();
 },destroy(){destroyed=true;epoch++;root.remove();}};
}

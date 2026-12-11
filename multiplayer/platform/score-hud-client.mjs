// Single row; no movement coordinates or full roster transfer required.
export function mountScoreHud(host){
 const bar=document.createElement('section');bar.className='hoja-score-hud';bar.hidden=true;bar.setAttribute('aria-label','상대 점수 HUD');host.insertAdjacentElement('afterend',bar);let last='';
 return function update(data){
  if(!data?.rows?.length){bar.hidden=true;last='';return;}const sig=JSON.stringify(data);if(sig===last)return;last=sig;bar.hidden=false;const own=data.rows.find(x=>x.id===data.selfId);
  const summary=document.createElement('span');summary.className='score-summary';summary.textContent=data.final?'최종 '+(data.selfRank?data.selfRank+'위':'미완료'):'점수 순위 '+data.selfRank+'/'+data.total;
  const strip=document.createElement('div');strip.className='score-strip';
  for(const row of data.rows){const chip=document.createElement('div');chip.className='score-chip'+(row.id===data.selfId?' own':'')+(row.stale?' stale':'');if(/^#[0-9a-f]{6}$/i.test(row.color||''))chip.style.setProperty('--class-color',row.color);
   const label=document.createElement('span');label.className='score-label';label.textContent=(row.rank?row.rank+'위 ':'')+(row.classLabel?row.classLabel+' ':'')+(row.number??row.id)+'번'+(row.id===data.selfId?' (나)':'');
   const points=document.createElement('strong');points.textContent=row.score+'점';const delta=document.createElement('small');delta.textContent=row.id===data.selfId?'내 점수':row.stale?'연결 대기':row.delta===0?'동점':(row.delta>0?'+':'')+row.delta;
   chip.append(label,points,delta);strip.append(chip);}
  bar.replaceChildren(summary,strip);if(own&&data.rows.length>4){const chip=strip.querySelector('.own');if(chip)strip.scrollLeft=Math.max(0,chip.offsetLeft-strip.offsetLeft-strip.clientWidth/2+chip.offsetWidth/2);}
 };
}

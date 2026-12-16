// Reuse the original V0.5 shell. All mutations go through one center owner.
// No credential, authority or real launch port is created by this view.
export function bindCenterDOM({doc,owner,registry,capabilities}){
 const $=id=>doc.getElementById(id),names=Object.fromEntries(registry.rows.map(r=>[r.id,r.name]));
 const entries=registry.rows.filter(r=>r.native&&r.hostId);
 let category=null,selectedRoom=null,previousGame=null,disposed=false;
 const caps=g=>g==='stairs'?Array.from({length:21},(_,i)=>i+2):g==='shop'?[2,4]:[2];
 const run=fn=>async()=>{if(disposed)return;await fn();paint()};
 const button=(label,fn,disabled=false)=>{const b=doc.createElement('button');b.type='button';b.className='room-row';b.textContent=label;b.disabled=disabled;b.onclick=fn;return b};
 for(const r of entries){
  if($('cards').querySelector('[data-game="'+r.id+'"]'))continue;
  const b=doc.createElement('button');b.className='game-card';b.type='button';b.dataset.game=r.id;b.hidden=true;
  const n=doc.createElement('div');n.className='game-name';n.textContent=r.name;b.append(n);
  const tags=doc.createElement('span');tags.className='game-input';
  for(const key of r.native.inputs){const t=doc.createElement('span');t.className='input-tag '+key;t.textContent={touch:'터치',keyboard:'키보드',mouse:'마우스'}[key];tags.append(t)}b.append(tags);$('cards').append(b);
 }
 function paint(){
  if(disposed)return;
  const v=owner.snapshot(),s=v.lobby,l=v.launch,review=v.review;
  const center=l.phase==='center',available=center&&s.registration==='registered'&&s.stage==='center'&&s.context?.available===true;
  const locked=v.busy||s.busy||!!s.unknownGame;
  doc.body.dataset.phase=center?s.stage:l.phase;
  $('center').hidden=!center;$('matchPanel').hidden=center;
  $('workspace').hidden=!available;$('account').hidden=!available;$('closedScreen').hidden=!center||available;$('enrollment').hidden=true;
  $('closedReason').textContent=s.registration==='registered'?'지금은 게임을 이용할 수 없어요.':'선생님께 학생 등록을 확인해 주세요.';
  $('retry').disabled=locked;$('who').textContent=s.self?s.self.number+'번 '+s.self.displayName:'';
  $('balance').textContent=s.context?.coinBalance==null?'— 코인':s.context.coinBalance+' 코인';$('error').textContent=s.message||'';
  const games=entries.filter(r=>s.context?.quotes.some(q=>q.gameId===r.id&&q.mode==='friends'));
  const cats=registry.categories.filter(([id])=>games.some(g=>g.category===id));
  if(s.room)category=entries.find(r=>r.id===s.room.gameId)?.category;
  if(!cats.some(([id])=>id===category))category=cats[0]?.[0]??null;
  $('categoryTabs').replaceChildren();for(const [id,label] of cats){const b=button(label,()=>{category=id;paint()},!!s.room||locked);b.classList.toggle('active',id===category);$('categoryTabs').append(b)}
  const input=capabilities();
  for(const b of $('cards').querySelectorAll('[data-game]')){const g=games.find(x=>x.id===b.dataset.game);b.hidden=!g||g.category!==category;b.disabled=!available||locked||!g?.native.inputs.some(x=>input.has(x))||!!s.room&&s.room.gameId!==b.dataset.game;b.classList.toggle('selected',s.gameId===b.dataset.game);b.onclick=run(async()=>{selectedRoom=null;await owner.list(b.dataset.game)});for(const tag of b.querySelectorAll('.input-tag'))tag.classList.toggle('unavailable',!['touch','keyboard','mouse'].some(x=>tag.classList.contains(x)&&input.has(x)))}
  $('roomTitle').textContent=names[s.gameId]||'게임을 선택해 주세요';$('roomCount').textContent=s.rooms.length+'개';$('roomList').replaceChildren();
  for(const r of s.rooms){const b=button(names[r.gameId]+' · '+r.memberCount+'/'+r.capacity,()=>{selectedRoom=r.roomId;paint()},locked||!!s.room||r.memberCount===r.capacity);b.classList.toggle('selected',selectedRoom===r.roomId||s.room?.roomId===r.roomId);$('roomList').append(b)}
  if(!s.rooms.length)$('roomList').append(button('열린 방이 없어요.',()=>{},true));
  $('members').replaceChildren();for(const member of s.room?.members??[]){const line=doc.createElement('div');line.className='room-row';line.textContent=member.number+'번 '+member.displayName+(member.self?' (나)':'')+' · '+(member.ready?'준비 완료':'준비 중');$('members').append(line)}
  const cap=$('roomCapacity');if(previousGame!==s.gameId){previousGame=s.gameId;cap.replaceChildren();for(const n of caps(s.gameId)){const o=doc.createElement('option');o.value=String(n);o.textContent=n+'명';cap.append(o)}}
  cap.disabled=locked||!s.gameId||!!s.room;
  $('createRoom').disabled=locked||!available||!s.gameId||!!s.room;
  $('joinRoom').disabled=locked||!available||!!s.room||!s.rooms.some(r=>r.roomId===selectedRoom&&r.memberCount<r.capacity);
  $('refreshRooms').disabled=v.busy||s.busy||!s.gameId;
  for(const id of ['readyRoom','leaveRoom']){$(id).hidden=!s.room;$(id).disabled=locked||!available}
  const ready=s.room?.members.find(m=>m.self)?.ready===true;$('readyRoom').textContent=ready?'준비 취소':'준비 완료';$('readyRoom').setAttribute('aria-pressed',String(ready));
  $('startRoom').hidden=true;
  const q=s.context?.quotes.find(q=>q.gameId===s.gameId&&q.mode==='friends');$('price').textContent=q?'내 이용료 '+q.coins+'코인':'게임을 선택해 주세요.';
  $('centerHint').textContent=s.unknownGame?'방 상태를 다시 확인해 주세요.':s.room?'친구들이 준비하면 경기 준비 화면으로 이동해요.':'친구와 함께할 게임을 골라 주세요.';
  $('matchTitle').textContent=l.phase==='result'?'경기 종료':l.phase==='settling'?'경기 결과 확인 중':l.phase==='playing'?'경기 진행 중':'경기 준비';
  $('consent').hidden=l.phase!=='preparing'||l.active?.mode!=='friends';$('consent').disabled=v.busy||!review.choiceReady;
  $('returnCenter').hidden=l.phase!=='result';$('returnCenter').disabled=v.busy;
 }
 $('retry').onclick=run(()=>owner.bootstrap());$('createRoom').onclick=run(()=>owner.create(Number($('roomCapacity').value)));$('joinRoom').onclick=run(()=>owner.join(selectedRoom));$('readyRoom').onclick=run(()=>owner.ready(!owner.snapshot().lobby.room?.members.find(m=>m.self)?.ready));$('leaveRoom').onclick=run(()=>owner.leave());$('refreshRooms').onclick=run(()=>owner.list(owner.snapshot().lobby.gameId));$('consent').onclick=run(()=>owner.consent());$('returnCenter').onclick=run(()=>owner.returnCenter());
 paint();return Object.freeze({paint,dispose(){disposed=true;owner.dispose()}});
}

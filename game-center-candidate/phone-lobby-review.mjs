// Review only: a provided fixture transport. No network API discovery or live credentials.
import {createPhoneClient} from './phone-client.mjs';
import {createPhoneLobby} from './phone-lobby.mjs';
import {createLobbyFixture} from './phone-lobby-fixture.mjs';
const $=id=>document.getElementById(id);
const data=await fetch('./phone-api-v01-fixtures.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('fixture');return r.json()});
const fixture=createLobbyFixture({context:data.getContext.ready});
let serial=0;
const lobby=createPhoneLobby({phone:createPhoneClient({transport:fixture.transport('browser-a')}),requestId:()=> 'review-'+(++serial)});
const names={bubble:'퍼즐버블',hockey:'에어하키'},inputs={bubble:['touch','keyboard','mouse'],hockey:['touch','mouse']},observed=new Set();
const cap=()=>new Set([...(navigator.maxTouchPoints>0||observed.has('touch')?['touch']:[]),...(matchMedia('(any-pointer: fine)').matches||observed.has('mouse')?['mouse']:[]),...((/CrOS|Windows|X11|Linux x86_64|Macintosh/i.test(navigator.userAgent)&&!/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)&&!(navigator.maxTouchPoints>0&&/Macintosh/.test(navigator.userAgent)))||observed.has('keyboard')?['keyboard']:[])]);
const compatible=g=>inputs[g]?.some(i=>cap().has(i));
let selectedRoom=null,working=false;
function button(label,fn,disabled=false){const b=document.createElement('button');b.type='button';b.className='room-row';b.textContent=label;b.disabled=disabled;b.onclick=fn;return b}
async function run(fn){if(working)return;working=true;paint();try{await fn()}catch{}finally{working=false;paint()}}
function paint(){
 const s=lobby.snapshot(),busy=working||s.busy,enroll=['enroll','choose','confirm','confirming'].includes(s.stage),center=s.stage==='center',closed=!center&&!enroll;
 document.body.dataset.phase=s.stage;$('enrollment').hidden=!enroll;$('workspace').hidden=!center;$('account').hidden=!center;$('closedScreen').hidden=!closed;
 $('closedReason').textContent=s.stage==='bootstrap'?'학생 정보를 다시 확인해 주세요.':'잠시 후 다시 시도해 주세요.';$('retry').disabled=busy;
 $('error').textContent=s.message||'';$('enrollmentTitle').textContent=s.stage==='confirm'?'내 정보 확인':'학생 등록';
 $('enrollmentText').textContent=s.stage==='confirm'?s.selection.number+'번 '+s.selection.displayName+' 학생이 맞나요?\n등록 후에는 선생님만 변경할 수 있어요.':s.stage==='choose'?'자신의 번호와 이름을 선택하세요.':'선생님이 보여 주시는 등록 QR로 시작해 주세요. (가상 시험)';
 $('choices').replaceChildren();if(s.stage==='choose')for(const c of s.choices)$('choices').append(button(c.number+'번 '+c.displayName,()=>{lobby.choose(c.selectionId);paint()},busy));
 $('backChoice').hidden=s.stage!=='confirm';$('backChoice').disabled=busy;$('enrollAction').hidden=s.stage==='choose';$('enrollAction').disabled=busy;$('enrollAction').textContent=s.stage==='confirm'?'네, 제 정보가 맞아요':'가상 QR 등록';
 $('enrollAction').onclick=()=>run(()=>s.stage==='confirm'?lobby.confirm():lobby.registrationList('fixture-qr'));
 $('who').textContent=s.self?s.self.number+'번 '+s.self.displayName:'';$('balance').textContent=s.context?.coinBalance==null?'— 코인':s.context.coinBalance+' 코인';
 const c=cap();for(const b of $('cards').querySelectorAll('[data-game]')){const game=b.dataset.game;b.hidden=!s.context?.quotes.some(q=>q.gameId===game&&q.mode==='friends');b.disabled=!center||busy||!compatible(game)||!!s.room&&s.room.gameId!==game||!!s.unknownGame&&s.unknownGame!==game;b.classList.toggle('selected',s.gameId===game);for(const t of b.querySelectorAll('.input-tag'))t.classList.toggle('unavailable',!c.has(['touch','keyboard','mouse'].find(k=>t.classList.contains(k))));b.onclick=()=>run(async()=>{selectedRoom=null;await lobby.list(game)})}
 $('roomTitle').textContent=s.gameId?names[s.gameId]:'게임을 선택해 주세요';$('roomCount').textContent=s.rooms.length+'개';
 $('roomList').replaceChildren();for(const r of s.rooms){const b=button(names[r.gameId]+' 친선전 · '+r.memberCount+'/'+r.capacity,()=>{selectedRoom=r.roomId;paint()},busy||!!s.room||!!s.unknownGame||r.memberCount===r.capacity);b.classList.toggle('selected',selectedRoom===r.roomId||s.room?.roomId===r.roomId);$('roomList').append(b)}
 if(!s.rooms.length){const m=document.createElement('div');m.className='notice';m.textContent=s.gameId?'열린 방이 없어요.':'게임 카드를 선택해 주세요.';$('roomList').append(m)}
 $('members').replaceChildren();if(s.room)for(const m of s.room.members){const row=document.createElement('div');row.className='room-row';row.textContent=m.number+'번 '+m.displayName+(m.self?' (나)':'')+' · '+(m.ready?'준비 완료':'준비 중');$('members').append(row)}
 const locked=busy||!!s.unknownGame||!center;
 $('createRoom').disabled=locked||!s.gameId||!!s.room;$('joinRoom').disabled=locked||!!s.room||!s.rooms.some(r=>r.roomId===selectedRoom&&r.memberCount<r.capacity);
 $('refreshRooms').disabled=busy||!s.gameId;$('readyRoom').hidden=!s.room;$('leaveRoom').hidden=!s.room;$('readyRoom').disabled=locked;$('leaveRoom').disabled=locked;
 const ready=s.room?.members.find(m=>m.self)?.ready===true;$('readyRoom').textContent=ready?'준비 취소':'준비 완료';$('readyRoom').setAttribute('aria-pressed',String(ready));$('startRoom').hidden=!s.room;$('startRoom').disabled=true;
 const q=s.context?.quotes.find(q=>q.gameId===s.gameId&&q.mode==='friends');$('price').textContent=q?'내 이용료 '+q.coins+'코인 · 시험값':'검토용 코인 · 실제 차감 없음';
 $('centerHint').textContent=s.unknownGame?'방 상태 확인 중 · 새로고침해 주세요.':'가상 서버폰 API 검토판 · 경기 접속 규격 미확정으로 시작은 잠겨 있어요.';
}
$('retry').onclick=()=>run(()=>lobby.bootstrap());$('backChoice').onclick=()=>{lobby.back();paint()};$('createRoom').onclick=()=>run(()=>lobby.create());$('joinRoom').onclick=()=>run(()=>lobby.join(selectedRoom));$('readyRoom').onclick=()=>run(()=>lobby.ready(!lobby.snapshot().room.members.find(m=>m.self)?.ready));$('leaveRoom').onclick=()=>run(()=>lobby.leave());$('refreshRooms').onclick=()=>run(()=>lobby.list(lobby.snapshot().gameId));
window.addEventListener('pointerdown',e=>{if(e.isTrusted&&['mouse','touch'].includes(e.pointerType)&&!observed.has(e.pointerType)){observed.add(e.pointerType);paint()}});
window.addEventListener('keydown',e=>{if(e.isTrusted&&!observed.has('keyboard')){observed.add('keyboard');paint()}});
await run(()=>lobby.bootstrap());

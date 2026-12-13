import {mountMatchScene} from '../platform/match-scene.mjs';
import {mountLandscapePage} from '../platform/landscape-game.mjs';
import {createMatchTransport} from '../platform/match-transport.mjs';
import {adapterFor} from './adapters.mjs';
const names={'infinite-stairs':['stairs','무한의 계단'],'fish-bread':['bakery','붕어빵 가게'],dance:['dance','댄스 게임']};
const $=id=>document.getElementById(id);mountLandscapePage(document.querySelector('main'));
const entry=new URLSearchParams(location.hash.slice(1)).get('entry')||sessionStorage.getItem('hoja-extra-entry');if(entry){sessionStorage.setItem('hoja-extra-entry',entry);history.replaceState(null,'',location.pathname);}
const config=await(await fetch('/api/config',{cache:'no-store'})).json(),game=names[config.gameId];if(!game)throw Error('unsupported game');$('title').textContent=game[1];const key='hoja-extra-seat:'+config.gameId;
let transport,scene,busy=false;
async function api(op,body){const r=await fetch('/api/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error);return j}
function launch(seat){sessionStorage.setItem(key,JSON.stringify(seat));$('entry').hidden=true;$('message').textContent=seat.number+'번 '+seat.name;
 scene=mountMatchScene($('scene'),{adapter:adapterFor(game[0]),sendInput:cmd=>transport.input(cmd)});
 transport=createMatchTransport({url:(location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/match',sessionId:seat.sessionId,playerToken:seat.playerToken,onView:v=>scene.update(v),onStatus:s=>{scene.setConnection(s);$('message').textContent=seat.number+'번 '+seat.name+' · '+({connected:'접속 중',connecting:'연결 중',reconnecting:'재접속 중',unauthorized:'입장 정보 만료',replaced:'다른 연결에서 접속 중'}[s]??s)}});transport.start();
}
async function picker(){if(!entry)throw Error('입장 QR 필요');const v=await api('invitation',{entryToken:entry});$('number').replaceChildren();for(const p of v.numbers){const o=document.createElement('option');o.value=p.number;o.textContent=p.number+'번 '+(p.name||'');o.disabled=p.occupied;$('number').append(o)}$('name').hidden=v.linked;$('name').required=!v.linked;$('join').disabled=v.closed||!$('number').value;if(v.closed)$('message').textContent='입장 마감';}
$('entry').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;try{launch(await api('join',{entryToken:entry,number:Number($('number').value),...($('name').required?{name:$('name').value}:{})}));}catch(e){$('message').textContent=e.message;await picker();}finally{busy=false}};
try{const saved=JSON.parse(sessionStorage.getItem(key)||'null');if(saved){try{launch({...saved,...await api('self',{sessionId:saved.sessionId,playerToken:saved.playerToken})});}catch{sessionStorage.removeItem(key);await picker();}}else await picker();}catch(e){$('message').textContent=e.message;}

import {createMatchTransport} from '../platform/match-transport.mjs';
import {mountMatchScene} from '../platform/match-scene.mjs';
import {bubbleAdapter} from '../advanced/bubble-adapter.mjs';
import {unlock} from '../advanced/art-client.mjs';
document.addEventListener('pointerdown',()=>unlock(),{once:true});
const $=id=>document.getElementById(id),key='hoja-match-seat-v1';let transport=null,scene=null,entryToken=new URLSearchParams(location.hash.slice(1)).get('entry');
if(entryToken){sessionStorage.setItem(key+'-entry',entryToken);history.replaceState(null,'',location.pathname+location.search);}else entryToken=sessionStorage.getItem(key+'-entry');
async function api(path,data){const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});const j=await r.json();if(!r.ok)throw Error(j.error||'요청 실패');return j;}
function launch(seat){
 $('entry').hidden=true;scene=mountMatchScene($('scene'),{adapter:bubbleAdapter,sendChoice:c=>transport.choose(c),sendInput:c=>transport.input(c)});
 scene.setConnection('connecting');transport=createMatchTransport({url:(location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/match',sessionId:seat.sessionId,playerToken:seat.playerToken,onView:v=>scene.update(v),onStatus:s=>{
  scene.setConnection(s);$('netStatus').textContent=s==='connected'?'':s==='unauthorized'?'입장 정보가 만료되었습니다. 다시 입장하세요.':s==='replaced'?'다른 창에서 접속했습니다.':'서버 연결 중';
  if(s==='unauthorized'){sessionStorage.removeItem(key);transport.close();scene.destroy();$('entry').hidden=false;loadEntry();}
 }});transport.start();
}
async function loadEntry(){try{if(!entryToken)return;const v=await api('invitation',{entryToken});$('entryStatus').textContent=v.classLabel+(v.closed?' · 입장 마감':' · 번호를 선택하세요.');$('number').replaceChildren();for(const n of v.numbers){const o=document.createElement('option');o.value=n.number;o.textContent=n.number+'번'+(n.occupied?' (입장 완료)':'');o.disabled=n.occupied;$('number').append(o);} $('joinForm').hidden=v.closed;}catch(e){$('entryStatus').textContent=e.message;}}
$('joinForm').onsubmit=async e=>{e.preventDefault();$('join').disabled=true;try{const seat=await api('join',{entryToken,number:Number($('number').value),name:$('name').value});sessionStorage.setItem(key,JSON.stringify({sessionId:seat.sessionId,playerToken:seat.playerToken}));launch(seat);}catch(e){$('entryStatus').textContent=e.message;await loadEntry();}finally{$('join').disabled=false;}};
let saved=null;try{saved=JSON.parse(sessionStorage.getItem(key));}catch{}if(saved?.sessionId&&saved?.playerToken)launch(saved);else loadEntry();

// Loopback browser candidate. The /__gc fixture routes exist ONLY in the test harness.
// This module does not grant production admission, ledger or result authority.
import {createLaunchDriver} from './launch-driver.mjs';
import {createMatchTransport} from '/multiplayer/platform/match-transport.mjs';
import {mountMatchScene} from '/multiplayer/platform/match-scene.mjs';
import {mountLandscapePage} from '/multiplayer/platform/landscape-game.mjs';
import {unlock} from '/multiplayer/advanced/art-client.mjs';
const $=id=>document.getElementById(id);
mountLandscapePage($('main'));
const config=await fetch('/__gc/config',{cache:'no-store'}).then(r=>r.json());
if(config.fixture!==true||location.hostname!=='127.0.0.1')throw Error('fixture loopback only');
if(config.game==='hockey'){const l=document.createElement('link');l.rel='stylesheet';l.href='/multiplayer/hockey-student/special-cut.css';document.head.append(l)}
let saved=null,serial=0,scene=null,transport=null,view=null,attempt=null,readyBusy=false,resultBusy=false,closed=false,connected=false;
const now=()=>Math.floor(performance.now()),driver=createLaunchDriver({journal:{load:()=>saved,save:s=>{saved=s}},clock:now});
const event=(type,data={})=>({type,attemptId:attempt,...data});
const req=async(path,body={})=>{const r=await fetch('/__gc/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error||path);return j};
function paint(){const s=driver.snapshot();document.body.dataset.phase=s.phase;$('center').hidden=s.phase!=='center';$('session').hidden=['center','result'].includes(s.phase);$('result').hidden=s.phase!=='result';$('ready').hidden=s.phase!=='preparing';$('ready').disabled=readyBusy||!connected||!view?.selection?.choice||view.phase!=='waiting';$('notice').textContent=s.phase==='settling'?'정산 확인 중':s.phase==='recovering'?'경기를 다시 연결하고 있어요':s.active?.warned?'쉬는 시간 종료 안내':s.phase==='playing'?'경기 진행 중':'캐릭터를 선택하고 준비해 주세요';if(s.phase==='result')$('receipt').textContent=s.active.receipt.status==='refunded'?'자동 환불 완료':'정상 정산 완료';}
function dispose(){closed=true;connected=false;transport?.close();transport=null;scene?.destroy();scene=null;view=null;$('scene').replaceChildren()}
function drainLocal(){for(const e of driver.effects()){if(e.kind==='stop-engine'){dispose();driver.ack(e.effectId)}else if(e.kind==='dispose-engine'){dispose();driver.ack(e.effectId)}else if(['started','show-result','warning','pause-engine','resume-engine'].includes(e.kind))driver.ack(e.effectId)}paint()}
async function settle(){if(resultBusy||driver.snapshot().phase!=='settling')return;resultBusy=true;try{const s=driver.snapshot(),receipt=await req('settle',{attemptId:attempt,matchId:s.active.grant?.matchId,reason:s.active.ended.reason});if(driver.snapshot().phase!=='settling')return;driver.authority(event('settlement',{matchId:s.active.grant?.matchId,receiptId:receipt.receiptId,status:receipt.status}));$('balance').textContent=receipt.balance+' 코인';drainLocal()}finally{resultBusy=false}}
function observe(v){if(closed)return;view=v;scene.update(v);const s=driver.snapshot();if(v.phase==='playing'&&s.phase==='starting'){driver.engine(event('engine-started',{grantId:s.active.grant.grantId}));drainLocal()}if(v.phase==='finished'&&['playing','recovering'].includes(driver.snapshot().phase)){// Host snapshot is not a settlement receipt. Ask fixture coordinator to verify stored result.
 if(!resultBusy){resultBusy=true;req('result',{attemptId:attempt,matchId:driver.snapshot().active.grant.matchId}).then(r=>{if(closed)return;driver.authority(event('host-end',{matchId:r.matchId,reason:r.reason}));drainLocal()}).catch(fail).finally(()=>{resultBusy=false;if(driver.snapshot().phase==='settling')settle().catch(fail)})}}
 paint()}
function fail(e){$('error').textContent=String(e?.message??e);document.body.dataset.error='true'}
async function select(game){if(game!==config.game||driver.snapshot().phase!=='center')return;unlock();attempt='fixture-'+config.seat+'-'+(++serial);driver.ui(event('select',{gameId:game,mode:'friends'}));closed=false;paint();const admission=await req('admit',{attemptId:attempt,game});const {sessionId,playerToken}=admission;const adapter=game==='bubble'?(await import('/multiplayer/advanced/bubble-adapter.mjs')).bubbleAdapter:(await import('/multiplayer/hockey-student/hockey-adapter.mjs')).hockeyAdapter;
 scene=mountMatchScene($('scene'),{adapter,identity:()=>admission,sendChoice:c=>transport.choose(c),sendInput:c=>transport.input(c)});scene.setConnection('connecting');transport=createMatchTransport({url:'ws://'+location.host+'/match',sessionId,playerToken,onView:observe,onStatus:s=>{if(closed)return;connected=s==='connected';scene?.setConnection(s);paint()}});transport.start();$('gameName').textContent=game==='bubble'?'퍼즐버블':'에어하키';paint()}
async function ready(){if(readyBusy||driver.snapshot().phase!=='preparing'||!view?.selection?.choice)return;readyBusy=true;try{driver.engine(event('engine-ready'));paint();const reply=await req('ready',{attemptId:attempt,choice:view.selection.choice});const startBy=now()+15000,warningAt=now()+240000;driver.authority(event('grant',{grant:{attemptId:attempt,gameId:config.game,mode:'friends',grantId:reply.grantId,matchId:reply.matchId,payment:'committed',startBy,warningAt,stopAt:warningAt+30000}}));$('balance').textContent=reply.balance+' 코인';// Host starts only after both clients install grants.
 await req('armed',{attemptId:attempt,matchId:reply.matchId});paint()}finally{readyBusy=false}}
for(const b of $('cards').querySelectorAll('button')){b.disabled=b.dataset.game!==config.game;b.onclick=()=>select(b.dataset.game).catch(fail)}
$('ready').onclick=()=>ready().catch(fail);$('return').onclick=()=>{driver.ui(event('return'));drainLocal()};
document.addEventListener('click',()=>unlock(),true);const tick=setInterval(()=>{try{driver.tick();drainLocal();if(driver.snapshot().phase==='settling')settle().catch(fail)}catch(e){fail(e)}},200);
window.addEventListener('pagehide',()=>{clearInterval(tick);dispose()},{once:true});paint();

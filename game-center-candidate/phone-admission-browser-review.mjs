// Browser-only fixture review. V0.1e admission preparation is supplied by mock phone.
// No live host, no production transport, no actual game mount or ledger.
import {createPhoneClient,createPhoneClock} from './phone-client.mjs';
import {createPhoneLaunchBridge} from './phone-launch-bridge.mjs';
import {createLaunchDriver} from './launch-driver.mjs';
import {createAdmissionReview} from './phone-admission-review.mjs';
import {mountCharacterPicker} from '../multiplayer/platform/character-picker.mjs';
import {BUBBLE_CHARACTER_CARDS} from '../multiplayer/advanced/bubble-character-cards.mjs';
import {hockeyAdapter} from '../multiplayer/hockey-student/hockey-adapter.mjs';
const $=id=>document.getElementById(id),F=await fetch('./phone-api-v01-fixtures.json').then(r=>r.json());
let review,driver,bridge,phone,grant,game,choice=null,barrier=false,requests=0,mounts=0,startedCalls=0,serial=0;
let saved=null,mono=0;
function paint(){const s=review?.snapshot();document.body.dataset.phase=s?.phase??'center';document.body.dataset.mounts=String(mounts);document.body.dataset.requests=String(requests);document.body.dataset.started=String(startedCalls);$('prepare').disabled=!!s&&s.phase!=='center';$('ready').disabled=s?.phase!=='preparing'||!s.choiceReady;$('launch').disabled=s?.phase!=='starting'||s.mounted;$('playing').disabled=s?.phase!=='starting'||!s.mounted;$('return').disabled=s?.phase!=='result';$('status').textContent=s?.phase==='preparing'?'캐릭터를 선택해 주세요.':s?.phase==='starting'?'경기 승인 완료 · 시작 확인 대기':s?.phase==='playing'?'시험 경기 진행 중':s?.phase==='result'?'정산 완료':'학생별 입장권 시험';}
const run=fn=>async()=>{try{await fn();paint()}catch{$('status').textContent='경기 준비 정보를 다시 확인해 주세요.';paint()}};
async function prepare(){
 game=$('game').value;const base=game==='hockey'?F.zeroFeeGrant:F.requestStart.granted.grant;
 grant={...base,attemptId:'review-attempt-'+(++serial),matchId:'review-match-'+serial,grantId:'review-grant-'+serial};
 requests=0;mounts=0;startedCalls=0;choice=null;barrier=false;saved=null;mono=0;
 const ad={version:1,state:'ready',attemptId:grant.attemptId,admissionId:serial.toString(16).padStart(48,'0'),matchId:grant.matchId,sessionId:game==='hockey'?'duel-'+serial:grant.matchId,playerToken:'fixture-token-only'};
 phone=createPhoneClient({transport:async(op,q)=>{
  if(op==='getContext')return F.getContext.ready;
  if(op==='getAdmissionPreparation')return {version:1,state:'ready',attemptId:ad.attemptId,admissionId:ad.admissionId,matchId:ad.matchId,gameId:game==='hockey'?'air-hockey':'puzzle-bubble',expiresAt:F.getContext.ready.serverNowMs+60000};
  if(op==='admission')return ad;
  if(op==='requestStart'){requests++;return {state:'granted',grant}}
  if(op==='started'){startedCalls++;return {ok:true}}
  if(op==='reportEnd'||op==='getSettlement')return {state:'terminal',receipt:{attemptId:grant.attemptId,matchId:grant.matchId,receiptId:'receipt-'+serial,status:'settled'}};
  throw Error('fixture operation');
 }});
 const clock=createPhoneClock(()=>mono);driver=createLaunchDriver({journal:{load:()=>saved,save:s=>saved=s},clock:clock.now});bridge=createPhoneLaunchBridge({phone,driver,clock,monotonic:()=>mono});
 review=createAdmissionReview({phone,bridge,driver,now:clock.now,preparePicker:({gameId,onReady})=>{
  const cards=gameId==='hockey'?hockeyAdapter.cards:BUBBLE_CHARACTER_CARDS;
  const view=()=>({round:1,phase:'waiting',selection:{waiting:true,eligible:cards.map(c=>c.id),choice,assigned:null}});
  const picker=mountCharacterPicker($('picker'),{cards,submitChoice:async cmd=>{choice=cmd.character==='random'?null:cmd.character;onReady(true);paint();return view()}});
  picker.update(view());return picker;
 },verifyHostBarrier:async x=>({...x,ready:barrier}),mountRenderer:()=>{mounts++;const e=document.createElement('div');e.id='mockRenderer';e.textContent='시험용 렌더러 · 실제 게임 아님';$('renderer').append(e);return {destroy(){e.remove()}}}});
 await review.prepare({requestId:'review-request-'+serial,attemptId:grant.attemptId,gameId:game,mode:'friends',roomId:'review-room'});
}
$('prepare').onclick=run(prepare);$('ready').onclick=run(()=>review.ready());$('barrier').onclick=()=>{barrier=true};$('launch').onclick=run(()=>review.launch());
$('playing').onclick=run(()=>review.playing({attemptId:grant.attemptId,grantId:grant.grantId}));
$('end').onclick=run(async()=>{driver.authority({type:'host-end',attemptId:grant.attemptId,matchId:grant.matchId,reason:'normal'});review.tick();await review.reconcile()});
$('return').onclick=run(()=>{driver.ui({type:'return',attemptId:grant.attemptId});review.dispose()});paint();

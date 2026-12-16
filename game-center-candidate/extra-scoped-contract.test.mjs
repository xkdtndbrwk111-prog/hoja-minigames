import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scopedGameMap,extraCapacity} from './scoped-game-map.mjs';
import {createPhoneClient,createPhoneClock} from './phone-client.mjs';
import {createPhoneLobby} from './phone-lobby.mjs';
import {createPhoneLaunchBridge} from './phone-launch-bridge.mjs';
import {createLaunchDriver} from './launch-driver.mjs';
import {createAdmissionReview} from './phone-admission-review.mjs';
import {createTeacherOfferMonitor} from './teacher-offer-monitor.mjs';
const F=JSON.parse(readFileSync(new URL('./phone-api-v01-fixtures.json',import.meta.url),'utf8'));
const maps=scopedGameMap(true),base=F.getContext.ready,n=base.serverNowMs;
assert.deepEqual(Object.keys(scopedGameMap()),['bubble','hockey']);
assert.equal(extraCapacity('stairs',22,true),true);assert.equal(extraCapacity('stairs',23,true),false);assert.equal(extraCapacity('shop',3,true),false);assert.equal(extraCapacity('shop',4,true),true);assert.equal(extraCapacity('dance',4,true),false);
for(const game of ['stairs','shop','dance']){
 const host=maps[game],attemptId='a'.repeat(48),admissionId='b'.repeat(48),sessionId='c'.repeat(48),matchId='match-'+game,offerId='offer-'+game,grantId='d'.repeat(64),startBy=n+50000,stopAt=n+180000;
 const offer={version:1,state:'offered',serverNowMs:n,offerId,matchId,gameId:game,startBy,stopAt};
 const prep={version:1,state:'ready',offerId,attemptId,admissionId,matchId,gameId:host,expiresAt:startBy};
 const calls=[];let saved=null,activated=0,input=0,destroyed=0;
 const locked={...base,available:false,reason:'LESSON_LOCKED',coinBalance:null,warningAt:null,stopAt:null,quotes:[]};
 const grant={grantId,matchId,attemptId,gameId:game,mode:'teacher',startBy,warningAt:stopAt,stopAt,payment:'free'};
 const transport=async(op,q)=>{calls.push(op);switch(op){
 case 'bootstrap':return {version:1,registration:'registered',serverNowMs:n,self:base.self};
 case 'getContext':return locked;case 'getTeacherOffer':return offer;case 'getTeacherPreparation':return prep;
 case 'admission':return {version:1,state:'ready',attemptId,admissionId,matchId,sessionId,playerToken:'fixture-sensitive-token'};
 case 'getAttempt':return {state:'granted',grant};case 'getHostBarrier':return {version:1,state:'ready',attemptId,matchId,grantId,sessionId};
 case 'started':return {ok:true};case 'getHostOutcome':return {version:1,state:'confirmed',attemptId,matchId,grantId,reason:'normal'};
 case 'reportEnd':case 'getSettlement':return {state:'terminal',receipt:{receiptId:'receipt-'+game,attemptId,matchId,status:'free'}};
 default:throw Error('unexpected '+op)}};
 const off=createPhoneClient({transport});await assert.rejects(()=>off.getTeacherOffer(),/PHONE_SCHEMA/);
 const phone=createPhoneClient({transport,extraScopedGames:true}),clock=createPhoneClock(()=>0),driver=createLaunchDriver({journal:{load:()=>saved,save:x=>saved=structuredClone(x)},clock:clock.now});
 const bridge=createPhoneLaunchBridge({phone,driver,clock,monotonic:()=>0,extraScopedGames:true});
 const monitor=createTeacherOfferMonitor({phone,bridge,clock,monotonic:()=>0,readPreparation:true,extraScopedGames:true});
 const lobby=createPhoneLobby({phone,requestId:()=> 'r',extraScopedGames:true});await lobby.bootstrap();assert.equal(lobby.snapshot().stage,'closed');
 const review=createAdmissionReview({phone,bridge,driver,now:clock.now,extraScopedGames:true,openLobby:({gameId,admission})=>{
  assert.equal(gameId,game);assert.equal(admission.sessionId,sessionId);
  return {snapshot:()=>({connected:true,choiceReady:true,playing:activated===1}),activate(g,p){assert.equal(g.grantId,grantId);assert.equal(p.sessionId,sessionId);activated++},enableInput(g){assert.equal(g,grantId);input++},destroy(){destroyed++}}
 }});
 const v=await monitor.poll();assert.equal(v.phase,'teacher-preparation-ready');await review.prepareTeacher(v.offer,v.preparation);
 await review.pollTeacherStart();assert.equal(driver.snapshot().phase,'starting');await review.launch();await review.playing({attemptId,grantId});
 assert.equal(activated,1);assert.equal(input,1);await review.pollHostEnd();await review.reconcile();
 assert.equal(driver.snapshot().phase,'result');assert.equal(driver.snapshot().active.receipt.status,'free');assert.equal(destroyed,1);
 assert.ok(!calls.includes('requestStart'));assert.ok(!JSON.stringify(saved).includes('fixture-sensitive-token'));monitor.dispose();
}
console.log('EXTRA_SCOPED_CONTRACT_PASS: three opt-in teacher lifecycles, locked leisure, signed barrier, no payment mutation');

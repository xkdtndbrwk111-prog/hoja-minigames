// Loopback registered UI only. This intentionally has NO host launch or
// registration issuance. The actual engine composition is a separate gate.
import {createSameOriginPhoneTransport} from './phone-https-transport.mjs';
import {createPhoneClient} from './phone-client.mjs';
import {createPhoneLobby} from './phone-lobby.mjs';
import {createCenterOwner} from './center-owner.mjs';
import {createRegistry} from './game-registry.mjs';
import {bindCenterDOM} from './center-dom.mjs';
if(location.hostname!=='127.0.0.1'||location.protocol!=='https:')throw Error('LOOPBACK_LAB_ONLY');
const phone=createPhoneClient({transport:createSameOriginPhoneTransport(),extraScopedGames:true});
const requestId=()=>crypto.randomUUID(),lobby=createPhoneLobby({phone,requestId,extraScopedGames:true});
const driver={snapshot:()=>({phase:'center',active:null})};
const review={snapshot:()=>({choiceReady:false}),prepareRoom:async()=>{},dispose(){}};
const teacher={pulse:async()=>{},dispose(){}};
let view;const owner=createCenterOwner({lobby,driver,review,teacher,doc:document,requestId,paint:()=>view?.paint()});
const observed=new Set();const cap=()=>new Set([...(navigator.maxTouchPoints>0||observed.has('touch')?['touch']:[]),...(matchMedia('(any-pointer: fine)').matches||observed.has('mouse')?['mouse']:[]),...((/CrOS|Windows|X11|Linux x86_64|Macintosh/i.test(navigator.userAgent)&&!/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)&&!(navigator.maxTouchPoints>0&&/Macintosh/.test(navigator.userAgent)))||observed.has('keyboard')?['keyboard']:[])]);
view=bindCenterDOM({doc:document,owner,registry:createRegistry(),capabilities:cap});
// Do not replace room-list buttons between pointerdown and click.
addEventListener('click',e=>{if(e.isTrusted&&['touch','mouse'].includes(e.pointerType)&&!observed.has(e.pointerType)){observed.add(e.pointerType);view.paint()}});
addEventListener('keydown',e=>{if(e.isTrusted&&!observed.has('keyboard')){observed.add('keyboard');if(!['Enter',' '].includes(e.key))view.paint()}});
await owner.bootstrap();
addEventListener('pagehide',()=>view.dispose(),{once:true});

// Loopback fixture only. Existing V0.5 shell + unified owner + actual original
// stairs engine. Other modes are exercised separately by existing native tests.
import {createCenterOwner} from './center-owner.mjs';
import {bindCenterDOM} from './center-dom.mjs';
import {createRegistry} from './game-registry.mjs';
import {createLaunchDriver} from './launch-driver.mjs';
import {createSoloRuntime} from './solo-runtime.mjs';
if(location.hostname!=='127.0.0.1')throw Error('LAB_ONLY');
let now=1000,saved=null,serial=0,mounts=0,stops=0,charges=0,balance=40,teacherPolls=0,teacherOffer=false,errors=[];
const state={registration:'registered',stage:'center',self:{number:7,displayName:'가상학생'},context:null,room:null,rooms:[],gameId:null,busy:false,unknownGame:null,message:null};
const refresh=()=>{state.context={available:true,coinBalance:balance,quotes:[{gameId:'stairs',mode:'solo',coins:3},{gameId:'stairs',mode:'friends',coins:3},{gameId:'bubble',mode:'friends',coins:3}]}};
refresh();
const lobby={snapshot:()=>structuredClone(state),bootstrap:async()=>{state.room=null;state.rooms=[];state.gameId=null;refresh()},list:async game=>{state.gameId=game;state.rooms=[]},create:async n=>{state.room={roomId:'r1',gameId:state.gameId,memberCount:1,capacity:n,members:[{number:7,displayName:'가상학생',self:true,ready:false}]};state.rooms=[state.room]},leave:async()=>{state.room=null;state.rooms=[]}};
const driver=createLaunchDriver({journal:{load:()=>saved,save:x=>saved=x},clock:()=>now});
const teacher={async pulse(){teacherPolls++;if(teacherOffer&&!driver.snapshot().teacherOffer)driver.authority({type:'teacher-offer',offerId:'t1',gameId:'stairs'})},dispose(){}};
const review={snapshot:()=>({choiceReady:false}),dispose(){}};
const frame=document.createElement('iframe');frame.id='soloFrame';frame.title='개인전';frame.hidden=true;frame.style.cssText='width:100%;height:65vh;border:0';document.querySelector('#scene').append(frame);
await new Promise((resolve,reject)=>{frame.onload=resolve;frame.onerror=reject;frame.src='/original.html#solo-original-lab'});
const port=()=>frame.contentWindow.__soloOriginalPort;
const bridge={async select(q){driver.ui({type:'select',...q})},async ready(){const a=driver.snapshot().active;charges++;balance-=3;driver.engine({type:'engine-ready',attemptId:a.attemptId});driver.authority({type:'grant',attemptId:a.attemptId,grant:{attemptId:a.attemptId,gameId:a.gameId,mode:'solo',grantId:'g'+charges,matchId:'m'+charges,startBy:now+2000,warningAt:now+3000,stopAt:now+33000,payment:'committed'}})},async reconcile(){const s=driver.snapshot();if(s.phase==='settling')driver.authority({type:'settlement',attemptId:s.active.attemptId,matchId:s.active.grant.matchId,receiptId:'receipt'+charges,status:'settled'})},async started(){}};
let runtime,dom;
runtime=createSoloRuntime({driver,bridge,visible:()=>document.visibilityState==='visible',engine:{mount:o=>{mounts++;frame.hidden=false;const x=port().mount({...o,tick:()=>runtime.tick(),onEnd:()=>runtime.end('normal')});return {stop(){stops++;x.stop();frame.hidden=true}}}}});
const owner=createCenterOwner({lobby,review,driver,teacher,solo:runtime,doc:document,requestId:()=> 'request'+(++serial),paint:()=>dom?.paint(),onError:e=>errors.push(e.message)});
dom=bindCenterDOM({doc:document,owner,registry:createRegistry(),capabilities:()=>new Set(['touch','keyboard','mouse']),soloEnabled:true});
window.lab={snapshot:()=>({phase:driver.snapshot().phase,engine:port().state(),mounts,stops,charges,balance,teacherPolls,errors,offer:driver.snapshot().teacherOffer}),pulse:()=>owner.pulse(),expire:()=>{now+=33000;runtime.tick()},offer:()=>{teacherOffer=true}};

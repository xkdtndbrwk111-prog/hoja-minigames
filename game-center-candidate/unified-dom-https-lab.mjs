// Loopback fixture only. Existing V0.5 shell + unified owner + actual original
// five original engines. Other modes are exercised separately by existing native tests.
import {createCenterOwner} from './center-owner.mjs';
import {bindCenterDOM} from './center-dom.mjs';
import {createRegistry} from './game-registry.mjs';
import {createLaunchDriver} from './launch-driver.mjs';
import {createPhoneClient,createPhoneClock} from './phone-client.mjs';
import {createPhoneLaunchBridge} from './phone-launch-bridge.mjs';
import {createSameOriginPhoneTransport} from './phone-https-transport.mjs';
import {acquireCenterJournal} from './center-browser-journal.mjs';
import {createPhoneLobby} from './phone-lobby.mjs';
import {createSoloDeadlineClock,createSoloRuntime} from './solo-runtime.mjs';
if(location.hostname!=='127.0.0.1'||location.protocol!=='https:')throw Error('LAB_ONLY');
let serial=0,mounts=0,stops=0,teacherPolls=0,errors=[],offset=0;
const phone=createPhoneClient({transport:createSameOriginPhoneTransport()});
const mono=()=>performance.now(),clock=createPhoneClock(mono),deadline=createSoloDeadlineClock({phoneNow:clock.now,wallNow:()=>Date.now()+offset});
const journal=await acquireCenterJournal({scope:'a'.repeat(64)});
const driver=createLaunchDriver({journal,clock:deadline.now});
const requestId=()=>crypto.randomUUID().replaceAll('-','');
const lobby=createPhoneLobby({phone,requestId});
const teacher={async pulse(){teacherPolls++},dispose(){}}
const review={snapshot:()=>({choiceReady:false}),dispose(){}};
// No engine document or game assets are loaded at center bootstrap.
// The selected, inert lab frame is prepared before requesting any charge.
const games=new Set(['stairs','shop','bubble','hockey','dance']);
let current=null,loads=0,removals=0;
const port=()=>current?.port;
function release(){
 const r=current;if(!r)return;current=null;removals++;
 try{r.cancel?.()}finally{r.frame.remove()}
}
async function prepare({gameId,attemptId}){
 if(!games.has(gameId)||current)throw Error('SOLO_ENGINE_PREPARE_LOCKED');
 const frame=document.createElement('iframe');
 frame.id='soloFrame';frame.title='개인전';frame.hidden=true;frame.style.cssText='width:100%;height:65vh;border:0';
 const path='/original-'+gameId+'.html',hash='#solo-original-lab';
 const r={frame,gameId,attemptId,port:null,cancel:null,mounted:false};current=r;loads++;
 try{
  await new Promise((resolve,reject)=>{
   const finish=error=>{clearTimeout(timer);frame.onload=null;frame.onerror=null;r.cancel=null;error?reject(error):resolve()};
   const timer=setTimeout(()=>finish(Error('SOLO_ENGINE_LOAD_TIMEOUT')),10000);
   r.cancel=()=>finish(Error('SOLO_ENGINE_LOAD_CANCELLED'));
   frame.onerror=()=>finish(Error('SOLO_ENGINE_LOAD'));
   frame.onload=()=>{try{
    const w=frame.contentWindow,p=w.__soloOriginalPort;
    if(current!==r||w.location.origin!==location.origin||w.location.pathname!==path||w.location.hash!==hash||typeof p?.mount!=='function'||typeof p.state!=='function'||p.state().on!==false)throw Error('SOLO_ENGINE_LOAD');
    r.port=p;finish();
   }catch{finish(Error('SOLO_ENGINE_LOAD'))}};
   frame.src=path+hash;document.querySelector('#scene').append(frame);
  });
 }catch(e){if(current===r)release();throw e}
}
const bridge=createPhoneLaunchBridge({phone,driver,clock,monotonic:mono});
let runtime,dom;
runtime=createSoloRuntime({driver,bridge,visible:()=>document.visibilityState==='visible',engine:{prepare,release,mount:o=>{
 const r=current;if(!r?.port||r.mounted||r.gameId!==o.gameId||r.attemptId!==o.attemptId)throw Error('SOLO_ENGINE_PREPARATION_MISMATCH');
 const live=()=>current===r&&r.mounted;
 r.frame.hidden=false;
 try{
  const x=r.port.mount({...o,beforeInput:()=>live()&&o.beforeInput(),tick:()=>{if(live())runtime.tick()},onEnd:()=>{if(live())runtime.end('normal')}});
  if(!x||typeof x.stop!=='function')throw Error('SOLO_ENGINE_PORT');
  r.mounted=true;mounts++;
  return {stop(){if(!r.mounted)return;r.mounted=false;stops++;try{x.stop()}finally{if(current===r)release()}}};
 }catch(e){release();throw e}
}}});
const owner=createCenterOwner({lobby,review,driver,teacher,solo:runtime,doc:document,requestId,paint:()=>dom?.paint(),onError:e=>errors.push(e.message)});
dom=bindCenterDOM({doc:document,owner,registry:createRegistry(),capabilities:()=>new Set(['touch','keyboard','mouse']),soloEnabled:true});
// Authenticate and synchronize before touching a restored launch state.
await bridge.refreshContext();
const restored=driver.snapshot();
if(restored.active&&restored.phase!=='result')driver.restart();
// Bootstrap registration independently of the launch lock. Never remount a
// restored attempt; the owner routes settling to the existing readback port.
await lobby.bootstrap();
dom.paint();
if(owner.snapshot().lobby.registration!=='registered'||!owner.snapshot().lobby.context?.available)throw Error('LAB_BOOTSTRAP_FAILED '+JSON.stringify(errors));
window.lab={snapshot:()=>({phase:driver.snapshot().phase,busy:owner.snapshot().busy,engine:port()?.state()??{on:false},loadedGame:current?.gameId??null,loads,removals,frames:document.querySelectorAll('#scene iframe').length,mounts,stops,teacherPolls,errors,receipt:driver.snapshot().active?.receipt??null}),pulse:()=>owner.pulse(),disconnect:()=>runtime.disconnect(),expire:()=>runtime.end('normal'),retry:()=>port().retry(),journalState:()=>journal.load(),balance:async()=> (await phone.getContext()).coinBalance};


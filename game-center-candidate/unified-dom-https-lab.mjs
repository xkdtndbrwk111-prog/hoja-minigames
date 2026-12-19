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
let current=null,retiring=null,loads=0,removals=0;
const retirements=[];
const port=()=>current?.port;
function detach(r,reason){
 if(r.detached)return;r.detached=true;clearTimeout(r.drainTimeout);
 if(retiring===r)retiring=null;
 removals++;retirements.push({game:r.gameId,reason,events:r.events??[]});
 try{r.cancel?.()}finally{r.frame.remove()}
}
// Finishing in pointerdown must revoke the engine immediately, but removing
// its browsing context mid-gesture can strand Chromium's touch sequence.
// Keep only the stopped document until the native gesture drains. Never
// prepare another frame while it exists, even if settlement completes.
function release(){
 const r=current;if(!r)return;current=null;
 if(!r.pointers?.size&&!r.touches){detach(r,'idle');return}
 retiring=r;
 r.drainTimeout=setTimeout(()=>detach(r,'bounded-cleanup'),750);
}
function trackInput(r){
 const doc=r.frame.contentDocument;r.pointers=new Set();r.touches=0;r.events=[];
 const record=e=>{r.events.push(e.type);if(r.events.length>20)r.events.shift()};
 const drain=()=>{if(retiring===r&&!r.pointers.size&&!r.touches)setTimeout(()=>{if(retiring===r&&!r.pointers.size&&!r.touches)detach(r,'gesture-end')},0)};
 doc.addEventListener('pointerdown',e=>{record(e);r.pointers.add(e.pointerId)},{capture:true,passive:true});
 for(const name of ['pointerup','pointercancel'])doc.addEventListener(name,e=>{record(e);r.pointers.delete(e.pointerId);drain()},{capture:true,passive:true});
 for(const name of ['touchstart','touchend','touchcancel'])doc.addEventListener(name,e=>{record(e);r.touches=e.touches.length;drain()},{capture:true,passive:true});
}
async function prepare({gameId,attemptId}){
 if(!games.has(gameId)||current||retiring)throw Error('SOLO_ENGINE_PREPARE_LOCKED');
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
    r.port=p;trackInput(r);finish();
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
// Authenticate, recover, and verify before binding any actionable result DOM.
async function bootstrap(){
 try{
  await bridge.refreshContext();
  const restored=driver.snapshot();
  if(restored.active&&restored.phase==='result')await bridge.verifyRestoredResult();
  else if(restored.active)driver.restart();
  await lobby.bootstrap();
  if(owner.snapshot().lobby.registration!=='registered'||!owner.snapshot().lobby.context?.available)throw Error('LAB_BOOTSTRAP_FAILED');
 }catch(e){
  // Fail closed without deleting the local correlation or allowing return.
  // A fresh authenticated reload is the only retry, not a new start.
  const panel=document.createElement('section');panel.id='recoveryHold';panel.setAttribute('role','alert');
  const heading=document.createElement('h1');heading.textContent='지금은 게임을 이용할 수 없어요.';
  const message=document.createElement('p');message.textContent='경기 결과를 확인하고 있어요. 잠시 후 다시 확인해 주세요.';
  const retry=document.createElement('button');retry.type='button';retry.textContent='다시 확인';retry.onclick=()=>location.reload();
  panel.append(heading,message,retry);document.body.replaceChildren(panel);
  return;
 }
 dom=bindCenterDOM({doc:document,owner,registry:createRegistry(),capabilities:()=>new Set(['touch','keyboard','mouse']),soloEnabled:true});
 window.lab={snapshot:()=>({phase:driver.snapshot().phase,busy:owner.snapshot().busy,engine:port()?.state()??{on:false},loadedGame:current?.gameId??null,retirements,retiring:retiring?.gameId??null,loads,removals,frames:document.querySelectorAll('#scene iframe').length,mounts,stops,teacherPolls,errors,receipt:driver.snapshot().active?.receipt??null}),pulse:()=>owner.pulse(),disconnect:()=>runtime.disconnect(),expire:()=>runtime.end('normal'),retry:()=>port().retry(),journalState:()=>journal.load(),balance:async()=> (await phone.getContext()).coinBalance};
}
await bootstrap();

// Loopback fixture only. Existing V0.5 shell + unified owner + actual original
// five original engines. Other modes are exercised separately by existing native tests.
import {createCenterOwner} from './center-owner.mjs';
import {bindCenterDOM} from './center-dom.mjs';
import {createRegistry} from './game-registry.mjs';
import {createLaunchDriver} from './launch-driver.mjs';
import {createPhoneClient,createPhoneClock} from './phone-client.mjs';
import {createPhoneLaunchBridge} from './phone-launch-bridge.mjs';
import {createSameOriginPhoneTransport} from './phone-https-transport.mjs';
import {acquireSoloJournal} from './solo-browser-journal.mjs';
import {createPhoneLobby} from './phone-lobby.mjs';
import {createSoloDeadlineClock,createSoloRuntime} from './solo-runtime.mjs';
if(location.hostname!=='127.0.0.1'||location.protocol!=='https:')throw Error('LAB_ONLY');
let serial=0,mounts=0,stops=0,teacherPolls=0,errors=[],offset=0;
const phone=createPhoneClient({transport:createSameOriginPhoneTransport()});
const mono=()=>performance.now(),clock=createPhoneClock(mono),deadline=createSoloDeadlineClock({phoneNow:clock.now,wallNow:()=>Date.now()+offset});
const journal=await acquireSoloJournal({scope:'a'.repeat(64)});
const driver=createLaunchDriver({journal,clock:deadline.now});
const requestId=()=>crypto.randomUUID().replaceAll('-','');
const lobby=createPhoneLobby({phone,requestId});
const teacher={async pulse(){teacherPolls++},dispose(){}}
const review={snapshot:()=>({choiceReady:false}),dispose(){}};
const frame=document.createElement('iframe');frame.id='soloFrame';frame.title='개인전';frame.hidden=true;frame.style.cssText='width:100%;height:65vh;border:0';document.querySelector('#scene').append(frame);
const games=['stairs','shop','bubble','hockey','dance'];
const frames=new Map();
for(const game of games){
 const f=frame.cloneNode();f.removeAttribute('id');f.hidden=true;document.querySelector('#scene').append(f);
 await new Promise((resolve,reject)=>{f.onload=resolve;f.onerror=reject;f.src='/original-'+game+'.html#solo-original-lab'});
 frames.set(game,f);
}
frame.remove();let current=frames.get('stairs');current.id='soloFrame';
const port=()=>current.contentWindow.__soloOriginalPort;
const bridge=createPhoneLaunchBridge({phone,driver,clock,monotonic:mono});
let runtime,dom;
runtime=createSoloRuntime({driver,bridge,visible:()=>document.visibilityState==='visible',engine:{mount:o=>{mounts++;current.removeAttribute('id');current=frames.get(o.gameId);if(!current)throw Error('UNKNOWN_ENGINE');current.id='soloFrame';current.hidden=false;const x=port().mount({...o,tick:()=>runtime.tick(),onEnd:()=>runtime.end('normal')});return {stop(){stops++;x.stop();current.hidden=true}}}}});
const owner=createCenterOwner({lobby,review,driver,teacher,solo:runtime,doc:document,requestId,paint:()=>dom?.paint(),onError:e=>errors.push(e.message)});
dom=bindCenterDOM({doc:document,owner,registry:createRegistry(),capabilities:()=>new Set(['touch','keyboard','mouse']),soloEnabled:true});
await owner.bootstrap();
if(owner.snapshot().lobby.registration!=='registered'||!owner.snapshot().lobby.context?.available)throw Error('LAB_BOOTSTRAP_FAILED '+JSON.stringify(errors));
window.lab={snapshot:()=>({phase:driver.snapshot().phase,busy:owner.snapshot().busy,engine:port().state(),mounts,stops,teacherPolls,errors,receipt:driver.snapshot().active?.receipt??null}),pulse:()=>owner.pulse(),disconnect:()=>runtime.disconnect(),expire:()=>runtime.end('normal'),retry:()=>port().retry(),journalState:()=>journal.load(),balance:async()=> (await phone.getContext()).coinBalance};


// Registered-only phone transport. The browser document's HTTPS origin is
// the only authority address. No bearer in JavaScript, no URL override,
// no redirects, no automatic retry (including failed or ambiguous mutations).
const operations=new Set(['bootstrap','getRecoveryScope','getContext','listRooms','createRoom','joinRoom','ready','leaveRoom','requestStart','getAttempt','getSettlement','started','reportEnd','getTeacherOffer','getTeacherPreparation','getRoomPreparation','getAdmissionPreparation','admission','getHostBarrier','getHostOutcome']);
const maxBytes=128*1024;
function denied(){return Error('PHONE_WIRE_UNAVAILABLE')}
// Opt-in only: a stale document must not adopt a replacement cookie\'s scope.
export function createGenerationFencedPhoneTransport(){return createSameOriginPhoneTransport({generationFence:true})}
export function createSameOriginPhoneTransport({generationFence=false}={}){
 const origin=globalThis.location?.origin;
 if(globalThis.location?.protocol!=='https:'||!origin||origin==='null')throw denied();
 let scope=null,poisoned=false;
 return async(op,payload)=>{
  if(!operations.has(op)||globalThis.location?.origin!==origin||!payload||payload.version!==1)throw denied();
  if(generationFence&&(poisoned||scope===null&&op!=='getRecoveryScope'))throw denied();
  const expected=scope;
  const target=new URL('/candidate/v1/'+op,origin).href;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
   const body=JSON.stringify(payload);if(new TextEncoder().encode(body).length>16384)throw denied();
   const response=await fetch(target,{method:'POST',credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json','Accept':'application/json',...(generationFence&&expected!==null?{'X-Hoja-Recovery-Scope':expected}:{})},body,signal:controller.signal});
   if(generationFence&&response.status===401)poisoned=true;
   if(!response.ok||response.url!==target||response.redirected||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'')||!response.body)throw denied();
   const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,text='';
   try{for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>maxBytes){await reader.cancel();throw denied()}text+=decoder.decode(value,{stream:true})}text+=decoder.decode()}finally{reader.releaseLock()}
   const result=JSON.parse(text);
   if(generationFence){
    if(poisoned)throw denied();
    if(op==='getRecoveryScope'){
     if(!result||result.version!==1||Object.keys(result).length!==2||typeof result.scope!=='string'||!/^[a-f0-9]{64}$/.test(result.scope)){poisoned=true;throw denied()}
     if(scope!==null&&scope!==result.scope){poisoned=true;throw denied()}
     scope=result.scope;
    }
   }
   return result;
  }catch{throw denied()}finally{clearTimeout(timer)}
 };
}

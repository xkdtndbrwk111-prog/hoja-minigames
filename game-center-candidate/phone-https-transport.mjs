// Registered-only phone transport. The browser document's HTTPS origin is
// the only authority address. No bearer in JavaScript, no URL override,
// no redirects, no automatic retry (including failed or ambiguous mutations).
const operations=new Set(['bootstrap','getRecoveryScope','getContext','listRooms','createRoom','joinRoom','ready','leaveRoom','requestStart','getAttempt','getSettlement','started','reportEnd','getTeacherOffer','getTeacherPreparation','getRoomPreparation','getAdmissionPreparation','admission','getHostBarrier','getHostOutcome']);
const maxBytes=128*1024;
function denied(){return Error('PHONE_WIRE_UNAVAILABLE')}
export function createSameOriginPhoneTransport(){
 const origin=globalThis.location?.origin;
 if(globalThis.location?.protocol!=='https:'||!origin||origin==='null')throw denied();
 return async(op,payload)=>{
  if(!operations.has(op)||globalThis.location?.origin!==origin||!payload||payload.version!==1)throw denied();
  const target=new URL('/candidate/v1/'+op,origin).href;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
   const body=JSON.stringify(payload);if(new TextEncoder().encode(body).length>16384)throw denied();
   const response=await fetch(target,{method:'POST',credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json','Accept':'application/json'},body,signal:controller.signal});
   if(!response.ok||response.url!==target||response.redirected||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')||'')||!response.body)throw denied();
   const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,text='';
   try{for(;;){const {value,done}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>maxBytes){await reader.cancel();throw denied()}text+=decoder.decode(value,{stream:true})}text+=decoder.decode()}finally{reader.releaseLock()}
   return JSON.parse(text);
  }catch{throw denied()}finally{clearTimeout(timer)}
 };
}

// One WS connection per seat. No input replay after ambiguous ACK or reconnect.
import {createRosterDecoder,createFieldDecoder} from './match-wire.mjs';
export function createMatchTransport({url,sessionId,playerToken,onView=()=>{},onStatus=()=>{},WebSocket:WS=globalThis.WebSocket}={}){
 if(!url||!sessionId||!playerToken||!WS)throw Error('invalid transport');
 let ws=null,closed=false,ready=false,retry=0,reconnect=null,authTimer=null,serial=0,epoch=0,revision=-1,terminal=false;const pending=new Map(),decoder=createRosterDecoder(),fieldDecoder=createFieldDecoder();
 const status=s=>{onStatus(s);};
 function failPending(){for(const p of pending.values()){clearTimeout(p.timer);p.reject(Error('connection lost'));}pending.clear();}
 function connect(){if(closed||terminal)return;const mine=++epoch;ready=false;decoder.reset();fieldDecoder.reset();status('connecting');const sock=new WS(url);ws=sock;
  authTimer=setTimeout(()=>sock.close(),5000);
  sock.addEventListener('open',()=>{if(mine===epoch)sock.send(JSON.stringify({type:'hello',version:1,sessionId,playerToken,rosterCache:true,rosterPatch:true,fieldDelta:true}));});
  sock.addEventListener('message',e=>{
   if(mine!==epoch||closed)return;let m;try{m=JSON.parse(String(e.data));}catch{sock.close();return;}
   if(m.type==='fatal'){terminal=true;status('unauthorized');sock.close();return;}
   if(m.type==='welcome'){clearTimeout(authTimer);ready=true;retry=0;status('connected');}
   if((m.type==='welcome'||m.type==='state'||m.type==='ack')&&ready&&m.view?.sessionId===sessionId&&Number.isSafeInteger(m.view.revision)){try{m.view=fieldDecoder.decode(decoder.decode(m.view));}catch{sock.close();return;}if(m.view.revision>revision){revision=m.view.revision;onView(m.view);}}
   if(m.type==='ack'){const p=pending.get(m.requestId);if(p){pending.delete(m.requestId);clearTimeout(p.timer);p.resolve({accepted:m.accepted===true,view:m.view});}}
  });
  sock.addEventListener('error',()=>{if(mine===epoch)status('reconnecting');});
  sock.addEventListener('close',e=>{if(mine!==epoch)return;clearTimeout(authTimer);ready=false;failPending();if(closed||terminal)return;if(e.code===4001){terminal=true;status('replaced');return;}if(e.code===4003){terminal=true;status('unauthorized');return;}status('reconnecting');const delay=Math.min(4000,250*2**Math.min(retry++,4));reconnect=setTimeout(connect,delay);});
 }
 function request(type,payload){
  if(!ready||!ws||ws.readyState!==1)return Promise.reject(Error('not connected'));
  const requestId=++serial;return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(requestId);reject(Error('ack timeout'));ws?.close();},3000);pending.set(requestId,{resolve,reject,timer});
   try{ws.send(JSON.stringify({...payload,type,requestId}));}catch(e){pending.delete(requestId);clearTimeout(timer);reject(e);}
  });
 }
 return {start(){if(!ws&&!closed)connect();},choose:async payload=>(await request('choice',payload)).view,input:payload=>request('input',payload),get connected(){return ready;},close(){closed=true;ready=false;epoch++;clearTimeout(reconnect);clearTimeout(authTimer);failPending();ws?.close();ws=null;status('closed');}};
}

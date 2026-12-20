// Test-only native WebSocket fixture; never loaded by host-entry or production.
// Keep the trusted synthetic controller and browser-facing participant surface distinct.
import './host-compat.mjs';
import {G5HockeyClassProbe} from './g5-hockey-class-probe.mjs';
globalThis.hojaG5SocketProbe=raw=>{
 const config=JSON.parse(raw),cls=new G5HockeyClassProbe(config);
 const peers=new Map(),byId=new Map(),claims=new Map();
 let started=false;
 const good=(body=null,frames=[],close=[])=>({ok:true,body,frames,close,lagMs:0});
 const bad=()=>({ok:false,error:'probe rejected',frames:[],close:[],lagMs:0});
 const frame=(key,type,view)=>({key,message:JSON.stringify({type,view})});
 const sid=cls.sessionId;
 const view=p=>started?{...cls.view(p.token),selfId:p.id}:{phase:'waiting',selfId:p.id};
 function disconnect(key){
  const p=peers.get(key);peers.delete(key);
  if(p&&byId.get(p.id)===key){byId.delete(p.id);if(started)cls.presence(p.token,false);}
 }
 function dispatch(c){
  const m=c.message??{};
  switch(c.op){
   // Synthetic trusted controller only. Never dispatched by matchHost.servePeer.
   case 'teacherStatus':return good({sessionId:sid,joined:cls.joined().length,connected:byId.size,started});
   case 'scopedSeat':{
    if(started||m.sessionId!==sid||m.classId!=='A'||!/^[a-f0-9]{48}$/.test(m.requestId)||!Number.isSafeInteger(m.number))return bad();
    const old=claims.get(m.requestId);if(old)return old.number===m.number?good(old.reply):bad();
    const now=Math.floor(c.now),p=cls.redeemHuman(cls.issueHuman(m.number,now),now);
    const reply={...p,sessionId:sid};claims.set(m.requestId,{number:m.number,reply});return good(reply);
   }
   case 'prepare':{
    if(started||m.sessionId!==sid||byId.size!==config.roster.length)return bad();
    cls.start();started=true;return good(cls.topology());
   }
   case 'tick':{
    if(!started||!Number.isSafeInteger(m.steps)||m.steps<1||m.steps>500)return bad();
    for(let i=0;i<m.steps;i++)cls.step();return good();
   }
   case 'probeView':{
    if(!started)return bad();const p=cls.authenticateHuman(m.playerToken);return good(view({token:m.playerToken,id:p.id}));
   }
   case 'probeStop':if(!started)return bad();cls.stopForProbe();return good(cls.results());
   // Actual native WS path: connection key is owned by the Go matchHost.
   case 'hello':{
    if(m.type!=='hello'||m.version!==1||m.sessionId!==sid)return bad();
    const self=cls.authenticateHuman(m.playerToken),old=byId.get(self.id);
    if(old)peers.delete(old);
    const p={id:self.id,token:m.playerToken,last:0};
    peers.set(c.key,p);byId.set(self.id,c.key);
    if(started){cls.resetInput(p.token);cls.presence(p.token,true);}
    return good(null,[frame(c.key,'welcome',view(p))],old?[old]:[]);
   }
   case 'disconnect':disconnect(c.key);return good();
   case 'message':{
    const p=peers.get(c.key);
    if(!started||!p||byId.get(p.id)!==c.key||m.type!=='input'||!Number.isSafeInteger(m.requestId)||m.requestId<=p.last)return bad();
    p.last=m.requestId;const accepted=cls.command(p.token,m.input);
    return good(null,[{key:c.key,message:JSON.stringify({type:'ack',requestId:m.requestId,accepted})}]);
   }
   default:return bad();
  }
 }
 return raw=>{try{return JSON.stringify(dispatch(JSON.parse(raw)))}catch{return JSON.stringify(bad())}};
};

// Same canonical room, admission and wire logic as Node. Only Go may invoke this bridge.
import './host-compat.mjs';
import {MatchRoom} from '../platform/match-room.mjs';
import {bubbleGame} from '../advanced/bubble-game.mjs';
import {createRosterEncoder,createFieldEncoder} from '../platform/match-wire.mjs';
import {B_SKILLS} from '../../src/shared/bubble-rules.mjs';
globalThis.hojaCreateRoom=raw=>{
 const config=JSON.parse(raw),room=new MatchRoom({classes:config.classes,capacity:config.capacity,game:bubbleGame(config.options),nicknameCheck:s=>globalThis.hojaNicknameCheck(s)}),peers=new Map(),bySeat=new Map();
 let reportedRound=0;
 const result=(body,frames=[],close=[])=>({ok:true,body,frames,close});
 const error=message=>({ok:false,error:message,frames:[],close:[]});
 function disconnect(key){const p=peers.get(key);if(!p)return;if(bySeat.get(p.id)===key)bySeat.delete(p.id);peers.delete(key);}
 function frame(p,type,extra={},baseline=false,batch=null){
  if(p.round!==room.round){p.after=0;p.fieldAfter=0;}
  const v=room.view(p.id,{after:baseline?Number.MAX_SAFE_INTEGER:p.after,fieldAfter:baseline?Number.MAX_SAFE_INTEGER:p.fieldAfter,batch});
  let wire=p.roster?p.roster.encode(v,{baseline}):v;if(p.field)wire=p.field.encode(wire,{baseline});
  p.after=v.eventSeq??0;p.fieldAfter=v.field?.eventSeq??0;p.round=v.round;
  return {key:p.key,message:JSON.stringify({type,...extra,view:wire})};
 }
 function broadcast(){const batch={};return [...peers.values()].map(p=>frame(p,'state',{},false,batch));}
 function dispatch(c){
  const m=c.message??{};
  switch(c.op){
   case 'invitations':return result({sessionId:room.sessionId,classes:room.invitations()});
   case 'status':return result({phase:room.phase,round:room.round,connected:peers.size,roster:room.roster(),lagMs:room.lag,fault:null});
   case 'invitation':try{return result(room.available(m.entryToken));}catch(e){return error(String(e.message));}
   case 'join':try{return result(room.claim(m));}catch(e){return error(String(e.message));}
   case 'prepare':{let body;try{body=room.prepare(c.now,m.delayMs);}catch(e){return error(String(e.message));}return result(body,broadcast());}
   case 'tick':room.advance(c.now);return result(null);
   case 'broadcast':room.advance(c.now);return result(null,broadcast());
   case 'disconnect':disconnect(c.key);return result(null);
   case 'hello':{
    if(m.type!=='hello'||m.version!==1||m.sessionId!==room.sessionId)return error('unauthorized');
    let seat;try{seat=room.authenticate(m.playerToken);}catch{return error('unauthorized');}
    room.advance(c.now);const old=bySeat.get(seat.id);if(old)disconnect(old);
    const p={key:c.key,id:seat.id,round:0,after:0,fieldAfter:0,lastRequest:0,roster:m.rosterCache===true?createRosterEncoder({patch:m.rosterPatch===true}):null,field:m.fieldDelta===true?createFieldEncoder():null};
    peers.set(c.key,p);bySeat.set(seat.id,c.key);return result(null,[frame(p,'welcome',{},true)],old?[old]:[]);
   }
   case 'message':{
    const p=peers.get(c.key);if(!p||bySeat.get(p.id)!==c.key||!Number.isSafeInteger(m.requestId)||m.requestId<=p.lastRequest||!['choice','input'].includes(m.type))return error('invalid request');
    p.lastRequest=m.requestId;
    const accepted=m.type==='choice'?room.choose(p.id,{round:m.round,character:m.character},c.now):room.command(p.id,{round:m.round,seq:m.seq,action:m.action,angle:m.angle,slot:m.slot},c.now);
    return result(null,[frame(p,'ack',{requestId:m.requestId,accepted})]);
   }
   default:throw Error('unknown host operation');
  }
 }
 return raw=>{
  const c=JSON.parse(raw),reply=dispatch(c);
  // Completed outcomes are handed to the native host before any final frame is queued.
  if((room.phase==='finished'&&room.round>reportedRound)||c.op==='prepare'){
   const completed=room.history().filter(x=>x.round>reportedRound);
   if(completed.length){reply.completed=completed.map(result=>({sessionId:room.sessionId,result}));reportedRound=completed[completed.length-1].round;}
  }
  reply.lagMs=room.lag;return JSON.stringify(reply);
 };
};

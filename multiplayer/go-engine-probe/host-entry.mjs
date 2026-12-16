// Same canonical room, admission and wire logic as Node. Only Go may invoke this bridge.
import './host-compat.mjs';
import {MatchRoom} from '../platform/match-room.mjs';
import {hockeyGame} from './hockey-game.mjs';
import {bubbleGame} from '../advanced/bubble-game.mjs';
import {extraGame,EXTRA_GAMES} from '../platform/extra-native-games.mjs';
import {createRosterEncoder,createFieldEncoder} from '../platform/match-wire.mjs';
import {B_SKILLS} from '../../src/shared/bubble-rules.mjs';
import {CLASS_COLORS} from '../platform/admission.mjs';
globalThis.hojaCreateRoom=raw=>{
 const config=JSON.parse(raw),gameId=config.gameId??'puzzle-bubble',hockey=gameId==='air-hockey',extra=gameId!=='puzzle-bubble',makeRoom=(classes,options,scoped=false)=>new MatchRoom({classes,capacity:config.capacity,scoped,game:hockey?hockeyGame({stage:'basic',seed:options.seed,bufferMs:25}):extra?extraGame(gameId,classes.reduce((n,c)=>n+c.numbers.length,0)):bubbleGame(options),nicknameCheck:s=>globalThis.hojaNicknameCheck(s)}),peers=new Map(),bySeat=new Map();
 let room=makeRoom(config.classes,config.options,config.scoped===true),settings={classes:config.classes.map(c=>({id:c.id,label:c.label,capacity:c.numbers.length})),mode:config.options.mode,durationMs:config.options.durationMs,expected:null};
 const coop=extra&&!hockey&&EXTRA_GAMES[gameId].mode==='coop';
 let reportedRound=0,reservation=null,scoped=config.scoped===true;const scopedClaims=new Map();
 const result=(body,frames=[],close=[])=>({ok:true,body,frames,close});
 const error=message=>({ok:false,error:message,frames:[],close:[]});
 function disconnect(key){const p=peers.get(key);if(!p)return;if(bySeat.get(p.id)===key){bySeat.delete(p.id);if(hockey)room.presence(p.id,false);}peers.delete(key);}
 function frame(p,type,extra={},baseline=false,batch=null){
  if(p.round!==room.round){p.after=0;p.fieldAfter=0;}
  const v=room.view(p.id,{after:baseline?Number.MAX_SAFE_INTEGER:p.after,fieldAfter:baseline?Number.MAX_SAFE_INTEGER:p.fieldAfter,batch,online:room.phase==='waiting'?(batch?(batch.online??=new Set(bySeat.keys())):new Set(bySeat.keys())):null});
  // Only authenticated peers of the locked two-seat hockey match. No names
  // in open invitation/discovery or other duels; no credential fields.
  if(hockey&&!room.admissionOpen){
   const named=batch?(batch.duelIdentity??=room.teacherRoster().map(({id,classId,classLabel,color,number,name})=>({id,classId,classLabel,color,number,name}))):room.teacherRoster().map(({id,classId,classLabel,color,number,name})=>({id,classId,classLabel,color,number,name}));
   if(named.length===2&&named[v.side]?.id===p.id)v.duelIdentity=named;
  }
  let wire=p.roster?p.roster.encode(v,{baseline}):v;if(p.field)wire=p.field.encode(wire,{baseline});
  p.after=v.eventSeq??0;p.fieldAfter=v.field?.eventSeq??0;p.round=v.round;
  return {key:p.key,message:JSON.stringify({type,...extra,view:wire})};
 }
 function broadcast(){const batch={};return [...peers.values()].map(p=>frame(p,'state',{},false,batch));}
 function dispatch(c){
  const m=c.message??{};
  switch(c.op){
   case 'setup':{
    if(hockey)return error('hockey loopback candidate uses fixed two-seat lobby');
    if(m.scoped!==undefined&&(typeof m.scoped!=='boolean'||m.scoped&&(!m.reservationId||m.mode!=='individual'||m.classes?.length!==1||!Array.isArray(m.classes[0].roster))))return error('invalid scoped setup');
    if(extra&&(m.gameId!==gameId||m.reservationId===undefined||m.mode!=='individual'||m.durationMs!==EXTRA_GAMES[gameId].durationMs))return error('unsupported extra game setup');
    if(!extra&&m.gameId!==undefined&&m.gameId!==gameId)return error('wrong game');
    const bound=m.reservationId!==undefined;if(bound&&(!/^[a-f0-9]{48}$/.test(m.reservationId)||m.reservationId===m.sessionId||!/^[a-f0-9]{64}$/.test(c.setupDigest??'')))return error('invalid reservation');
    if(reservation){if(bound&&m.reservationId===reservation.reservationId&&m.sessionId===reservation.priorSessionId&&c.setupDigest===reservation.setupDigest)return result({...reservation,sessionId:room.sessionId,hostBoot:config.hostBoot});return error('reservation conflict');}
    if(m.sessionId!==room.sessionId||room.roster().length||room.startAt!==null||room.phase!=='waiting'||peers.size)return error('setup locked or stale session');
    if(!['individual','class'].includes(m.mode)||!Array.isArray(m.classes)||m.classes.length!==(m.mode==='class'?2:1)||!Number.isInteger(m.durationMs)||m.durationMs<10000||m.durationMs>300000)return error('invalid settings');
    let total=0;const classes=[];for(const [i,c] of m.classes.entries()){if(!c||typeof c.label!=='string'||!Number.isInteger(c.capacity)||c.capacity<1||c.capacity>150)return error('invalid class');const linked=c.roster!==undefined;if(linked&&(!Array.isArray(c.roster)||c.roster.length!==c.capacity||c.roster.some(r=>!r||typeof r!=='object')))return error('invalid linked roster');total+=c.capacity;classes.push({id:String.fromCharCode(65+i),label:c.label,color:CLASS_COLORS[i],numbers:linked?c.roster.map(r=>r.number):Array.from({length:c.capacity},(_,j)=>j+1),...(linked?{roster:c.roster.map(r=>({number:r.number,name:r.name}))}:{})});}
    if(total<2||total>config.capacity||m.scoped===true&&extra&&(total>22||m.expected!==total)||coop&&m.expected!==null&&m.expected!==total||!(m.expected===null||Number.isInteger(m.expected)&&m.expected>=2&&m.expected<=total))return error('invalid capacity or expected count');
    try{room=makeRoom(classes,{...config.options,mode:m.mode,durationMs:m.durationMs},m.scoped===true);scoped=m.scoped===true;scopedClaims.clear();}catch(e){return error(String(e.message));}
    settings={classes:classes.map(c=>({id:c.id,label:c.label,capacity:c.numbers.length,...(c.roster?{roster:c.roster}: {})})),mode:m.mode,durationMs:m.durationMs,expected:m.expected};reportedRound=0;if(bound){reservation={reservationId:m.reservationId,priorSessionId:m.sessionId,setupDigest:c.setupDigest};return result({...reservation,sessionId:room.sessionId,hostBoot:config.hostBoot});}return result({sessionId:room.sessionId});
   }
   case 'rearm':{
    // Native control invokes only after checking the original durable result ACK.
    if(extra&&(!scoped||hockey)||!reservation||m.reservationId!==reservation.reservationId||m.sessionId!==room.sessionId||room.phase!=='finished'||reportedRound!==room.round)return error('rearm locked');
    const oldKeys=[...peers.keys()];let next;try{next=makeRoom(config.classes,config.options);}catch(e){return error(String(e.message));}
    peers.clear();bySeat.clear();room=next;settings={classes:config.classes.map(c=>({id:c.id,label:c.label,capacity:c.numbers.length})),mode:config.options.mode,durationMs:config.options.durationMs,expected:null};reportedRound=0;reservation=null;scoped=false;scopedClaims.clear();
    return result({sessionId:room.sessionId},[],oldKeys);
   }
   case 'poolDisplay':{
    if(extra){
     if(!reservation)return error('extra game pool display not qualified');
     const board=room.scoreboard(),roster=room.roster(),players=new Map((board?.players??[]).map(p=>[p.id,p]));
     const rows=roster.map(p=>({number:p.number,status:room.phase==='waiting'?'waiting':room.phase==='finished'?'finished':coop?'cooperating':'racing',score:coop||room.phase==='waiting'?0:players.get(p.id)?.score,connected:bySeat.has(p.id)})).sort((a,b)=>a.number-b.number);
     if(rows.some(p=>!Number.isSafeInteger(p.score)||p.score<0))return error('race projection unavailable');
     const metrics=coop&&room.phase!=='waiting'?Object.fromEntries((board?.metrics??[]).map(m=>[m.key,m.value])):null;
     if(coop&&room.phase!=='waiting'&&(Object.keys(metrics).length!==(gameId==='fish-bread'?4:3)||Object.values(metrics).some(v=>!Number.isSafeInteger(v)||v<0)))return error('cooperative projection unavailable');
     return result({schema:2,gameId,reservationId:reservation.reservationId,sessionId:room.sessionId,hostBoot:config.hostBoot,phase:room.phase,round:room.round,remainingMs:board?.remainingMs==null?null:Math.max(0,Math.ceil(board.remainingMs)),...(coop?{metrics}:{}),classes:[{slot:1,capacity:settings.classes[0].capacity,joined:rows.length,connected:rows.filter(p=>p.connected).length,alive:0,support:0,out:0,score:rows.reduce((n,p)=>n+p.score,0),students:rows}]});
    }
    if(!reservation)return error('not bound');
    const board=room.scoreboard(),roster=room.roster(),players=new Map((board?.players??[]).map(p=>[p.id,p]));
    const classes=settings.classes.map((cls,i)=>{const seats=roster.filter(p=>p.classId===cls.id);let alive=0,support=0,out=0,score=0;for(const p of seats){const q=players.get(p.id);if(q?.status==='alive')alive++;else if(q?.status==='support')support++;else if(q?.status==='out')out++;score+=Number.isSafeInteger(q?.score)&&q.score>=0?q.score:0;}return {slot:i+1,capacity:cls.capacity,joined:seats.length,connected:seats.filter(p=>bySeat.has(p.id)).length,alive,support,out,score,students:seats.map(p=>{const q=players.get(p.id);return {number:p.number,status:q?.status??'waiting',score:Number.isSafeInteger(q?.score)&&q.score>=0?q.score:0,connected:bySeat.has(p.id)};}).sort((a,b)=>a.number-b.number)};});
    return result({schema:1,reservationId:reservation.reservationId,sessionId:room.sessionId,hostBoot:config.hostBoot,phase:room.phase,round:room.round,remainingMs:board?.remainingMs==null?null:Math.max(0,Math.ceil(board.remainingMs)),classes});
   }
   case 'teacherStatus':return result({hostBoot:config.hostBoot,reservation:reservation?{...reservation}:null,sessionId:room.sessionId,phase:room.phase,round:room.round,startAt:room.startAt,admissionOpen:room.admissionOpen,capacity:config.capacity,settings,roster:room.teacherRoster().map(p=>({...p,connected:bySeat.has(p.id)})),connected:bySeat.size,lagMs:room.lag,scoreboard:room.scoreboard()});
   case 'invitations':if(scoped)return error('shared invitation disabled');return result({sessionId:room.sessionId,classes:room.invitations()});
   case 'scopedSeat':{
    if(!scoped||(!reservation&&!hockey)||m.sessionId!==room.sessionId||m.classId!=='A'||!Number.isSafeInteger(m.number)||m.number<1||m.number>150||!/^[a-f0-9]{48}$/.test(m.requestId))return error('scoped seat unavailable');
    const now=Math.floor(c.now),old=scopedClaims.get(m.requestId);
    try{if(old){if(old.number!==m.number||now>=old.expiresAt)return error('scoped seat expired or conflicting');room.authenticate(old.reply.playerToken);return result(old.reply);}
     if(!room.admissionOpen||scopedClaims.size>=150)return error('scoped seat unavailable');
     const ticket=room.issueSeat({classId:m.classId,number:m.number,now,expiresAt:now+60000});const reply=room.redeemSeat({sessionId:ticket.sessionId,seatTicket:ticket.seatTicket,now});scopedClaims.set(m.requestId,{number:m.number,expiresAt:ticket.expiresAt,reply});return result(reply);
    }catch{return error('scoped seat unavailable');}
   }
   case 'status':return result({phase:room.phase,round:room.round,connected:peers.size,roster:room.roster(),lagMs:room.lag,fault:null});
   case 'invitation':try{return result(room.available(m.entryToken));}catch(e){return error(String(e.message));}
   case 'join':try{return result(room.claim(m));}catch(e){return error(String(e.message));}
   case 'self':try{return result(room.self(m));}catch(e){return error(String(e.message));}
   case 'correct':try{return result(room.correct(m));}catch(e){return error(String(e.message));}
   case 'release':{let body;try{body=room.release(m);}catch(e){return error(String(e.message));}const old=bySeat.get(m.id);if(old)disconnect(old);return {...result(body),revoked:old?[old]:[]};}
   case 'prepare':{if(scoped&&(room.roster().length!==settings.classes[0].capacity||bySeat.size!==settings.classes[0].capacity))return error('all scoped seats must be connected');if(hockey&&(room.roster().length!==2||bySeat.size!==2))return error('both duel seats must be connected');if(coop&&reservation&&(room.roster().length!==settings.classes[0].capacity||bySeat.size!==settings.classes[0].capacity))return error('all cooperative seats must be connected');if(reservation&&(m.sessionId!==room.sessionId||room.phase!=='waiting'||room.startAt!==null))return error('bound round already started or stale');if(m.sessionId!==undefined&&m.sessionId!==room.sessionId)return error('stale session');let body;try{body=room.prepare(c.now,m.delayMs);}catch(e){return error(String(e.message));}return result(body,broadcast());}
   case 'tick':room.advance(c.now);return result(null);
   case 'broadcast':room.advance(c.now);return result(null,broadcast());
   case 'disconnect':disconnect(c.key);return result(null);
   case 'hello':{
    if(m.type!=='hello'||m.version!==1||m.sessionId!==room.sessionId)return error('unauthorized');
    let seat;try{seat=room.authenticate(m.playerToken);}catch{return error('unauthorized');}
    room.advance(c.now);const old=bySeat.get(seat.id);if(old){if(hockey){peers.delete(old);bySeat.delete(seat.id);}else disconnect(old);}
    const p={key:c.key,id:seat.id,round:0,after:0,fieldAfter:0,lastRequest:0,roster:m.rosterCache===true?createRosterEncoder({patch:m.rosterPatch===true}):null,field:m.fieldDelta===true?createFieldEncoder():null};
    peers.set(c.key,p);bySeat.set(seat.id,c.key);if(hockey){room.resetInput(seat.id);room.presence(seat.id,true);}return result(null,[frame(p,'welcome',hockey?{inputSequenceStart:0,presentationVersion:2}:{},true)],old?[old]:[]);
   }
   case 'message':{
    const p=peers.get(c.key);if(!p||bySeat.get(p.id)!==c.key||!Number.isSafeInteger(m.requestId)||m.requestId<=p.lastRequest||!['choice','input'].includes(m.type))return error('invalid request');
    p.lastRequest=m.requestId;
    const accepted=m.type==='choice'?room.choose(p.id,{round:m.round,character:m.character},c.now):hockey?(m.round===room.round&&room.command(p.id,m.input,c.now)):room.command(p.id,extra?{round:m.round,seq:m.seq,action:m.action}:{round:m.round,seq:m.seq,action:m.action,angle:m.angle,slot:m.slot},c.now);
    if(hockey&&m.type==='input')return result(null,[{key:p.key,message:JSON.stringify({type:'ack',requestId:m.requestId,accepted})}]);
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

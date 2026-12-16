import {scopedGameMap,extraCapacity} from './scoped-game-map.mjs';
// UI-only registration and room controller. Session authority stays in PhoneClient transport.
// No durable identity, QR capability, credential, room or balance stored by this controller.
const clone=x=>JSON.parse(JSON.stringify(x));
const check=(v,m)=>{if(!v)throw Error(m)};
export function createPhoneLobby({phone,requestId,extraScopedGames=false,games=Object.keys(scopedGameMap(extraScopedGames))}){
 const gameMap=scopedGameMap(extraScopedGames);
 let s={registration:'unknown',self:null,context:null,choices:[],rosterRevision:null,selection:null,stage:'bootstrap',gameId:null,rooms:[],room:null,busy:false,message:null,unknownGame:null};
 const snap=()=>clone(s),clearEnrollment=()=>{s.choices=[];s.rosterRevision=null;s.selection=null};
 const clearRoom=()=>{s.context=null;s.rooms=[];s.room=null;s.gameId=null};
 async function run(fn){check(!s.busy,'LOBBY_BUSY');s.busy=true;s.message=null;try{await fn()}catch(e){s.message=e.message==='PHONE_UNKNOWN'?'연결을 확인하고 다시 조회해 주세요.':'정보를 확인할 수 없어요. 다시 조회해 주세요.';throw e}finally{s.busy=false}return snap()}
 async function boot(){
  s.registration='unknown';s.self=null;clearEnrollment();clearRoom();s.stage='bootstrap';
  const b=await phone.bootstrap();s.registration=b.registration;s.self=b.self;s.stage=b.registration==='registered'?'center':b.registration==='unregistered'?'enroll':'closed';
  if(b.registration==='registered'){s.stage='closed';s.context=await phone.getContext();if(!s.context.available)s.stage='closed';else if(s.context.self.number!==s.self.number||s.context.self.displayName!==s.self.displayName){clearRoom();s.stage='closed';throw Error('SELF_MISMATCH')}else s.stage='center'}
 }
 function bootstrap(){return run(boot)}
 function registrationList(capability){return run(async()=>{check(s.registration==='unregistered'&&s.stage==='enroll','REGISTRATION_LOCKED');clearEnrollment();const r=await phone.registrationList({requestId:requestId(),registrationCapability:capability});if(r.state==='denied'){s.message='등록할 수 없어요. 선생님께 확인해 주세요.';return}s.choices=r.choices;s.rosterRevision=r.rosterRevision;s.stage='choose'})}
 function choose(selectionId){check(!s.busy&&s.stage==='choose','REGISTRATION_LOCKED');const c=s.choices.find(x=>x.selectionId===selectionId);check(c,'INVALID_SELECTION');s.selection=c;s.stage='confirm';return snap()}
 function back(){check(!s.busy&&s.stage==='confirm','REGISTRATION_LOCKED');s.selection=null;s.stage='choose';return snap()}
 function confirm(){return run(async()=>{check(s.stage==='confirm'&&s.selection&&s.rosterRevision,'REGISTRATION_LOCKED');const chosen=s.selection;
  // Never resubmit confirmation automatically after an ambiguous response.
  s.stage='confirming';try{const r=await phone.registrationConfirm({requestId:requestId(),selectionId:chosen.selectionId,rosterRevision:s.rosterRevision,confirmed:true});if(r.state==='registered')check(r.self.number===chosen.number&&r.self.displayName===chosen.displayName,'SELF_MISMATCH');await boot();if(r.state==='denied')s.message='등록할 수 없어요. 선생님께 확인해 주세요.'}
  catch(e){clearEnrollment();s.registration='unknown';s.self=null;s.stage='bootstrap';if(e.message==='PHONE_UNKNOWN'){await boot();if(s.registration!=='registered')s.message='등록 결과를 확인해 주세요.'}else throw e}
 })}
 function allowed(game){return s.registration==='registered'&&s.stage==='center'&&s.context?.available&&games.includes(game)&&Object.hasOwn(gameMap,game)&&s.context.quotes.some(q=>q.gameId===game&&q.mode==='friends')}
 async function readRooms(game){const r=await phone.listRooms({gameId:game,scope:'class'});s.rooms=r.rooms;s.room=r.rooms.find(x=>x.members.some(m=>m.self))??null;s.gameId=game;s.unknownGame=null}
 function list(game){return run(async()=>{check(allowed(game),'ROOM_LOCKED');check((!s.room||s.room.gameId===game)&&(!s.unknownGame||s.unknownGame===game),'ROOM_RESYNC_REQUIRED');await readRooms(game)})}
 async function mutate(op,input,game){
  check(allowed(game)&&!s.unknownGame,'ROOM_LOCKED');s.unknownGame=game;
  try{await phone[op]({requestId:requestId(),...input})}catch(e){s.message='방 상태를 다시 확인해 주세요.'}
  // Mutations can replay an old snapshot; only listRooms can resync. If the read
  // fails, keep the game locked and never send another mutation automatically.
  await readRooms(game);
 }
 function create(capacity=2){return run(async()=>{check(s.gameId&&!s.room&&(extraCapacity(s.gameId,capacity,extraScopedGames)||['bubble','hockey'].includes(s.gameId)&&capacity===2),'ROOM_LOCKED');await mutate('createRoom',{gameId:s.gameId,capacity},s.gameId)})}
 function join(roomId){return run(async()=>{const r=s.rooms.find(x=>x.roomId===roomId);check(!s.room&&r&&r.memberCount<r.capacity,'ROOM_LOCKED');await mutate('joinRoom',{roomId:r.roomId,expectedRevision:r.revision},r.gameId)})}
 function ready(value){return run(async()=>{const r=s.room;check(r&&typeof value==='boolean','ROOM_LOCKED');await mutate('ready',{roomId:r.roomId,expectedRevision:r.revision,ready:value},r.gameId)})}
 function leave(){return run(async()=>{const r=s.room;check(r,'ROOM_LOCKED');await mutate('leaveRoom',{roomId:r.roomId,expectedRevision:r.revision},r.gameId)})}
 return Object.freeze({snapshot:snap,bootstrap,registrationList,choose,back,confirm,list,create,join,ready,leave});
}

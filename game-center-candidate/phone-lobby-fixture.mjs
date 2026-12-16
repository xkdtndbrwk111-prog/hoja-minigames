// Fixture transport for the registration/room review. No real server or student records.
// Shares one synthetic class among independent clients only within the test process.
const copy=x=>JSON.parse(JSON.stringify(x));
const self=(number,displayName)=>({number,displayName});
export function createLobbyFixture({context,registered=false}){
 const students=[{selectionId:'b'.repeat(64),...self(7,'가상학생')},{selectionId:'c'.repeat(64),...self(12,'가상학생')}];
 const revision='a'.repeat(64),bindings=new Map(),claims=new Set(),rooms=new Map(),replays=new Map(),calls=[];let serial=0;
 if(registered)bindings.set('browser-a',students[0]);
 const view=(r,client,list=false)=>({roomId:r.roomId,gameId:r.gameId,capacity:r.capacity,memberCount:r.members.length,revision:r.revision,state:r.state,owner:r.owner===client,members:list&&!r.members.some(m=>m.client===client)?[]:r.members.filter(()=>r.members.some(m=>m.client===client)).map(m=>({...self(m.number,m.displayName),ready:m.ready,self:m.client===client}))});
 const bound=c=>{const x=bindings.get(c);if(!x)throw Error('AUTH');return x};
 const denied=reason=>({version:1,state:'denied',reason});
 function transport(client){
  return async(op,q)=>{
   calls.push({client,op,request:op==='registrationList'?{version:1,requestId:q.requestId}:copy(q)});
   if(q.version!==1)throw Error('VERSION');
   if(op==='bootstrap'){const x=bindings.get(client);return {version:1,registration:x?'registered':'unregistered',serverNowMs:context.serverNowMs,self:x?self(x.number,x.displayName):null}}
   if(op==='registrationList'){if(bindings.has(client))return denied('ALREADY_REGISTERED');if(q.registrationCapability!=='fixture-qr')return denied('REGISTRATION_CLOSED');claims.add(client);return {version:1,state:'ready',rosterRevision:revision,choices:students.filter(x=>![...bindings.values()].some(s=>s.selectionId===x.selectionId))}}
   if(op==='registrationConfirm'){if(!claims.has(client)||q.rosterRevision!==revision||!q.confirmed)return denied('ROSTER_CHANGED');const x=students.find(x=>x.selectionId===q.selectionId);if(!x||[...bindings.values()].some(s=>s.selectionId===x.selectionId))return denied('INVALID_SELECTION');bindings.set(client,x);claims.delete(client);return {version:1,state:'registered',self:self(x.number,x.displayName)}}
   const x=bound(client);
   if(op==='getContext')return {...copy(context),self:self(x.number,x.displayName)};
   if(op==='listRooms'){if(q.scope!=='class')throw Error('SCOPE');return {version:1,rooms:[...rooms.values()].filter(r=>r.state==='open'&&r.gameId===q.gameId).map(r=>view(r,client,true))}}
   if(!['createRoom','joinRoom','ready','leaveRoom'].includes(op))throw Error('UNIMPLEMENTED');
   const key=client+':'+q.requestId,fp=JSON.stringify([op,q]),old=replays.get(key);if(old){if(old.fp!==fp)throw Error('CONFLICT');return copy(old.result)}
   const member=()=>({client,number:x.number,displayName:x.displayName,ready:false});
   let r;
   if(op==='createRoom'){if([...rooms.values()].some(r=>r.state==='open'&&r.members.some(m=>m.client===client)))throw Error('MEMBERSHIP');r={roomId:'fixture-room-'+(++serial),gameId:q.gameId,capacity:q.capacity,revision:1,state:'open',owner:client,members:[member()]};rooms.set(r.roomId,r)}
   else {r=rooms.get(q.roomId);if(!r||r.state!=='open'||r.revision!==q.expectedRevision)throw Error('REVISION');const m=r.members.find(m=>m.client===client);
    if(op==='joinRoom'){if(m||r.members.length>=r.capacity||[...rooms.values()].some(r=>r.state==='open'&&r.members.some(m=>m.client===client)))throw Error('JOIN');r.members.push(member())}
    else if(op==='ready'){if(!m)throw Error('MEMBER');m.ready=q.ready}
    else{if(!m)throw Error('MEMBER');r.members=r.members.filter(v=>v!==m);if(r.owner===client)r.state='closed'}r.revision++;
   }
   const result={version:1,room:view(r,client)};replays.set(key,{fp,result:copy(result)});return result;
  }
 }
 return {transport,calls,bind:(client,number)=>bindings.set(client,students.find(s=>s.number===number))};
}

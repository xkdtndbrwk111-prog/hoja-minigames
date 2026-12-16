import assert from 'node:assert/strict';
import {createPhoneClient,createPhoneClock} from '../phone-client.mjs';
import {createPhoneLobby} from '../phone-lobby.mjs';
import {createPhoneLaunchBridge} from '../phone-launch-bridge.mjs';
import {createLaunchDriver} from '../launch-driver.mjs';
const [mode,base]=process.argv.slice(2);assert.match(base,/^http:\/\/127\.0\.0\.1:\d+$/);
const calls=[];let serial=0;
function client(browser,wrap=t=>t){
 const transport=wrap(async(op,payload)=>{
  calls.push([browser,op]);
  const r=await fetch(base+'/candidate/v1/'+op,{method:'POST',headers:{'content-type':'application/json','X-Fixture-Browser':browser},body:JSON.stringify(payload),signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw Error('HTTP_'+r.status);return r.json();
 });
 const phone=createPhoneClient({transport});return {phone,lobby:createPhoneLobby({phone,requestId:()=>browser+'-'+(++serial)})};
}
if(mode==='rooms'){
 const a=client('a'),b=client('b',t=>async(op,q)=>{const v=await t(op,q);if(op==='registrationConfirm')throw Error('lost confirmation');return v}),z=client('z');
 async function register(x,cap,n){await x.lobby.bootstrap();await x.lobby.registrationList(cap);x.lobby.choose(x.lobby.snapshot().choices.find(c=>c.number===n).selectionId);await x.lobby.confirm();assert.equal(x.lobby.snapshot().self.number,n)}
 await register(a,'fixture-school1',7);await register(b,'fixture-school1',12);await register(z,'fixture-school2',7);
 assert.equal(calls.filter(([c,o])=>c==='b'&&o==='registrationConfirm').length,1);
 await a.lobby.list('bubble');await a.lobby.create();const room=a.lobby.snapshot().room;assert.ok(room);
 await z.lobby.list('bubble');assert.equal(z.lobby.snapshot().rooms.length,0);
 await assert.rejects(()=>z.phone.joinRoom({requestId:'foreign',roomId:room.roomId,expectedRevision:room.revision}),/PHONE_UNKNOWN/);
 await b.lobby.list('bubble');assert.deepEqual(b.lobby.snapshot().rooms[0].members,[]);
 await b.lobby.join(room.roomId);
 await a.lobby.ready(true);assert.equal(a.lobby.snapshot().room.revision,2);assert.equal(a.lobby.snapshot().room.members.find(m=>m.self).ready,false);
 await a.lobby.ready(true);await b.lobby.list('bubble');await b.lobby.ready(true);await a.lobby.list('bubble');assert.ok(a.lobby.snapshot().room.members.every(m=>m.ready));
 // The Go room authority is its own injected pending fixture. No actual friends debit.
 const start=await a.phone.requestStart({requestId:'start-room',attemptId:'attempt-room',gameId:'bubble',mode:'friends',roomId:room.roomId});assert.equal(start.state,'pending');
 // Pinned backend has known leaveRoom privacy gap. Strict client rejects it.
 const r=b.lobby.snapshot().room;await assert.rejects(()=>b.phone.leaveRoom({requestId:'leave-room',roomId:r.roomId,expectedRevision:r.revision}),/PHONE_ROOM_MEMBERSHIP/);
 await b.lobby.list('bubble');assert.equal(b.lobby.snapshot().room,null);assert.deepEqual(b.lobby.snapshot().rooms[0].members,[]);
 await a.lobby.list('bubble');await a.lobby.leave();assert.equal(a.lobby.snapshot().rooms.length,0);
 console.log('PHONE_GO_ROOM_INTEROP_PASS: actual auth methods and room HTTP, lost confirm, cross-school rejection, revision resync, pending friends, known leave privacy gap rejected');
}else if(mode==='solo'){
 const {phone}=client('a');const clock=createPhoneClock(()=>performance.now());let saved=null;
 const driver=createLaunchDriver({journal:{load:()=>saved,save:s=>{saved=structuredClone(s)}},clock:clock.now});
 const bridge=createPhoneLaunchBridge({phone,driver,clock,monotonic:()=>performance.now()});
 const ctx=await bridge.refreshContext();assert.equal(ctx.coinBalance,40);
 await bridge.select({requestId:'req1',attemptId:'attempt1',gameId:'bubble',mode:'solo'});assert.equal(driver.snapshot().phase,'preparing');
 await bridge.ready();
 if(process.env.HOJA_LOST_CHARGE==='lost-charge'){assert.equal(driver.snapshot().phase,'authorizing');await bridge.reconcile()}
 assert.equal(driver.snapshot().phase,'starting');const g=driver.snapshot().active.grant;
 driver.engine({type:'engine-started',attemptId:g.attemptId,grantId:g.grantId});await bridge.started();
 driver.engine({type:'engine-end',attemptId:g.attemptId,reason:'normal'});
 assert.equal(driver.snapshot().phase,'settling');for(let i=0;i<10&&driver.snapshot().phase!=='result';i++){await bridge.reconcile();await new Promise(r=>setTimeout(r,50))}
 assert.equal(driver.snapshot().phase,'result');assert.equal(driver.snapshot().active.receipt.status,'settled');assert.equal((await phone.getContext()).coinBalance,37);
 assert.equal(calls.filter(([,op])=>op==='requestStart').length,1);
 driver.ui({type:'return',attemptId:g.attemptId});assert.equal(driver.snapshot().phase,'center');
 console.log('PHONE_GO_SOLO_INTEROP_PASS '+process.env.HOJA_LOST_CHARGE+': actual coordinator, policy, worker and file ledger, one debit, trusted synthetic outcome');
}else throw Error('mode');

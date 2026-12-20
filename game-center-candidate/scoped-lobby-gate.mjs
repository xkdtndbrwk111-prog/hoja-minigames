// Candidate-only pre-start connection gate. The existing transport and match
// scene stay intact. Never expose live/finished host views before the paid
// grant AND the independently verified host barrier. Keep one seat socket.
import {createMatchTransport} from '../multiplayer/platform/match-transport.mjs';
import {mountMatchScene,acceptMatchSnapshot} from '../multiplayer/platform/match-scene.mjs';
const reject=()=>{throw Error('LOBBY_GATE_CLOSED')};
export function openScopedLobby({host,adapter,connect,admission,identity,requiresChoice=true,onChange=()=>{},makeTransport=createMatchTransport,makeScene=mountMatchScene}){
 if(typeof requiresChoice!=='boolean'||!requiresChoice&&adapter?.cards)reject();
 if(typeof connect!=='string'||!admission?.sessionId||!admission?.playerToken||!admission?.attemptId||!admission?.matchId)reject();
 const binding={attemptId:admission.attemptId,matchId:admission.matchId,sessionId:admission.sessionId};
 let closed=false,online=false,fresh=false,latest=null,grant=null,playing=false,connectionEpoch=0,status=null,scene,transport;
 const valid=v=>v?.sessionId===binding.sessionId&&v.round===1&&Number.isSafeInteger(v.revision)&&acceptMatchSnapshot(latest,v);
 const state=()=>({connected:online&&fresh,choiceReady:online&&fresh&&latest?.phase==='waiting'&&(!requiresChoice||latest.selection?.waiting===true),playing:online&&fresh&&!!grant&&latest?.phase==='playing',finished:!!grant&&latest?.phase==='finished',authorized:!!grant,inputEnabled:online&&fresh&&!!grant&&playing&&latest?.phase==='playing',connectionEpoch});
 const notify=()=>{if(!closed)onChange(state())};
 function observe(v){
  if(closed||!valid(v))return false;
  latest=v;fresh=online;if(fresh)scene.setConnection('connected');
  if(v.phase==='waiting'||grant)scene.update(v);
  notify();return true
 }
 function choiceView(v){if(closed||!online||!fresh||!valid(v)||v.phase!=='waiting'||grant)reject();observe(v);return v}
 try{
  scene=makeScene(host,{adapter,identity,sendChoice:async q=>{
   if(!requiresChoice||closed||!online||!fresh||grant||latest?.phase!=='waiting'||q.round!==latest.round)reject();
   return choiceView(await transport.choose(q))
  },sendInput:async q=>{
   if(closed||!online||!fresh||!grant||!playing||latest?.phase!=='playing'||q.round!==latest.round)return false;
   const r=await transport.input(q);
   if(closed||!online||!fresh||!grant||!playing)return false;
   if(r?.view&&valid(r.view))observe(r.view);
   return {accepted:r===true||r?.accepted===true}
  }});
  scene.setConnection('connecting');
  transport=makeTransport({url:connect,sessionId:binding.sessionId,playerToken:admission.playerToken,onView:observe,onStatus:s=>{
   if(closed)return;if(status!==s){status=s;connectionEpoch++}online=s==='connected';if(!online){fresh=false;playing=false}scene.setConnection(online&&!fresh?'connecting':s);notify()
  }});
  transport.start();
 }catch(e){closed=true;transport?.close();scene?.destroy();throw e}
 return Object.freeze({
  snapshot:state,
  activate(g,proof){
   if(closed||!online||!fresh||grant||!latest||latest.phase==='finished'||g?.attemptId!==binding.attemptId||g.matchId!==binding.matchId||!['committed','free'].includes(g.payment)||!proof?.ready||proof.attemptId!==binding.attemptId||proof.matchId!==binding.matchId||proof.sessionId!==binding.sessionId||proof.grantId!==g.grantId)reject();
   grant={grantId:g.grantId};if(latest.phase==='playing')scene.update(latest);notify();return state()
  },
  enableInput(gid){if(closed||!online||!fresh||!grant||gid!==grant.grantId||latest?.phase!=='playing')reject();playing=true},
  destroy(){if(closed)return;closed=true;online=false;playing=false;grant=null;latest=null;try{transport.close()}finally{scene.destroy()}}
 })
}

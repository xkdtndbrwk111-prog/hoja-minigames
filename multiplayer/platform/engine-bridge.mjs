// Candidate language-neutral game engine boundary. Trusted host only, never student RPC.
// No filesystem, DOM, network, timers, credentials or storage inside game engine.
import {BubbleSurvival} from '../advanced/bubble-survival.mjs';
import {BUBBLE_HZ} from '../advanced/bubble-field.mjs';
import {bRng,B_SKILLS} from '../../src/shared/bubble-rules.mjs';
export const ENGINE_ABI=1;
export function createEngineBridge({gameId,roster,options={}}){
 if(gameId!=='puzzle-bubble')throw Error('unsupported game');
 const {mode='individual',stage='std',seed=1,durationMs=90000,classShield=true}=options;
 if(!Number.isSafeInteger(seed))throw Error('invalid seed');
 const engine=new BubbleSurvival({roster,mode,stage,seed,durationMs,classShield,random:bRng((seed^0xa341316c)>>>0)});
 const ids=new Set(roster.map(p=>p.id));
 const checkId=id=>{if(!ids.has(id))throw Error('unknown seat');};
 const state=()=>({round:engine.round,phase:engine.waiting?'waiting':engine.phase,now:engine.now});
 return {dispatch(cmd){
  if(!cmd||typeof cmd!=='object'||Array.isArray(cmd)||cmd.abi!==ENGINE_ABI)throw Error('invalid ABI');
  switch(cmd.op){
   case 'describe':return {abi:ENGINE_ABI,gameId,hz:BUBBLE_HZ,eligible:Object.keys(B_SKILLS),...state()};
   case 'choose':checkId(cmd.id);return {accepted:engine.waiting&&cmd.round===engine.round+1&&engine.choose(cmd.id,cmd.character),...state()};
   case 'start':if(cmd.round!==engine.round+1||!Number.isFinite(cmd.now)||cmd.now<engine.now)throw Error('invalid round start');engine.startRound(cmd.now);return state();
   case 'prepare':if(cmd.round!==engine.round+1||engine.waiting)throw Error('invalid preparation');engine.prepareNextRound();return state();
   case 'step':if(cmd.round!==engine.round||!Number.isSafeInteger(cmd.count)||cmd.count<1||cmd.count>240)throw Error('invalid step');{let advanced=0;while(advanced<cmd.count&&engine.phase==='playing'){engine.step();advanced++;}return {...state(),advanced};}
   case 'input':checkId(cmd.id);return {accepted:engine.command(cmd.id,{round:cmd.round,seq:cmd.seq,action:cmd.action,angle:cmd.angle,slot:cmd.slot}),...state()};
   case 'view':checkId(cmd.id);if(!Number.isSafeInteger(cmd.after??0)||(cmd.after??0)<0||!Number.isSafeInteger(cmd.fieldAfter??0)||(cmd.fieldAfter??0)<0)throw Error('invalid cursor');return engine.view(cmd.id,{after:cmd.after??0,fieldAfter:cmd.fieldAfter??0});
   case 'views':{
    // Trusted host only: one synchronous read scope, never crosses a tick/input.
    if(!Array.isArray(cmd.seats)||cmd.seats.length<1||cmd.seats.length>ids.size)throw Error('invalid seat batch');
    const seen=new Set();
    for(const seat of cmd.seats){if(!seat||typeof seat!=='object'||seen.has(seat.id))throw Error('duplicate or invalid seat');checkId(seat.id);seen.add(seat.id);if(!Number.isSafeInteger(seat.after??0)||(seat.after??0)<0||!Number.isSafeInteger(seat.fieldAfter??0)||(seat.fieldAfter??0)<0)throw Error('invalid cursor');}
    const batch={},views=[];let players=null;
    for(const seat of cmd.seats){const v=engine.view(seat.id,{after:seat.after??0,fieldAfter:seat.fieldAfter??0,batch});const {players:roster,...privateView}=v;if(roster){if(players&&players!==roster)throw Error('inconsistent public projection');players=roster;}views.push({id:seat.id,view:privateView});}
    return {players,views};
   }
   case 'history':return engine.history();
   default:throw Error('unknown engine op');
  }
 }};
}

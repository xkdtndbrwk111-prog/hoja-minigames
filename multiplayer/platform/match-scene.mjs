// Transport-neutral student match lifecycle. Games supply only presentation/input adapters.
import {mountLandscapeGame} from './landscape-game.mjs';
import {mountHud} from './hud-renderer.mjs';
import {mountCharacterPicker} from './character-picker.mjs';
export function acceptMatchSnapshot(previous,next){
 if(!next||!Number.isSafeInteger(next.round)||next.round<1||!['waiting','playing','finished'].includes(next.phase))return false;
 if(!previous)return true;
 if(Number.isSafeInteger(previous.revision)&&Number.isSafeInteger(next.revision)&&next.revision<previous.revision)return false;
 if(next.round!==previous.round)return next.round>previous.round;
 const phases=['waiting','playing','finished'];
 if(phases.indexOf(next.phase)<phases.indexOf(previous.phase))return false;
 if(Number.isFinite(next.asOf)&&Number.isFinite(previous.asOf)&&(next.asOf<previous.asOf||next.asOf===previous.asOf&&Number.isFinite(next.eventSeq)&&Number.isFinite(previous.eventSeq)&&next.eventSeq<previous.eventSeq))return false;
 return true;
}
export function mountMatchScene(host,{adapter,sendChoice,sendInput}={}){
 if(!host||!adapter?.layout||typeof adapter.mount!=='function'||typeof sendInput!=='function'||adapter.cards&&typeof sendChoice!=='function')throw Error('invalid match scene');
 const lobby=document.createElement('section');lobby.className='hoja-match-lobby';host.append(lobby);
 const waiting=document.createElement('p');waiting.className='match-waiting';waiting.textContent='경기 시작 대기 중';lobby.append(waiting);
 let snapshot=null,shell=null,game=null,huds=[],destroyed=false,epoch=0,connection='connected';
 const picker=adapter.cards?mountCharacterPicker(lobby,{cards:adapter.cards,submitChoice:async cmd=>{
  const v=await sendChoice(cmd);if(!destroyed&&v)update(v);return v;
 }}):null;
 function teardown(){epoch++;for(const h of huds)h.view.destroy();huds=[];try{game?.destroy();}finally{game=null;shell?.destroy();shell=null;}}
 async function command(payload){if(destroyed||connection!=='connected'||snapshot?.phase!=='playing')return false;const round=snapshot.round,token=epoch;try{
  const reply=await sendInput({...payload,round});if(destroyed||epoch!==token)return false;
  if(reply?.view)update(reply.view);return reply===true||reply?.accepted===true;
 }catch{return false;}}
 function update(next){
  if(destroyed||!acceptMatchSnapshot(snapshot,next))return false;
  const newRound=snapshot?.round!==next.round;snapshot=next;
  if(next.phase==='waiting'){if(shell)teardown();lobby.hidden=false;waiting.hidden=false;waiting.textContent=Number.isFinite(next.startAt)&&Number.isFinite(next.serverNow)?'경기 시작까지 '+Math.max(0,Math.ceil((next.startAt-next.serverNow)/1000))+'초':'경기 시작 대기 중';picker?.update(next);return true;}
  lobby.hidden=true;picker?.update(next);
  if(newRound&&shell)teardown();
  if(!shell){shell=mountLandscapeGame({layout:adapter.layout,releaseInputs:r=>game?.releaseInputs?.(r),onGeometryChange:g=>game?.geometryChanged?.(g)});
   try{
    for(const spec of adapter.huds??[]){if(!shell.slots[spec.slot])throw Error('invalid HUD slot');const view=mountHud(shell.slots[spec.slot],{kind:spec.kind,size:spec.size??'normal',side:spec.side??'all'});huds.push({spec,view});}
    game=adapter.mount({shell,command});game?.connectionChanged?.(connection);if(!game||typeof game.update!=='function'||typeof game.destroy!=='function')throw Error('invalid game adapter');
   }catch(e){teardown();throw e;}
  }
  if(next.phase==='finished')game.releaseInputs?.('finished');game.update(next);
  for(const {spec,view} of huds)view.update(spec.project?spec.project(next):next);return true;
 }
 return {update,setConnection(status){connection=status;if(status!=='connected')game?.releaseInputs?.('connection');game?.connectionChanged?.(status);},get snapshot(){return snapshot;},requestLandscape(){return shell?.requestLandscape()??Promise.resolve(false);},destroy(){if(destroyed)return;destroyed=true;try{teardown();}finally{picker?.destroy();lobby.remove();}}};
}

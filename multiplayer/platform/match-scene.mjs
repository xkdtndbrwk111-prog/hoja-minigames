// Transport-neutral student match lifecycle. Games supply only presentation/input adapters.
import {mountLandscapeGame} from './landscape-game.mjs';
import {mountHud} from './hud-renderer.mjs';
import {lobbyModel} from './hud-model.mjs';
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
export function mountMatchScene(host,{adapter,sendChoice,sendInput,identity=()=>null}={}){
 if(!host||!adapter?.layout||typeof adapter.mount!=='function'||typeof sendInput!=='function'||adapter.cards&&typeof sendChoice!=='function')throw Error('invalid match scene');
 const lobby=document.createElement('section');lobby.className='hoja-match-lobby';host.append(lobby);
 const waiting=document.createElement('p');waiting.className='match-waiting';waiting.textContent='경기 시작 대기 중';lobby.append(waiting);
 const body=document.createElement('div');body.className='match-lobby-body';lobby.append(body);
 const status=document.createElement('aside');status.className='match-lobby-presence';status.hidden=true;status.setAttribute('aria-label','우리 반 참여 현황');
 const title=document.createElement('h2');title.textContent='우리 반 참여 현황';const counts=document.createElement('strong');counts.className='lobby-counts';counts.setAttribute('aria-live','polite');const note=document.createElement('p');note.className='lobby-note';const markers=document.createElement('div');markers.className='lobby-markers';const progress=document.createElement('div');progress.className='lobby-progress';const fill=document.createElement('span');progress.append(fill);const legend=document.createElement('p');legend.className='lobby-legend';legend.textContent='초록: 접속 중 · 회색: 재접속 대기 · 테두리: 나';status.append(title,counts,note,progress,markers,legend);body.append(status);
 let lobbyKey='';
 function paintLobby(){const m=lobbyModel(snapshot,identity());if(!m){status.hidden=true;body.classList.remove('has-presence');lobbyKey='';return;}status.hidden=false;body.classList.add('has-presence');const key=JSON.stringify([m,connection]);if(key===lobbyKey)return;lobbyKey=key;
  const stale=connection!=='connected';status.dataset.stale=String(stale);counts.textContent=m.connected===null?m.joined+'명 입장':m.connected+'명 접속 중';note.textContent=(m.total===null?m.joined+'명 입장':m.joined+' / '+m.total+'명 입장')+(stale?' · 마지막 확인':m.connected===null?' · 접속 상태 미확인':' · 실시간');
  progress.hidden=m.total===null;fill.style.width=m.total?Math.min(100,m.joined/m.total*100)+'%':'0%';const cols=Math.max(1,Math.min(5,Math.ceil(Math.sqrt(m.rows.length||1))));markers.style.setProperty('--lobby-cols',String(cols));markers.style.setProperty('--lobby-rows',String(Math.max(1,Math.ceil(m.rows.length/cols))));markers.replaceChildren();for(const p of m.rows){const chip=document.createElement('span');chip.className='lobby-student'+(p.own?' own':'');chip.dataset.online=p.online===null?'unknown':p.online?'yes':'no';const full=document.createElement('span'),short=document.createElement('span');full.className='lobby-student-name';short.className='lobby-student-number';full.textContent=p.name||p.number+'번';short.textContent=p.number+'번';chip.append(full,short);const label=p.online===null?'입장':p.online?'접속 중':'재접속 대기';chip.title=(p.name||p.number+'번')+(p.own?' (본인)':'')+' · '+label;chip.setAttribute('aria-label',chip.title);markers.append(chip);}
 }
 let snapshot=null,shell=null,game=null,huds=[],destroyed=false,epoch=0,connection='connected';
 const picker=adapter.cards?mountCharacterPicker(body,{cards:adapter.cards,submitChoice:async cmd=>{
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
  if(next.phase==='waiting'){if(shell)teardown();lobby.hidden=false;waiting.hidden=false;waiting.textContent=Number.isFinite(next.startAt)&&Number.isFinite(next.serverNow)?'경기 시작까지 '+Math.max(0,Math.ceil((next.startAt-next.serverNow)/1000))+'초':'경기 시작 대기 중';if(next.series)waiting.textContent='제 '+next.round+' / '+next.series.limit+'회전 · '+waiting.textContent;picker?.update(next);paintLobby();return true;}
  lobby.hidden=true;paintLobby();picker?.update(next);
  if(newRound&&shell)teardown();
  if(!shell){shell=mountLandscapeGame({layout:adapter.layout,releaseInputs:r=>game?.releaseInputs?.(r),onGeometryChange:g=>game?.geometryChanged?.(g)});
   try{
    for(const spec of adapter.huds??[]){if(!shell.slots[spec.slot])throw Error('invalid HUD slot');const view=mountHud(shell.slots[spec.slot],{kind:spec.kind,size:spec.size??'normal',side:spec.side??'all'});huds.push({spec,view});}
    game=adapter.mount({shell,command,identity});game?.connectionChanged?.(connection);if(!game||typeof game.update!=='function'||typeof game.destroy!=='function')throw Error('invalid game adapter');
   }catch(e){teardown();throw e;}
  }
  if(next.phase==='finished')game.releaseInputs?.('finished');game.update(next);
  for(const {spec,view} of huds)view.update(spec.project?spec.project(next):next);game.afterHudUpdate?.(next);return true;
 }
 return {update,setConnection(status){connection=status;paintLobby();if(status!=='connected')game?.releaseInputs?.('connection');game?.connectionChanged?.(status);},get snapshot(){return snapshot;},requestLandscape(){return shell?.requestLandscape()??Promise.resolve(false);},destroy(){if(destroyed)return;destroyed=true;try{teardown();}finally{picker?.destroy();lobby.remove();}}};
}

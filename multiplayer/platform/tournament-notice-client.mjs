import {NoticeQueue} from './tournament-notice.mjs';
import {mountHud} from './hud-renderer.mjs';
// Existing event queue is an adapter; all actual rendering belongs to mountHud.
export function mountTournamentNotice(host){
 const hud=mountHud(host,{kind:'notice',size:'compact'}),q=new NoticeQueue();let timer=null;
 const paint=()=>hud.update(q.sample(performance.now()));
 return {update(feed,ownMatch){q.ingest(feed,ownMatch);paint();if(timer===null)timer=setInterval(paint,250);},destroy(){if(timer!==null)clearInterval(timer);timer=null;hud.destroy();}};
}

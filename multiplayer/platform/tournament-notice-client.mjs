import {NoticeQueue} from './tournament-notice.mjs';
// Mount once inside the existing header; no modal, audio, pointer interception or layout shift.
export function mountTournamentNotice(host){
 const bar=document.createElement('span');bar.className='hoja-tournament-notice';bar.hidden=true;bar.setAttribute('aria-label','토너먼트 경기 소식');host.append(bar);
 const q=new NoticeQueue();let last='',timer=null;
 const paint=()=>{const v=q.sample(performance.now());if(!v.progress){bar.hidden=true;return;}bar.hidden=false;const e=v.event;const sig=JSON.stringify(v);if(sig===last)return;last=sig;const dot=document.createElement('span');dot.className='notice-dot';dot.style.background=e?e.winner.color:'#8e989b';const msg=document.createElement('span');msg.textContent=e?e.winner.classLabel+' '+e.winner.number+'번 승리!':v.round+'라운드 · '+v.progress.completed+'/'+v.progress.total+'경기 종료';bar.replaceChildren(dot,msg);};
 return {update(feed,ownMatch){q.ingest(feed,ownMatch);paint();if(timer===null)timer=setInterval(paint,250);},destroy(){if(timer!==null)clearInterval(timer);timer=null;bar.remove();}};
}

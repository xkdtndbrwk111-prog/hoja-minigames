// Offline candidate review: real BubbleSurvival and real student scene, local scripted opponents only.
import {mountLandscapePage} from '../platform/landscape-game.mjs';
import {mountMatchScene} from '../platform/match-scene.mjs';
import {bubbleAdapter} from '../advanced/bubble-adapter.mjs';
import {BubbleSurvival,botAim} from '../advanced/bubble-survival.mjs';
import {unlock} from '../advanced/art-client.mjs';
const host=document.querySelector('main'), page=mountLandscapePage(host), setup=document.querySelector('#review-setup'), start=document.querySelector('#review-start');
let scene=null,match=null,raf=0,ids=[],tick=0,last=0,acc=0,opponentShots=0;
// Local-only diagnostics for offline browser smoke, never part of an operating client.
window.__reviewDiagnostics=()=>({view:match?.view('p0'),opponentShots});
function prepare(){
 if(raf)cancelAnimationFrame(raf);scene?.destroy();scene=null;
 const mode=document.querySelector('#review-mode').value,n=Number(document.querySelector('#review-size').value);
 const roster=Array.from({length:n},(_,i)=>{const b=mode==='class'&&i>=Math.ceil(n/2);return {id:'p'+i,classId:b?'B':'A',classLabel:b?'2반':'1반',number:b?i-Math.ceil(n/2)+1:i+1,color:b?'#c94b4b':'#3779ca'};});
 ids=roster.slice(1).map(p=>p.id);match=new BubbleSurvival({roster,mode,seed:12,durationMs:90000});tick=0;acc=0;opponentShots=0;
 scene=mountMatchScene(host,{adapter:bubbleAdapter,sendChoice:({character})=>{match.choose('p0',character);return match.view('p0');},sendInput:cmd=>({accepted:match.command('p0',cmd),view:match.view('p0')})});
 scene.update(match.view('p0'));start.disabled=false;
}
function frame(now){
 const elapsed=Math.max(0,Math.min(50,now-last));last=now;
 if(document.hidden){acc=0;raf=requestAnimationFrame(frame);return;}
 acc+=elapsed;while(acc>=1000/120&&match.phase==='playing'){acc-=1000/120;match.step();tick++;
  if(tick%36===1){const i=Math.floor(tick/36)%ids.length;for(let j=0;j<Math.min(4,ids.length);j++){const id=ids[(i+j)%ids.length],v=match.view(id);const f=v.field,p=v.players.find(p=>p.id===id);if(!f.lost&&!f.shot&&p?.status!=='out'&&match.command(id,{action:'fire',round:match.round,seq:f.nextInputSeq,angle:botAim(f)}))opponentShots++;}}
 }
 scene.update(match.view('p0'));if(match.phase==='playing')raf=requestAnimationFrame(frame);
}
document.querySelector('#review-mode').onchange=prepare;document.querySelector('#review-size').onchange=prepare;
start.onclick=()=>{unlock();start.disabled=true;setup.hidden=true;match.startRound();scene.update(match.view('p0'));last=performance.now();raf=requestAnimationFrame(frame);};
window.addEventListener('pagehide',()=>{cancelAnimationFrame(raf);scene?.destroy();page.destroy();},{once:true});prepare();

import {W,H,HZ,world,step,inputKey,snapshot,camera} from './physics.mjs';
import {GhostBuffer} from './ghost-buffer.mjs';
const ghostBuffer=new GhostBuffer();
const $=id=>document.getElementById(id),canvas=$('field'),g=canvas.getContext('2d'),status=$('status'),hud=$('hud');
const asset=(path)=>{const i=new Image();i.src='/assets/'+path;return i;};
const sky=asset('images/party-page1/sky.webp'),ground=asset('images/party-page1/ground.webp'),top=asset('images/party-page1/rockDown.webp'),bottom=asset('images/party-page1/rockUp.webp'),hero=asset('images/core/portraits/hoja_02_surprised.webp');
let key=null,id=null,view=null,w=null,seq=0,offset=0,queued=false,lastSend=0,busy=false,connected=false,finished=false,reportedDead=false,loopStarted=false,abandoned=false,netTimer=null;
async function api(path,body){const headers={'Content-Type':'application/json'};if(key)headers.Authorization='Bearer '+key;const r=await fetch('/api/'+path,{method:'POST',headers,body:JSON.stringify(body||{}),cache:'no-store',signal:AbortSignal.timeout?AbortSignal.timeout(3000):undefined});if(!r.ok){const e=Error('연결 오류 '+r.status);e.rejected=true;throw e;}return r.json();}
$('join').onclick=async()=>{try{$('join').disabled=true;const a=await api('join');key=a.key;id=a.id;$('ready').disabled=false;status.textContent=id+'번 입장 · 준비를 눌러 주세요.';if(!loopStarted){loopStarted=true;netTimer=setInterval(network,200);}}catch(e){status.textContent=e.message;$('join').disabled=false;}};
$('ready').onclick=async()=>{try{await api('ready');$('ready').disabled=true;canvas.focus();status.textContent='다른 친구를 기다리는 중';}catch(e){status.textContent=e.message;}};
async function network(){
 if(!key||busy)return;busy=true;const begin=Date.now();
 try{const send=w&&!abandoned&&!reportedDead&&view&&!view.final&&Date.now()+offset>=view.startAt?{...snapshot(w),seq:seq++}:null;
 let v;try{v=await api('sync',{state:send,abandon:abandoned});}catch(e){if(!e.rejected)throw e;v=await api('sync',{});}const end=Date.now();offset=v.now-(begin+end)/2;view=v;ghostBuffer.ingest(v.rows,performance.now());connected=true;if(v.selfTerminal)reportedDead=true;if(v.final){clearInterval(netTimer);finished=true;}
 if(v.startAt!==null&&!w)w=world(v.seed);
 }catch{connected=false;}finally{busy=false;}
}
function flap(){if(w&&!w.dead&&!finished&&view&&Date.now()+offset>=view.startAt)queued=true;}
canvas.addEventListener('pointerdown',e=>{if(!e.isPrimary||(e.pointerType==='mouse'&&e.button!==0))return;e.preventDefault();canvas.focus();flap();});
window.addEventListener('keydown',e=>{if(document.activeElement!==canvas)return;if(inputKey(e)){e.preventDefault();flap();}else if(e.repeat&&['Space','KeyW','ArrowUp'].includes(e.code))e.preventDefault();});
const draw=(img,x,y,width,height)=>{if(img.complete&&img.naturalWidth)g.drawImage(img,x,y,width,height);};
function tile(img,h,off,y,c){if(!img.complete||!img.naturalWidth)return;const sw=h*img.naturalWidth/img.naturalHeight;for(let x=Math.floor((c.left+off)/sw)*sw-off;x<c.left+c.width;x+=sw)draw(img,x,y,sw,h);}
function bird(y,vy,alpha,label){const size=Math.min(H*.13,W*.14);g.save();g.globalAlpha=alpha;g.translate(W*.24,Math.max(0,Math.min(1,y))*H);g.rotate(Math.max(-.5,Math.min(.9,vy*.7)));draw(hero,-size/2,-size/2,size,size);g.restore();if(label){g.save();g.globalAlpha=alpha;g.font='bold 18px sans-serif';g.fillStyle='#293e42';g.textAlign='center';g.fillText(label,W*.24,y*H-size*.6);g.restore();}}
function render(){
 const rect=canvas.getBoundingClientRect();if(rect.width<=0||rect.height<=0)return;
 const dpr=Math.min(2,window.devicePixelRatio||1),bw=Math.max(1,Math.round(rect.width*dpr)),bh=Math.max(1,Math.round(rect.height*dpr));
 if(canvas.width!==bw)canvas.width=bw;if(canvas.height!==bh)canvas.height=bh;
 const c=camera(rect.width,rect.height),sx=bw/rect.width*c.scale,sy=bh/rect.height*c.scale;
 g.setTransform(sx,0,0,sy,-c.left*sx,-c.top*sy);
 g.fillStyle='#b5dce9';g.fillRect(c.left,c.top,c.width,c.height);
 tile(sky,H,(w?.scroll||0)*.14,0,c);
 if(w)for(const p of w.pipes){const pw=W*.16,ty=(p.gapY-p.gap/2)*H,by=(p.gapY+p.gap/2)*H;draw(top,p.x*W,0,pw,ty);draw(bottom,p.x*W,by,pw,H-by);}
 tile(ground,H*.11,w?.scroll||0,H*.89,c);
 if(c.top<0){g.fillStyle='#7697a5';g.fillRect(c.left,c.top,c.width,-c.top);g.fillStyle='#556b57';g.fillRect(c.left,H,c.width,c.top+c.height-H);g.strokeStyle='#f7f1d8';g.lineWidth=2;g.setLineDash([10,8]);for(const y of [0,H]){g.beginPath();g.moveTo(c.left,y);g.lineTo(c.left+c.width,y);g.stroke();}g.setLineDash([]);}
 if(w&&view){for(const p of ghostBuffer.sample(w.dead?Math.max(0,Math.floor((Date.now()+offset-view.startAt)/1000*HZ)):w.tick,performance.now()))bird(p.y,p.vy,p.alpha,p.id);bird(w.y,w.vy,w.dead?.5:1,'나');
 if(w.dead||finished){g.font='bold 42px sans-serif';g.textAlign='center';g.fillStyle='#493321';g.fillText((view.final?'최종 ':w.dead?'쿵! ':'종료 ') +w.score+'칸',W*.24,H/2);}
 }else bird(.5,0,1,'');
}
function frame(){if(view?.startAt!==null&&view?.startAt!==undefined&&w){const elapsed=(Date.now()+offset-view.startAt)/1000;const target=Math.min(view.duration*HZ,Math.max(0,Math.floor(elapsed*HZ)));
 if(!finished&&!w.dead&&target-w.tick>120&&document.hidden===false){finished=true;abandoned=true;status.textContent='기기 지연으로 시험 중단';}
 if(!finished&&!w.dead){for(let n=0;n<120&&w.tick<target;n++){step(w,queued);queued=false;}if(w.tick>=view.duration*HZ)finished=true;}
 hud.textContent='생존 '+view.alive+'/'+view.total+' · 미확인 '+view.unknown+' · 잠정 '+view.rank+'위 · '+w.score+'칸';
 if(view.final){const me=view.final.rows.find(p=>p.id===id);status.textContent=me?.rank?me.rank+'위 · '+me.score+'칸 · 최종 결과':'미완료 · 순위 제외';hud.textContent=view.final.rows.slice(0,5).map(p=>p.rank?p.rank+'위 '+p.id+'번 '+p.score+'칸':p.id+'번 미완료').join(' · ');}
 else if(abandoned)status.textContent='기기 지연으로 중단 · 결과 대기';
 else if(finished)status.textContent='내 경기 종료 · 결과 대기';
 else if(elapsed<0)status.textContent=Math.ceil(-elapsed)+'초 후 시작';else if(!finished)status.textContent=connected?(w.dead?'탈락 · 결과 대기':'진행 중'):'연결 끊김 · 내 게임은 계속 진행';
 }else if(view)hud.textContent='준비 '+view.ready+'/'+view.total;
 render();requestAnimationFrame(frame);}
requestAnimationFrame(frame);

// Opt-in local field diagnostics. No network, storage, names, tokens, raw errors or input payloads.
const MAX=4096;
function series(){
 const values=new Float64Array(MAX);let total=0,sum=0,max=0,count=0;
 return {add(v){if(!Number.isFinite(v)||v<0)return;values[total%MAX]=v;total++;count=Math.min(MAX,count+1);sum+=v;max=Math.max(max,v);},
 summary(){const a=Array.from(values.subarray(0,count)).sort((x,y)=>x-y),p=q=>count?Math.round(a[Math.ceil(count*q)-1]*100)/100:null;return {count:total,window:count,mean_ms:total?Math.round(sum/total*100)/100:null,p50_ms:p(.5),p95_ms:p(.95),max_ms:total?Math.round(max*100)/100:null};}};
}
export function createFieldDiagnostics({now=()=>performance.now(),raf=f=>requestAnimationFrame(f),cancel=id=>cancelAnimationFrame(id),visible=()=>document.visibilityState==='visible',geometry=()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio})}={}){
 const frame=series(),state=series(),ack=series(),counts={views:0,inputs:0,accepted:0,rejected:0,inputErrors:0,connects:0,reconnects:0,hidden:0,errors:0,unhandled:0,frameOver33:0,frameOver67:0};
 let phase='waiting',round=0,status='idle',lastFrame=null,lastState=null,frameId=null,visibleMs=0,since=null,everConnected=false,ended=false;
 function active(){return phase==='playing'&&visible()&&!ended;}
 function stop(){if(frameId!==null){cancel(frameId);frameId=null;}if(since!==null){visibleMs+=Math.max(0,now()-since);since=null;}lastFrame=lastState=null;}
 function step(t){frameId=null;if(!active()){stop();return;}if(lastFrame!==null){const d=t-lastFrame;if(d>=0){frame.add(d);if(d>33.34)counts.frameOver33++;if(d>66.67)counts.frameOver67++;}}lastFrame=t;frameId=raf(step);}
 function reconcile(){if(!active()){stop();return;}if(since===null){since=now();frameId=raf(step);}}
 function report(){
  const f=frame.summary(),s=state.summary(),a=ack.summary(),g=geometry();
  return {schema:1,scope:'opt-in local browser; current page only',round,phase,connection:status,viewport:{width:Number(g.width)||0,height:Number(g.height)||0,dpr:Number(g.dpr)||0},
   visible_play_ms:Math.round(visibleMs+(since===null?0:Math.max(0,now()-since))),counts:{...counts},
   animation_frame_interval:f,animation_callback_fps:f.mean_ms>0?Math.round(100000/f.mean_ms)/100:null,
   delivered_view_gap:s,accepted_input_ack_rtt:a,
   note:'RAF callback cadence, not guaranteed drawn FPS; delivered views include ACK; RTT includes browser/network/server; percentiles last 4096 samples; hidden periods excluded from frame/view gaps; reload resets.'};
 }
 return {
  view(v){if(ended||!['waiting','playing','finished'].includes(v?.phase))return;const nextRound=Number.isSafeInteger(v.round)?v.round:0;if(round!==nextRound||phase!==v.phase){stop();round=nextRound;phase=v.phase;}reconcile();if(active()){counts.views++;const t=now();if(lastState!==null)state.add(t-lastState);lastState=t;}},
  connection(s){if(!['connecting','connected','reconnecting','replaced','unauthorized','closed'].includes(s)||ended)return;if(s==='connected'&&status!==s){counts.connects++;if(everConnected)counts.reconnects++;everConnected=true;}if(s!==status)lastState=null;status=s;},
  visibility(){if(!visible())counts.hidden++;reconcile();},
  error(kind){if(kind==='error')counts.errors++;else if(kind==='unhandled')counts.unhandled++;},
  async input(send,payload){const measure=active(),t=now();if(measure)counts.inputs++;try{const result=await send(payload);if(measure){if(result?.accepted===true){counts.accepted++;ack.add(now()-t);}else counts.rejected++;}return result;}catch(e){if(measure)counts.inputErrors++;throw e;}},
  leave(){stop();phase='waiting';round=0;status='idle';},report,dispose(){ended=true;stop();}
 };
}
export function mountFieldDiagnostics({extra=()=>({})}={}){
 const d=createFieldDiagnostics(),report=()=>({...d.report(),...extra()}),onVisibility=()=>d.visibility(),onError=()=>d.error('error'),onReject=()=>d.error('unhandled');
 document.addEventListener('visibilitychange',onVisibility);window.addEventListener('error',onError);window.addEventListener('unhandledrejection',onReject);
 // Access on a real iPad via Web Inspector, or select the report at the end of the round.
 let panel=null,reportBox=null,shownRound=null;
 function show(){
  if(panel)return;
  panel=document.createElement('section');panel.className='field-diagnostics';panel.setAttribute('aria-label','시험용 진단');
  const h=document.createElement('h2');h.textContent='시험용 진단 결과';
  const text=document.createElement('p');text.textContent='현재 페이지에서만 수집한 기록입니다. 학생 이름과 토큰은 포함되지 않습니다.';
  reportBox=document.createElement('textarea');reportBox.readOnly=true;reportBox.rows=9;reportBox.setAttribute('aria-label','진단 JSON');
  const status=document.createElement('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const update=document.createElement('button');update.textContent='결과 갱신';update.onclick=()=>{reportBox.value=JSON.stringify(report(),null,2);status.textContent='결과를 갱신했습니다.';};
  const copy=document.createElement('button');copy.textContent='진단 결과 복사';
  copy.onclick=async()=>{
   reportBox.value=JSON.stringify(report(),null,2);reportBox.focus();reportBox.select();
   // A real user click is required. Plain HTTP iPad sessions may not have Clipboard API access.
   let copied=false;
   if(document.execCommand){try{copied=document.execCommand('copy')===true;}catch{}}
   if(!copied&&navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(reportBox.value);copied=true;}catch{}}
   status.textContent=copied?'진단 결과를 복사했습니다.':'자동 복사를 허용하지 않았습니다. 선택된 결과를 길게 눌러 복사하세요.';
  };
  const close=document.createElement('button');close.textContent='닫기';close.onclick=()=>{panel.remove();panel=null;reportBox=null;};
  panel.append(h,text,reportBox,update,copy,status,close);document.body.append(panel);reportBox.value=JSON.stringify(report(),null,2);
 }
 Object.defineProperty(window,'hojaFieldReport',{value:report,configurable:true});
 return {view(v){d.view(v);if(v?.phase==='finished'&&shownRound!==v.round){shownRound=v.round;show();}else if(v?.phase==='waiting'&&shownRound!==null&&shownRound!==v.round){panel?.remove();panel=reportBox=null;shownRound=null;}},leave(){d.leave();panel?.remove();panel=reportBox=null;shownRound=null;},connection:s=>d.connection(s),input:(send,payload)=>d.input(send,payload)};
}

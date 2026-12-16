"""Generate a loopback-only original shop lab from pinned source.
Do not publish this file or modify src/ or the generated production index.
The injected mount port is a TEST port; no actual grant/ledger authority.
"""
import importlib.util, pathlib, sys
root=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("hoja_build",root/"build.py")
build=importlib.util.module_from_spec(spec);spec.loader.exec_module(build)
original=build.read
def replace(s,a,b):
    if s.count(a)!=1: raise RuntimeError("source anchor changed: "+a[:100])
    return s.replace(a,b)
def read(rel):
    s=original(rel)
    if rel=="js/bakery.js":
        s=replace(s,"  function shNewGame(){","  let gcSoloPort=null,gcSoloEntry=false;\n  function shNewGame(){\n    if(!gcSoloPort||!gcSoloEntry)return;")
        s=replace(s,"  function shFinishSolo(){\n    roundFinish();","  function shFinishSolo(){\n    if(gcSoloPort){gcSoloPort.onEnd();return;}\n    roundFinish();")
        s=replace(s,"  function shOpenMenu(){","  function shOpenMenu(){\n    if(gcSoloPort)return;")
        s=replace(s,"if(SH.countdown<=0){roundBegin();SH.phase='day';","if(SH.countdown<=0){SH.phase='day';")
        s=replace(s,"  shCanvas.addEventListener('pointerdown',e=>{","  shCanvas.addEventListener('pointerdown',e=>{\n    if(!gcSoloPort||!gcSoloPort.beforeInput())return;")
        s=replace(s,"  function shFrame(now){\n    if(!SH.on)return;","  function shFrame(now){\n    if(!SH.on||!gcSoloPort)return;gcSoloPort.tick();if(!SH.on)return;")
        s=replace(s,"    shDraw(now,SH.phase==='paused'?0:dt);","    if(!SH.on)return;shDraw(now,SH.phase==='paused'?0:dt);")
        s=replace(s,"  function enterShop(){","  function enterShop(){\n    if(!gcSoloPort||!gcSoloEntry||SH.on)return;")
        s=replace(s,"  function leaveShop(){roundClose();","  function leaveShop(){")
    if rel=="js/controls.js":
        s=replace(s,"if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('sw.js').catch(()=>{});","// Lab only: no service worker.")
        if not s.rstrip().endswith("})();"): raise RuntimeError("closure anchor")
        s=s.rstrip()[:-5]+"""
  if(location.hostname!=='127.0.0.1'||location.hash!=='#solo-original-lab')throw Error('SOLO_LAB_ONLY');
  for(const el of document.querySelectorAll('.screen'))el.hidden=true;
  window.__soloOriginalPort=Object.freeze({
    mount(o){
      if(gcSoloPort||SH.on||o.gameId!=='shop'||o.allowRestart()!==false)throw Error('SOLO_ORIGINAL_LOCKED');
      gcSoloPort=o;gcSoloEntry=true;shopStage='solo';currentGame='shop';choices=['HOJA','NAHANSANG'];
      try{enterShop()}finally{gcSoloEntry=false}
      if(!SH.on){gcSoloPort=null;throw Error('SOLO_ORIGINAL_MOUNT_FAILED')}
      return {stop(){if(!gcSoloPort)return;gcSoloPort=null;leaveShop();stopBgm(0)}};
    },
    state(){return {on:SH.on,phase:SH.phase,time:SH.time,day:SH.day,active:SH.shops[0]?.molds.some(m=>m.state!==0)??false,point:SH.hits.find(h=>h.key==='m'+SH.shops[0]?.id+'_0')?(()=>{const h=SH.hits.find(h=>h.key==='m'+SH.shops[0]?.id+'_0');return [(h.x+h.w/2)/SH.W,(h.y+h.h/2)/SH.H]})():null}},
    retry(){shNewGame()}
  });
})();
"""
    return s
build.read=read
pathlib.Path(sys.argv[1]).write_text(build.build(),encoding="utf-8")

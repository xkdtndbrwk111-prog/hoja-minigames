"""Generate a loopback-only original bubble lab from pinned source.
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
    if rel=="js/bubble.js":
        s=replace(s,"  function bNewMatch(){","  let gcSoloPort=null,gcSoloEntry=false;\n  function bNewMatch(){\n    if(!gcSoloPort||!gcSoloEntry)return;")
        s=replace(s,"  function bEnd(w){","  function bEnd(w){\n    if(gcSoloPort){gcSoloPort.onEnd();return;}")
        s=replace(s,"  function bOpenMenu(){","  function bOpenMenu(){\n    if(gcSoloPort)return;")
        s=replace(s,"if(BB.countdown<=0){roundBegin();BB.phase='playing';","if(BB.countdown<=0){BB.phase='playing';")
        s=replace(s,"    cv.addEventListener('pointerdown',e=>{","    cv.addEventListener('pointerdown',e=>{\n      if(!gcSoloPort||!gcSoloPort.beforeInput())return;")
        s=replace(s,"    cv.addEventListener('pointermove',e=>{","    cv.addEventListener('pointermove',e=>{\n      if(!gcSoloPort||!gcSoloPort.beforeInput())return;")
        s=replace(s,"      if(!cancel)bFire(f);","      if(!cancel&&gcSoloPort&&gcSoloPort.beforeInput())bFire(f);")
        s=replace(s,"  function bFrame(now){\n    if(!BB.on)return;","  function bFrame(now){\n    if(!BB.on||!gcSoloPort)return;gcSoloPort.tick();if(!BB.on)return;")
        s=replace(s,"    BB.fields.forEach(f=>bDrawField(f,now,BB.phase==='paused'?0:dt));","    if(!BB.on)return;BB.fields.forEach(f=>bDrawField(f,now,BB.phase==='paused'?0:dt));")
        s=replace(s,"  function enterBubble(){","  function enterBubble(){\n    if(!gcSoloPort||!gcSoloEntry||BB.on)return;")
        s=replace(s,"  function leaveBubble(){roundClose();","  function leaveBubble(){")
    if rel=="js/keyboard.js":
        s=replace(s,"  function kbAimLoop(t){\n    kbRaf=0;","  function kbAimLoop(t){\n    kbRaf=0;\n    if(!gcSoloPort||!gcSoloPort.beforeInput()){kbHeld.clear();kbLast=0;return;}")
        s=replace(s,"  function kbBubble(code,repeat){","  function kbBubble(code,repeat){\n    if(!gcSoloPort||!gcSoloPort.beforeInput())return false;")
    if rel=="js/controls.js":
        s=replace(s,"if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('sw.js').catch(()=>{});","// Lab only: no service worker.")
        if not s.rstrip().endswith("})();"): raise RuntimeError("closure anchor")
        s=s.rstrip()[:-5]+"""
  if(location.hostname!=='127.0.0.1'||location.hash!=='#solo-original-lab')throw Error('SOLO_LAB_ONLY');
  for(const el of document.querySelectorAll('.screen'))el.hidden=true;
  window.__soloOriginalPort=Object.freeze({
    mount(o){
      if(gcSoloPort||BB.on||o.gameId!=='bubble'||o.allowRestart()!==false)throw Error('SOLO_ORIGINAL_LOCKED');
      gcSoloPort=o;gcSoloEntry=true;bubbleStage='std';currentGame='bubble';aiLevel=1;choices=['HOJA','NAHANSANG'];
      try{enterBubble()}finally{gcSoloEntry=false}
      if(!BB.on){gcSoloPort=null;throw Error('SOLO_ORIGINAL_MOUNT_FAILED')}
      return {stop(){if(!gcSoloPort)return;gcSoloPort=null;leaveBubble();stopBgm(0)}};
    },
    state(){return {on:BB.on,phase:BB.phase,time:BB.time,token:BB.token,shot:!!BB.fields[0]?.shot,score:BB.fields[0]?.score??0}},
    retry(){bNewMatch()}
  });
})();
"""
    return s
build.read=read
pathlib.Path(sys.argv[1]).write_text(build.build(),encoding="utf-8")

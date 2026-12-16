"""Generate a loopback-only original dance lab from pinned source.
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
    if rel=="js/party/page1.js":
        s=replace(s,"  function paStart(){","  let gcSoloPort=null,gcSoloEntry=false;\n  function paStart(){\n    if(!gcSoloPort||!gcSoloEntry)return;")
        s=replace(s,"  function paOpenMenu(){","  function paOpenMenu(){\n    if(gcSoloPort)return;")
        s=replace(s,"  function enterParty(){","  function enterParty(){\n    if(!gcSoloPort||!gcSoloEntry||PS.on)return;")
        s=replace(s,"  function leaveParty(){\n    roundClose();","  function leaveParty(){")
        s=replace(s,"  function paFrame(now){\n    if(!PS.on)return;","  function paFrame(now){\n    if(!PS.on||!gcSoloPort)return;gcSoloPort.tick();if(!PS.on)return;")
        s=replace(s,"    PS.raf=requestAnimationFrame(paFrame);\n  }\n  ","    if(PS.on)PS.raf=requestAnimationFrame(paFrame);\n  }\n  ")
    if rel=="js/dance.js":
        s=replace(s,"    function press(side,e){","    function press(side,e){\n      if(!gcSoloPort||!gcSoloPort.beforeInput())return;")
        s=replace(s,"      active.done=true;\n      const d=active;","      active.done=true;\n      if(gcSoloPort){gcSoloPort.onEnd();return;}\n      const d=active;")
        s=replace(s,"      roundBegin();\n      picker.remove();","      if(active||!gcSoloPort||!gcSoloPort.beforeInput())return;\n      picker.remove();")
    if rel=="js/controls.js":
        s=replace(s,"if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('sw.js').catch(()=>{});","// Lab only: no service worker.")
        if not s.rstrip().endswith("})();"): raise RuntimeError("closure anchor")
        s=s.rstrip()[:-5]+"""
  if(location.hostname!=='127.0.0.1'||location.hash!=='#solo-original-lab')throw Error('SOLO_LAB_ONLY');
  for(const el of document.querySelectorAll('.screen'))el.hidden=true;
  window.__soloOriginalPort=Object.freeze({
    mount(o){
      if(gcSoloPort||PS.on||o.gameId!=='dance'||o.allowRestart()!==false)throw Error('SOLO_ORIGINAL_LOCKED');
      gcSoloPort=o;gcSoloEntry=true;currentGame='dance';PARTY_GAMES.dance.sel='s-easy';choices=['HOJA','NAHANSANG'];
      try{enterParty()}finally{gcSoloEntry=false}
      if(!PS.on){gcSoloPort=null;throw Error('SOLO_ORIGINAL_MOUNT_FAILED')}
      return {stop(){if(!gcSoloPort)return;gcSoloPort=null;leaveParty();stopBgm(0)}};
    },
    state(){return {on:PS.on,phase:PS.run?.state?'playing':'picker',time:PS.elapsed,score:PS.run?.state?.score??0,next:PS.run?.state?.next??0,until:PS.run?.state?PS.run.state.chart.events[PS.run.state.next]?.at-((PS.run.state.audio&&ac&&ac.state==='running')?ac.currentTime-PS.run.state.startAudio:(performance.now()-PS.run.state.startPerf)/1000):null}},
    retry(){paStart()}
  });
})();
"""
    return s
build.read=read
pathlib.Path(sys.argv[1]).write_text(build.build(),encoding="utf-8")

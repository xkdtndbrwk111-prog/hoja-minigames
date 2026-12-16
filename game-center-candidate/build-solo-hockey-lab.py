"""Generate a loopback-only original hockey lab from pinned source.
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
    if rel=="js/hockey.js":
        s=replace(s,"  function resetMatch(){","  let gcSoloPort=null,gcSoloEntry=false;\n  function resetMatch(){\n    if(!gcSoloPort||!gcSoloEntry)return;")
        s=replace(s,"  function finish(){\n    roundFinish();","  function finish(){\n    if(gcSoloPort){gcSoloPort.onEnd();return;}\n    roundFinish();")
        s=replace(s,"  function pause(){","  function pause(){\n    if(gcSoloPort)return;")
        s=replace(s,"  const acceptsInput=()=>inGame&&phase!=='paused'&&phase!=='finished';","  const acceptsInput=()=>inGame&&!!gcSoloPort&&gcSoloPort.beforeInput()&&phase!=='paused'&&phase!=='finished';")
        s=replace(s,"  function startSpecial(i){","  function startSpecial(i){\n    if(i===0&&(!gcSoloPort||!gcSoloPort.beforeInput()))return;")
        s=replace(s,"if(countdown<=0){roundBegin();sfx('goal',.9);","if(countdown<=0){sfx('goal',.9);")
        s=replace(s,"  function frame(t){\n    if(!inGame)return;","  function frame(t){\n    if(!inGame||!gcSoloPort)return;gcSoloPort.tick();if(!inGame)return;")
        s=replace(s,"    updateFx(elapsed);\n    draw();","    if(!inGame)return;updateFx(elapsed);\n    draw();")
        s=replace(s,"  function enterGame(){","  function enterGame(){\n    if(!gcSoloPort||!gcSoloEntry||inGame)return;")
        s=replace(s,"  function leaveGame(){roundClose();","  function leaveGame(){")
    if rel=="js/controls.js":
        s=replace(s,"if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('sw.js').catch(()=>{});","// Lab only: no service worker.")
        if not s.rstrip().endswith("})();"): raise RuntimeError("closure anchor")
        s=s.rstrip()[:-5]+"""
  if(location.hostname!=='127.0.0.1'||location.hash!=='#solo-original-lab')throw Error('SOLO_LAB_ONLY');
  for(const el of document.querySelectorAll('.screen'))el.hidden=true;
  window.__soloOriginalPort=Object.freeze({
    mount(o){
      if(gcSoloPort||inGame||o.gameId!=='hockey'||o.allowRestart()!==false)throw Error('SOLO_ORIGINAL_LOCKED');
      gcSoloPort=o;gcSoloEntry=true;currentGame='hockey';activeStage='basic';aiLevel=1;choices=['HOJA','NAHANSANG'];
      try{enterGame();startCountdown()}finally{gcSoloEntry=false}
      if(!inGame){gcSoloPort=null;throw Error('SOLO_ORIGINAL_MOUNT_FAILED')}
      return {stop(){if(!gcSoloPort)return;gcSoloPort=null;leaveGame();$('menuScreen').hidden=true;stopBgm(0)}};
    },
    state(){return {on:inGame,phase,time:90-clock,target:mallets[0].tx}},
    retry(){resetMatch()}
  });
})();
"""
    return s
build.read=read
pathlib.Path(sys.argv[1]).write_text(build.build(),encoding="utf-8")

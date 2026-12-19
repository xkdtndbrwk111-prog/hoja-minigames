"""Generate a loopback-only original stairs lab from pinned source.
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
    if rel=="js/stairs.js":
        s=replace(s,"  let stairsStage='solo';","  let stairsStage='solo';\n  let gcSoloPort=null,gcSoloEntry=false;")
        s=replace(s,"  function stNew(){\n    hofRefresh();","  function stNew(){\n    if(!gcSoloEntry||!gcSoloPort)return;")
        s=replace(s,"  function stMove(p,turn){","  function stMove(p,turn){\n    if(!gcSoloPort||!gcSoloPort.beforeInput())return;")
        s=replace(s,"  function stGameOver(p){\n    roundFinish();","  function stGameOver(p){\n    if(!gcSoloPort)return;\n    p.over=true;ST.phase='over';gcSoloPort.onEnd(p.idx);return;\n    roundFinish();")
        s=replace(s,"  function stOpenMenu(){","  function stOpenMenu(){\n    if(gcSoloPort)return;")
        s=replace(s,"if(ST.countdown<=0){roundBegin();ST.phase='run';","if(ST.countdown<=0){ST.phase='run';")
        s=replace(s,"  function stFrame(now){\n    if(!ST.on)return;","  function stFrame(now){\n    if(!ST.on||!gcSoloPort)return;gcSoloPort.tick();if(!ST.on)return;")
        s=replace(s,"    stDraw(now,ST.phase==='paused'?0:dt);","    if(!ST.on)return;stDraw(now,ST.phase==='paused'?0:dt);")
        s=replace(s,"  function enterStairs(){","  function enterStairs(){\n    if(!gcSoloPort||!gcSoloEntry||ST.on)return;")
        s=replace(s,"  function leaveStairs(){roundClose();","  function leaveStairs(){")
    if rel=="js/controls.js":
        s=replace(s,"if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol))navigator.serviceWorker.register('sw.js').catch(()=>{});","// Lab: never install original app service worker.")
        if not s.rstrip().endswith("})();"): raise RuntimeError("closure anchor")
        s=s.rstrip()[:-5]+"""
  // Only a loopback CI page exposes this port. The original menu and other
  // screens are unavailable; no legacy score/coin/round writes on solo path.
  if(location.hostname!=='127.0.0.1'||location.hash!=='#solo-original-lab')throw Error('SOLO_LAB_ONLY');
  for(const el of document.querySelectorAll('.screen'))el.hidden=true;
  window.__soloOriginalPort=Object.freeze({
    mount(options){
      if(gcSoloPort||ST.on||options.gameId!=='stairs'||options.allowRestart()!==false)throw Error('SOLO_ORIGINAL_LOCKED');
      gcSoloPort=options;gcSoloEntry=true;stairsStage='solo';currentGame='stairs';choices=['HOJA','NAHANSANG'];
      try{enterStairs()}finally{gcSoloEntry=false}
      if(!ST.on){gcSoloPort=null;throw Error('SOLO_ORIGINAL_MOUNT_FAILED')}
      return {stop(){if(!gcSoloPort)return;gcSoloPort=null;leaveStairs();stopBgm(0);$('stOverlayActions').replaceChildren()}};
    },
    state(){return {on:ST.on,phase:ST.phase,n:ST.n,score:ST.players[0]?.idx??0,turn:ST.players[0]?ST.players[0].dir!==stNextDir(ST.players[0].idx):null}},
    // Read the real hitbox and existing anti-double-tap interval; never
    // dispatch an input or alter the canonical debounce from this port.
    inputTarget(turn){
      const p=ST.players[0];if(!ST.on||ST.phase!=='run'||!p)return null;
      const key=(turn?'t':'c')+p.i,h=ST.hits.find(x=>x.key===key);if(!h)return null;
      const x=h.x+h.w/2,y=h.y+h.h/2,r=stCanvas.getBoundingClientRect();
      return {key,x:x/ST.W*stCanvas.clientWidth,y:y/ST.H*stCanvas.clientHeight,ready:performance.now()-(ST.lastHit.get(key)||0)>=45,top:document.elementFromPoint(r.left+x/ST.W*r.width,r.top+y/ST.H*r.height)?.id??null};
    },
    // Verify the original retry entry is fenced; test only.
    retry(){stNew()}
  });
})();
"""
    return s
build.read=read
out=pathlib.Path(sys.argv[1])
out.write_text(build.build(),encoding="utf-8")

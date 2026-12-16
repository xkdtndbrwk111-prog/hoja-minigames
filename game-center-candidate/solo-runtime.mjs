// Candidate local single-player lifecycle. Only the existing validated
// PhoneClient/launch bridge may supply a committed grant. No solo backend,
// engine selection, ledger or production route is enabled here.
export function createSoloRuntime({driver,bridge,engine,visible=()=>true}){
 let instance=null,busy=false,disposed=false;
 const snapshot=()=>driver.snapshot();
 const active=()=>snapshot().active;
 const stop=()=>{const x=instance;instance=null;x?.stop()};
 const enforce=()=>{driver.tick();if(!['starting','playing'].includes(snapshot().phase))stop()};
 async function run(fn){if(disposed||busy)throw Error('SOLO_BUSY');busy=true;try{await fn();return snapshot()}finally{busy=false}}
 return Object.freeze({
  snapshot,
  select:input=>run(async()=>{if(!visible()||input?.mode!=='solo'||snapshot().phase!=='center')throw Error('SOLO_LOCKED');await bridge.select(input)}),
  consent:()=>run(async()=>{if(!visible()||active()?.mode!=='solo'||snapshot().phase!=='preparing')throw Error('SOLO_LOCKED');await bridge.ready()}),
  pulse:()=>run(async()=>{
   enforce();let s=snapshot();
   if(s.active?.mode!=='solo')return;
   if(s.phase==='authorizing'||s.phase==='settling'){await bridge.reconcile();return}
   if(s.phase!=='starting'||!visible())return;
   if(instance)throw Error('SOLO_ENGINE_DUPLICATE');
   const g=s.active.grant;if(!g||g.payment!=='committed')throw Error('SOLO_GRANT_REQUIRED');
   try{
    // Engine port is synchronous; no await may cross grant/visibility checks.
    instance=engine.mount({gameId:s.active.gameId,attemptId:s.active.attemptId,stopAt:g.stopAt});
    if(!instance||typeof instance.stop!=='function')throw Error('SOLO_ENGINE_PORT');
    enforce();if(snapshot().phase!=='starting'){stop();return}
    driver.engine({type:'engine-started',attemptId:s.active.attemptId,grantId:g.grantId});
   }catch(e){stop();if(snapshot().phase==='starting')driver.engine({type:'start-failed',attemptId:s.active.attemptId});throw e}
   try{await bridge.started()}catch{/* ambiguous report is not a new start */}
  }),
  tick(){if(!disposed)enforce();return snapshot()},
  disconnect(){const s=snapshot();if(s.active?.mode==='solo'&&s.phase==='playing')driver.link({type:'disconnect',attemptId:s.active.attemptId});else if(s.active?.mode==='solo'&&['preparing','authorizing','starting'].includes(s.phase)){driver.link({type:'disconnect',attemptId:s.active.attemptId});stop()}return snapshot()},
  end(reason='normal'){enforce();const s=snapshot();if(s.active?.mode==='solo'&&s.phase==='playing')driver.engine({type:'engine-end',attemptId:s.active.attemptId,reason});stop();return snapshot()},
  dispose(){disposed=true;stop()}
 });
}

// One landscape shell per document. Native controls use normal browser hit testing;
// only canvas/world input calls toGamePoint(), exactly once with raw client coordinates.
import {landscapeGeometry,fitGameLayout,mapGamePoint} from './game-layout.mjs';
const mounted=new WeakSet();
const names=['left','right','top','bottom'];
const px=v=>v+'px';
function setRect(el,r){Object.assign(el.style,{left:px(r.x),top:px(r.y),width:px(r.width),height:px(r.height)});}
export function mountLandscapeGame({layout,onGeometryChange=()=>{},releaseInputs=()=>{},window:win=globalThis.window}={}){
 const doc=win?.document;if(!doc?.body||mounted.has(doc))throw Error('one game shell per document');
 // Validate before altering the document.
 fitGameLayout(landscapeGeometry({width:1,height:1}),layout);
 const root=doc.createElement('div'),shell=doc.createElement('div'),game=doc.createElement('div'),probe=doc.createElement('div');
 root.className='hoja-game-viewport';shell.className='hoja-game-landscape';game.className='hoja-game-protected';
 Object.assign(root.style,{position:'fixed',overflow:'hidden',overscrollBehavior:'none',zIndex:'1000',margin:'0',padding:'0',boxSizing:'border-box'});
 Object.assign(shell.style,{position:'absolute',left:'0',top:'0',transformOrigin:'0 0',overflow:'hidden',boxSizing:'border-box'});
 const slotStyle={position:'absolute',boxSizing:'border-box',overflow:'hidden',minWidth:'0',minHeight:'0'};
 Object.assign(game.style,slotStyle);shell.append(game);
 const slots={};for(const k of names){const e=doc.createElement('div');e.className='hoja-game-slot hoja-game-slot-'+k;Object.assign(e.style,slotStyle);e.hidden=true;shell.append(e);slots[k]=e;}
 Object.assign(probe.style,{position:'absolute',visibility:'hidden',pointerEvents:'none',width:'0',height:'0',paddingTop:'env(safe-area-inset-top, 0px)',paddingRight:'env(safe-area-inset-right, 0px)',paddingBottom:'env(safe-area-inset-bottom, 0px)',paddingLeft:'env(safe-area-inset-left, 0px)'});
 root.append(probe,shell);doc.body.append(root);mounted.add(doc);
 const original=[doc.documentElement,doc.body].map(e=>[e,e.style.overflow,e.style.overscrollBehavior]);
 for(const [e] of original){e.style.overflow='hidden';e.style.overscrollBehavior='none';}
 const vv=win.visualViewport,orientation=win.screen?.orientation;
 let config=layout,geometry=null,placement=null,last='',destroyed=false,locked=false,request=null,raf=0,settleTimers=[];
 function refresh(){
  if(destroyed)return false;
  const width=vv?.width??win.innerWidth,height=vv?.height??win.innerHeight;
  if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return false;
  const style=win.getComputedStyle(probe),insets=Object.fromEntries(names.map(k=>[k,parseFloat(style.getPropertyValue('padding-'+k))||0]));
  const next=landscapeGeometry({width,height,x:vv?.offsetLeft??0,y:vv?.offsetTop??0,insets});
  const plan=fitGameLayout(next,config),sig=JSON.stringify([next,plan]);if(sig===last)return false;
  if(geometry)releaseInputs('geometry');last=sig;geometry=next;placement=plan;
  setRect(root,next.physical);Object.assign(shell.style,{width:px(next.width),height:px(next.height),transform:next.rotated?'translateX('+px(next.physical.width)+') rotate(90deg)':'none'});
  shell.dataset.rotated=String(next.rotated);setRect(game,plan.gameRect);
  for(const k of names){const e=slots[k],s=plan.slots[k];e.hidden=s.mode==='hidden';e.dataset.mode=s.mode;setRect(e,s.rect);}
  onGeometryChange({geometry:structuredClone(next),layout:structuredClone(plan)});return true;
 }
 function schedule(){if(!destroyed&&!raf)raf=win.requestAnimationFrame(()=>{raf=0;refresh();});}
 function settle(){schedule();for(const t of settleTimers)win.clearTimeout(t);settleTimers=[120,400,850].map(ms=>win.setTimeout(schedule,ms));}
 const listeners=[];function listen(target,event,fn){if(target?.addEventListener){target.addEventListener(event,fn);listeners.push([target,event,fn]);}}
 listen(win,'resize',schedule);listen(vv,'resize',schedule);listen(vv,'scroll',schedule);listen(orientation,'change',settle);listen(win,'orientationchange',settle);listen(win,'pageshow',settle);
 listen(win,'blur',()=>releaseInputs('blur'));listen(doc,'visibilitychange',()=>{if(doc.hidden)releaseInputs('hidden');});
 refresh();
 return {root,shell,game,slots,refresh,
  get geometry(){return geometry?structuredClone(geometry):null;},get layout(){return placement?structuredClone(placement):null;},
  setLayout(next){if(destroyed)return false;if(next.gameWidth!==config.gameWidth||next.gameHeight!==config.gameHeight)throw Error('game logical dimensions cannot change in mounted shell');fitGameLayout(geometry,next);config=next;return refresh();},
  toGamePoint(event,options){if(destroyed||!geometry||!placement)return null;const r=root.getBoundingClientRect();const g={...geometry,physical:{...geometry.physical,x:r.left,y:r.top}};return mapGamePoint(g,placement,event?.clientX,event?.clientY,options);},
  // Call directly from an existing user action; unsupported/rejected lock is silent.
  requestLandscape(){if(destroyed||typeof orientation?.lock!=='function')return Promise.resolve(false);if(locked)return Promise.resolve(true);if(request)return request;
   try{request=Promise.resolve(orientation.lock('landscape')).then(()=>{if(destroyed){try{orientation.unlock?.();}catch{}return false;}locked=true;schedule();return true;},()=>false).finally(()=>{request=null;});return request;}catch{return Promise.resolve(false);}
  },
  destroy(){if(destroyed)return;destroyed=true;if(raf)win.cancelAnimationFrame(raf);for(const t of settleTimers)win.clearTimeout(t);for(const [t,e,f] of listeners)t.removeEventListener(e,f);
   try{releaseInputs('destroy');}finally{if(locked)try{orientation?.unlock?.();}catch{}root.remove();for(const [e,overflow,overscroll] of original){e.style.overflow=overflow;e.style.overscrollBehavior=overscroll;}mounted.delete(doc);}
  }
 };
}

// Student admission, selection and inter-round lobby always use the same landscape
// geometry as the game. A portrait-held device rotates the *landscape surface*,
// never switches to a portrait layout. The gameplay shell is a sibling on body.
export function mountLandscapePage(host,{window:win=globalThis.window}={}){
 if(!host||host.ownerDocument!==win?.document||host.dataset.landscapePage)throw Error('invalid landscape page');
 const doc=win.document,styleBefore=host.getAttribute('style'),previous=[doc.documentElement,doc.body].map(e=>[e,e.style.overflow,e.style.overscrollBehavior]);
 const probe=doc.createElement('div');Object.assign(probe.style,{position:'fixed',visibility:'hidden',pointerEvents:'none',width:'0',height:'0',paddingTop:'env(safe-area-inset-top, 0px)',paddingRight:'env(safe-area-inset-right, 0px)',paddingBottom:'env(safe-area-inset-bottom, 0px)',paddingLeft:'env(safe-area-inset-left, 0px)'});doc.body.append(probe);
 host.dataset.landscapePage='true';for(const [e] of previous){e.style.overflow='hidden';e.style.overscrollBehavior='none';}
 Object.assign(host.style,{position:'fixed',margin:'0',maxWidth:'none',maxHeight:'none',minWidth:'0',boxSizing:'border-box',transformOrigin:'0 0',overflowX:'hidden',overflowY:'auto',overscrollBehavior:'contain'});
 const vv=win.visualViewport,orientation=win.screen?.orientation;
 let last='',destroyed=false,raf=0,timers=[],geometry=null;
 function refresh(){if(destroyed)return false;const width=vv?.width??win.innerWidth,height=vv?.height??win.innerHeight;if(!(width>0&&height>0))return false;
  const style=win.getComputedStyle(probe),insets=Object.fromEntries(names.map(k=>[k,parseFloat(style.getPropertyValue('padding-'+k))||0]));
  const g=landscapeGeometry({width,height,x:vv?.offsetLeft??0,y:vv?.offsetTop??0,insets}),key=JSON.stringify(g);if(key===last)return false;last=key;geometry=g;
  Object.assign(host.style,{left:px(g.physical.x),top:px(g.physical.y),width:px(g.safe.width),height:px(g.safe.height),transform:(g.rotated?'translateX('+px(g.physical.width)+') rotate(90deg) ':'')+'translate('+px(g.safe.x)+','+px(g.safe.y)+')'});
  host.style.setProperty('--landscape-w',px(g.safe.width));host.style.setProperty('--landscape-h',px(g.safe.height));
  host.dataset.rotated=String(g.rotated);host.dataset.compact=String(g.safe.height<470);host.dataset.narrow=String(g.safe.width<700);return true;
 }
 function schedule(){if(!destroyed&&!raf)raf=win.requestAnimationFrame(()=>{raf=0;refresh();});}
 function settle(){schedule();for(const t of timers)win.clearTimeout(t);timers=[120,400,850].map(ms=>win.setTimeout(schedule,ms));}
 const listeners=[];function listen(target,event,fn){if(target?.addEventListener){target.addEventListener(event,fn);listeners.push([target,event,fn]);}}
 listen(win,'resize',schedule);listen(vv,'resize',schedule);listen(vv,'scroll',schedule);listen(orientation,'change',settle);listen(win,'orientationchange',settle);listen(win,'pageshow',settle);refresh();
 return {refresh,get geometry(){return geometry?structuredClone(geometry):null;},destroy(){if(destroyed)return;destroyed=true;if(raf)win.cancelAnimationFrame(raf);for(const t of timers)win.clearTimeout(t);for(const [target,event,fn] of listeners)target.removeEventListener(event,fn);probe.remove();for(const k of ['landscapePage','rotated','compact','narrow'])delete host.dataset[k];if(styleBefore===null)host.removeAttribute('style');else host.setAttribute('style',styleBefore);for(const [e,o,s] of previous){e.style.overflow=o;e.style.overscrollBehavior=s;}}};
}

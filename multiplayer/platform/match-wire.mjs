// Optional roster-cache extension of V1. Full snapshots remain supported.
// Ordered WebSocket frames carry the roster generation; never guess missing state.
export function createRosterEncoder(){
 let previous=null,version=0;
 return {encode(view,{baseline=false}={}){
  if(!Array.isArray(view.players))return view;
  const sig=JSON.stringify(view.players),changed=sig!==previous;
  if(changed){previous=sig;version++;}
  const out={...view,rosterVersion:version};
  if(!changed&&!baseline)delete out.players;
  return out;
 }};
}
export function createRosterDecoder(){
 let version=0,players=null;
 return {reset(){version=0;players=null;},decode(view){
  if(!view||!Number.isSafeInteger(view.revision))throw Error('invalid snapshot');
  if(!Object.hasOwn(view,'rosterVersion'))return view;
  if(!Number.isSafeInteger(view.rosterVersion)||view.rosterVersion<1||view.rosterVersion<version)throw Error('invalid roster version');
  if(Array.isArray(view.players)){players=view.players;version=view.rosterVersion;}
  else if(!players||version!==view.rosterVersion)throw Error('missing roster baseline');
  return {...view,players};
 }};
}

// Optional fieldDelta extension. Compare whole values, never infer physics or merge arrays.
// The previous field is scoped to one ordered connection, round and phase.
export function createFieldEncoder(){
 let previous=null;
 return {encode(view,{baseline=false}={}){
  const f=view.field;
  if(!f||typeof f!=='object'||Array.isArray(f)){previous=null;return view;}
  const keys=Object.keys(f).sort(),sig=Object.fromEntries(keys.map(k=>[k,JSON.stringify(f[k])]));
  const full=baseline||!previous||previous.round!==view.round||previous.phase!==view.phase||keys.join('|')!==previous.keys.join('|');
  const out=full?view:{...view,fieldBase:previous.revision,field:Object.fromEntries(keys.filter(k=>k==='events'||sig[k]!==previous.sig[k]).map(k=>[k,f[k]]))};
  previous={round:view.round,phase:view.phase,revision:view.revision,keys,sig};
  return out;
 }};
}
export function createFieldDecoder(){
 let previous=null;
 return {reset(){previous=null;},decode(view){
  if(!view||!Number.isSafeInteger(view.revision))throw Error('invalid snapshot');
  const f=view.field;
  if(Object.hasOwn(view,'fieldBase')){
   if(!previous||!Number.isSafeInteger(view.fieldBase)||view.fieldBase!==previous.revision||view.revision<=previous.revision||view.round!==previous.round||view.phase!==previous.phase||!f||typeof f!=='object'||Array.isArray(f)||Object.keys(f).some(k=>!Object.hasOwn(previous.field,k)))throw Error('missing or incompatible field baseline');
   const field={...previous.field,...f};const {fieldBase,...rest}=view;
   previous={round:view.round,phase:view.phase,revision:view.revision,field};
   return {...rest,field};
  }
  previous=f&&typeof f==='object'&&!Array.isArray(f)?{round:view.round,phase:view.phase,revision:view.revision,field:f}:null;
  return view;
 }};
}

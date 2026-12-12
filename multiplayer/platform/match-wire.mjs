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

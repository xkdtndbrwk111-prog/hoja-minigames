// Collect raw rink-space samples between 60 Hz sends. No physics is performed.
export function createInputBatcher(){
 let seq=0,samples=[],up=null,lastTime=-1;
 function timestamp(t){
  if(!Number.isFinite(t)||t<0||t>1e12||t<=lastTime)return false;
  lastTime=t;return true;
 }
 return {
  move(t,x,y){
   if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>4000||Math.abs(y)>4000||!timestamp(t))return false;
   // A new touch after release must be sent in a later packet so the server
   // observes the release before the new movement.
   if(up!==null)return false;
   samples.push([t,x,y]);if(samples.length>16)samples.shift();return true;
  },
  release(t){if(up!==null||!timestamp(t))return false;up=t;return true;},
  flush(){
   if(!samples.length&&up===null)return null;
   // Server rejects packets spanning over 250 ms. Discard stale samples.
   const end=up??samples[samples.length-1][0];samples=samples.filter(s=>end-s[0]<=250);
   const packet={seq:seq++,s:samples};if(up!==null)packet.up=up;
   samples=[];up=null;return packet;
  },
  // Drop held inputs on disconnect; never replay them. Preserve sequence to
  // handle a replacement socket that did not trigger server presence(false).
  clear(){samples=[];up=null;}
 };
}

// Candidate input only; authoritative wire actions unchanged.
export function createBubbleKeyboard({maxAngle,getAngle,setAngle,canInput,pocket,send,onGesture=()=>{}}){
 const keys=new Set(),left=new Set(["KeyA","ArrowLeft"]),right=new Set(["KeyD","ArrowRight"]);
 const actions=new Set(["KeyW","ArrowUp","Space","KeyS","ArrowDown","KeyQ","Slash"]);
 let local=false,last=null;
 const direction=()=>Number([...keys].some(x=>right.has(x)))-Number([...keys].some(x=>left.has(x)));
 const nudge=d=>{if(d){local=true;setAngle(Math.max(-maxAngle,Math.min(maxAngle,getAngle()+d)))}};
 const release=()=>{keys.clear();local=false;last=null};
 return {
  down(code,repeat=false){
   const aim=left.has(code)||right.has(code);
   if(!aim&&!actions.has(code))return false;
   if(!canInput()){release();return false}
   if(aim){if(!keys.has(code)&&!repeat){keys.add(code);onGesture();nudge((left.has(code)?-1:1)*.018);last=null}return true}
   if(repeat)return true;
   onGesture();
   const a=getAngle();
   if(["KeyW","ArrowUp","Space"].includes(code)){release();send({action:"fire",angle:a})}
   else if(["KeyS","ArrowDown"].includes(code)){release();send({action:"swap",slot:"next"})}
   else{release();send(pocket()?{action:"swap",slot:"keep"}:{action:"skill"})}
   return true;
  },
  up(code){const had=keys.delete(code);if(!keys.size)last=null;return had},
  frame(now){if(!canInput()){release();return}if(!keys.size){last=null;return}const dt=last===null?0:Math.max(0,Math.min(.05,(now-last)/1000));last=now;nudge(direction()*.9*dt)},
  release,ownsAim:()=>local
 };
}

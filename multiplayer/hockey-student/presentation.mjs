// Presentation helpers for the candidate 1440 x 760 authoritative hockey stream.
// No game rules or collision prediction live here.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

// Rotate the right seat 180 degrees, keeping the player's own goal on the left.
// The transform is its own inverse. Coordinates are already in rink space;
// the landscape shell must first map the raw pointer to its game rectangle.
export function seatPoint(point,side,w=1440,h=760){
 if(!point||![point.x,point.y,w,h].every(Number.isFinite)||w<=0||h<=0||![0,1].includes(side))throw Error('invalid rink point');
 return side===0?{x:point.x,y:point.y}:{x:w-point.x,y:h-point.y};
}

// A bounded two-snapshot buffer. Render one broadcast interval behind; never
// extrapolate the puck through an unobserved collision or goal.
export function createMotionBuffer({delayMs=1000/30}={}){
 let previous=null,current=null;
 return {
  reset(){previous=current=null;},
  push(state,receivedAt){
   if(!state||!Number.isSafeInteger(state.t)||!Number.isFinite(receivedAt)||!Array.isArray(state.p)||!Array.isArray(state.m)||state.m.length!==2)return false;
   if(current&&state.t<=current.state.t)return false;
   previous=current;current={state,receivedAt};return true;
  },
  sample(now){
   if(!current)return null;
   const b=current.state,a=previous?.state;
   if(!a||a.st!=='live'||b.st!=='live'||a.ph!==b.ph||!Number.isFinite(now))return b;
   const span=current.receivedAt-previous.receivedAt;
   const f=span>0?clamp((now-delayMs-previous.receivedAt)/span,0,1):1;
   const lerp=(x,y)=>x+(y-x)*f;
   return {...b,p:b.p.map((v,i)=>i<2?lerp(a.p[i],v):v),m:b.m.map((m,i)=>m.map((v,j)=>j<2?lerp(a.m[i][j],v):v))};
  }
 };
}

// Baselines are silent, including the first view after reconnect. Each event
// has a monotonically increasing server sequence, across object and array forms.
export function createEventCursor(){
 let last=null;
 return {
  reset(){last=null;},
  consume(field){
   if(!field)return [];
   const events=Array.isArray(field.events)?field.events:[];
   const seq=e=>Array.isArray(e)?e[0]:e?.seq;
   const latest=Number.isSafeInteger(field.eventSeq)?field.eventSeq:0;
   if(last===null){last=latest;return [];}
   const fresh=events.filter(e=>Number.isSafeInteger(seq(e))&&seq(e)>last).sort((a,b)=>seq(a)-seq(b));
   const out=[];for(const e of fresh){const n=seq(e);if(n>last){out.push(e);last=n;}}
   last=Math.max(last,latest);return out;
  }
 };
}

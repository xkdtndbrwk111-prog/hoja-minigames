// Pure CSS-pixel geometry. No game state, physics, world-size or camera mutation.
const names=['left','right','top','bottom'];
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const positive=x=>finite(x)&&x>0;
const rect=(x,y,width,height)=>({x,y,width,height});
function safeInsets(s={}){
 return Object.fromEntries(names.map(k=>[k,finite(s[k])?Math.max(0,s[k]):0]));
}
export function landscapeGeometry({width,height,x=0,y=0,insets={}}={}){
 if(!positive(width)||!positive(height)||!finite(x)||!finite(y))throw Error('invalid viewport');
 const p=safeInsets(insets),rotated=height>width;
 const W=rotated?height:width,H=rotated?width:height;
 const q=rotated?{top:p.right,right:p.bottom,bottom:p.left,left:p.top}:p;
 // A transient keyboard/viewport resize can make stale insets larger than the viewport.
 const fit=(a,b,total)=>{const k=a+b>total-1?Math.max(0,total-1)/(a+b||1):1;return [a*k,b*k];};
 [q.left,q.right]=fit(q.left,q.right,W);[q.top,q.bottom]=fit(q.top,q.bottom,H);
 return {physical:rect(x,y,width,height),width:W,height:H,rotated,insets:q,safe:rect(q.left,q.top,W-q.left-q.right,H-q.top-q.bottom)};
}
export function viewportToLogical(g,x,y){
 if(!finite(x)||!finite(y))return null;
 const u=x-g.physical.x,v=y-g.physical.y;
 return g.rotated?{x:v,y:g.physical.width-u}:{x:u,y:v};
}
export function logicalToViewport(g,x,y){
 if(!finite(x)||!finite(y))return null;
 return g.rotated?{x:g.physical.x+g.physical.width-y,y:g.physical.y+x}:{x:g.physical.x+x,y:g.physical.y+y};
}
// Required slots have first claim on spare space, never on the protected game rectangle.
// Slots report normal/compact/hidden; a missing required slot is explicitly surfaced.
function allocate(budget,keys,requests){
 const active=keys.filter(k=>requests[k]).map(k=>{
  const r=requests[k],min=r.min??0,ideal=r.ideal??min,priority=r.priority??0;
  if(!positive(min)||!positive(ideal)||ideal<min||!finite(priority))throw Error('invalid slot '+k);
  return {k,min,ideal,priority,required:r.required===true,size:0};
 }).sort((a,b)=>Number(b.required)-Number(a.required)||b.priority-a.priority||keys.indexOf(a.k)-keys.indexOf(b.k));
 let left=Math.max(0,budget);
 for(const r of active)if(left+1e-7>=r.min){r.size=Math.min(left,r.min);left=Math.max(0,left-r.size);}
 for(const r of active)if(r.size){const extra=Math.min(left,r.ideal-r.size);r.size+=extra;left-=extra;}
 return Object.fromEntries(active.map(r=>[r.k,{size:r.size,required:r.required,mode:!r.size?'hidden':r.size+1e-7>=r.ideal?'normal':'compact'}]));
}
export function fitGameLayout(g,{gameWidth,gameHeight,axis='both',slots={},balanceSides=false,reserveBottom=false}={}){
 if(!positive(gameWidth)||!positive(gameHeight)||!['vertical','horizontal','both'].includes(axis)||!g?.safe)throw Error('invalid layout');
 if(Object.keys(slots).some(k=>!names.includes(k)))throw Error('unknown slot');
 const s=g.safe,bottomReserve=reserveBottom&&slots.bottom?Math.min(s.height*.12,Math.max(1,Math.min(slots.bottom.ideal??64,Math.max(slots.bottom.min??32,s.height*.075)))):0,scale=Math.min(s.width/gameWidth,(s.height-bottomReserve)/gameHeight),gw=gameWidth*scale,gh=gameHeight*scale;
 const side=allocate(s.width-gw,axis==='horizontal'?[]:['left','right'],slots);
 const ends=allocate(s.height-gh,axis==='vertical'?(reserveBottom?['bottom']:[]):['top','bottom'],slots);if(bottomReserve>0)ends.bottom={size:bottomReserve,required:slots.bottom.required===true,mode:bottomReserve>=slots.bottom.ideal?'normal':'compact'};
 if(balanceSides&&axis==='vertical'&&slots.left&&slots.right){const half=Math.max(0,(s.width-gw)/2);for(const k of ['left','right'])if(half>=slots[k].min){side[k]={size:half,required:slots[k].required===true,mode:half>=slots[k].ideal?'normal':'compact'};}else side[k]={size:0,required:slots[k].required===true,mode:'hidden'};}
 const a={...side,...ends},size=k=>a[k]?.size??0;
 const x=balanceSides&&axis==='vertical'?s.x+(s.width-gw)/2:s.x+(s.width-gw-size('left')-size('right'))/2+size('left');
 const y=s.y+(s.height-gh-size('top')-size('bottom'))/2+size('top');
 const gameRect=rect(x,y,gw,gh);
 const boxes={left:rect(x-size('left'),s.y,size('left'),s.height),right:rect(x+gw,s.y,size('right'),s.height),top:rect(x,y-size('top'),gw,size('top')),bottom:rect(x,y+gh,gw,size('bottom'))};
 const out=Object.fromEntries(names.map(k=>[k,{rect:boxes[k],mode:a[k]?.mode??'hidden',required:slots[k]?.required===true}]));
 return {gameRect,gameWidth,gameHeight,scale,slots:out,unplacedRequired:names.filter(k=>out[k].required&&out[k].mode==='hidden')};
}
export function mapGamePoint(g,layout,clientX,clientY,{allowOutside=false}={}){
 const p=viewportToLogical(g,clientX,clientY);if(!p)return null;
 const {gameRect:r,scale,gameWidth,gameHeight}=layout;
 const x=(p.x-r.x)/scale,y=(p.y-r.y)/scale;
 if(!allowOutside&&(x< -1e-7||x>gameWidth+1e-7||y< -1e-7||y>gameHeight+1e-7))return null;
 return allowOutside?{x,y}:{x:Math.max(0,Math.min(gameWidth,x)),y:Math.max(0,Math.min(gameHeight,y))};
}

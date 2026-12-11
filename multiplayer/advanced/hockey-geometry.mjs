// Original collision sweep and ordinary rebound math. Skills, rink stages, items and match loop not ported.
function hockeySweepSolid(ox,oy,x,y,bx,by,r,side){
    const ax=ox-bx,ay=oy-by,dx=x-ox,dy=y-oy,d=Math.hypot(ax,ay);
    if(d<r){
      const nx=d>1e-6?ax/d:(side===0?-1:1),ny=d>1e-6?ay/d:0;
      return {x:bx+nx*r,y:by+ny*r,blocked:true};
    }
    const a=dx*dx+dy*dy,b=ax*dx+ay*dy,c=ax*ax+ay*ay-r*r;
    if(a<1e-10||b>=0||b*b-a*c<0)return {x,y,blocked:false};
    const t=(-b-Math.sqrt(Math.max(0,b*b-a*c)))/a;
    if(t<0||t>1)return {x,y,blocked:false};
    // Stop at first contact. A sideways drag can slide around on subsequent ticks.
    return {x:ox+dx*Math.max(0,t-1e-4),y:oy+dy*Math.max(0,t-1e-4),blocked:true};
  }
  
export {hockeySweepSolid};
export function puckCap(rallyHits){return Math.min(1750,1000*Math.pow(1.05,Math.max(0,rallyHits)));}
export function rebound({vx,vy,svx,svy,nx,ny,side,rallyHits,guaranteed=false,pinned=false}){
 const tx=-ny,ty=nx,vInc=vx*nx+vy*ny,fwd=pinned?0:Math.max(0,svx*nx+svy*ny),relative=(vx-svx)*nx+(vy-svy)*ny;
 if(relative>=0)return null;
 const isSmash=guaranteed||fwd>=850;let vn=Math.max(0,-vInc)*.8+Math.min(fwd,1500)*1.2;const vt=(vx*tx+vy*ty)*.88+(svx*tx+svy*ty)*.24;vn=Math.max(vn,250);
 let ovx=nx*vn+tx*vt,ovy=ny*vn+ty*vt,out=Math.hypot(ovx,ovy),cap=puckCap(rallyHits);if(isSmash)cap=Math.min(1750,cap*1.22);
 const target=guaranteed?1750:Math.min(out*(isSmash?1.1:1),cap);ovx*=target/out;ovy*=target/out;out=target;
 if(Math.abs(ovx)<out*.2){ovx=(ovx===0?(side===0?1:-1):Math.sign(ovx))*out*.2;ovy=Math.sign(ovy||1)*out*.98;}return {vx:ovx,vy:ovy,isSmash,fwd};
}

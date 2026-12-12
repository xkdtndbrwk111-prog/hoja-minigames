import {B_W,B_LY,B_D,B_MAXANG} from '../../src/shared/bubble-rules.mjs';
export function bubbleAim(point,previous=0){const dx=point.x-B_W/2,dy=B_LY-point.y;return Math.hypot(dx,dy)<34?previous:Math.max(-B_MAXANG,Math.min(B_MAXANG,Math.atan2(dx,Math.max(dy,6))));}
export function bubbleControl(point,pocket=false){
 const y=B_LY+B_D*.08;
 if(Math.hypot(point.x-(B_W/2+B_D*2.1),point.y-y)<B_D*.78)return {action:'swap',slot:'next'};
 if(Math.abs(point.x-(B_W/2-B_D*2.1))<B_D*.94&&Math.abs(point.y-y)<B_D*.94)return pocket?{action:'swap',slot:'keep'}:{action:'skill'};
 return null;
}

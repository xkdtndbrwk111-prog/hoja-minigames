// Render-only bounded forward sampling. No mutation of authoritative rows, outcome or score.
import {B_H,bAdvanceFlight} from '../../src/shared/bubble-rules.mjs';
export const MAX_VISUAL_LEAD_MS=1000/15;
export function sampleBubbleMotion(field,elapsedMs,{online=true,reduced=false}={}){
 const dt=online&&!reduced&&Number.isFinite(elapsedMs)?Math.max(0,Math.min(MAX_VISUAL_LEAD_MS,elapsedMs))/1000:0;
 const shot=field.shot?{...field.shot}:null;
 if(shot&&dt)bAdvanceFlight(field,shot,dt);
 return {shot,slide:Math.max(0,field.slide-dt*B_H*3.2)};
}

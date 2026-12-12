import {BubbleSurvival} from './bubble-survival.mjs';
import {BUBBLE_HZ} from './bubble-field.mjs';
import {B_SKILLS} from '../../src/shared/bubble-rules.mjs';
export function bubbleGame({mode='individual',stage='std',seed=1,durationMs=90000}={}){
 return {hz:BUBBLE_HZ,eligible:Object.keys(B_SKILLS),create:roster=>new BubbleSurvival({roster,mode,stage,seed,durationMs})};
}

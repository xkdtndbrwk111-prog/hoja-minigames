import {BubbleSurvival} from './bubble-survival.mjs';
import {BUBBLE_HZ} from './bubble-field.mjs';
import {B_SKILLS} from '../../src/shared/bubble-rules.mjs';
export function bubbleGame({mode='individual',stage='std',seed=1,durationMs=90000,seriesRounds=null}={}){
 if(seriesRounds!==null&&(![1,3,5].includes(seriesRounds)||mode!=='individual'))throw Error('invalid battle royale series');
 return {hz:BUBBLE_HZ,seriesRounds,eligible:Object.keys(B_SKILLS),create:roster=>new BubbleSurvival({roster,mode,stage,seed,durationMs})};
}

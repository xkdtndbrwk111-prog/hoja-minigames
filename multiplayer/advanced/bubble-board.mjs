// Shared rules; transport-specific routing stays outside the board.
import {B_STAGES,B_R,B_D,B_H,B_COLS,B_DEAD,B_W,B_LY,B_FH,B_ROCK,B_BOMB,B_SPEED,B_MAXANG,B_FACES,B_TINT,B_MATCH_MS,B_EXTRA_MS,B_SKILLS,bOdd,bX,bY,bNeighbors,bGet,bSet,bCluster,bFloating,bLowest,bVerdict,bPresentColors,bRandomRow,bPlaceSnap,bTrace,bSkillCells,bRng,bDrawColor,bNextBall,bAdvanceFlight,bBombCells,bInsertRow,bRemovalScore,bAttackRows,bRockCount,bChargeGain,bPushInterval} from '../../src/shared/bubble-rules.mjs';
export {B_STAGES,B_R,B_D,B_H,B_COLS,B_DEAD,B_W,B_LY,B_FH,B_ROCK,B_BOMB,B_SPEED,B_MAXANG,B_FACES,B_TINT,B_MATCH_MS,B_EXTRA_MS,B_SKILLS,bOdd,bX,bY,bNeighbors,bGet,bSet,bCluster,bFloating,bLowest,bVerdict,bPresentColors,bRandomRow,bPlaceSnap,bTrace,bSkillCells,bRng,bDrawColor,bNextBall,bAdvanceFlight,bBombCells,bInsertRow,bRemovalScore,bAttackRows,bRockCount,bChargeGain,bPushInterval} from '../../src/shared/bubble-rules.mjs';
export function createBubbleBoard(stageId,seed){const stage=B_STAGES.find(s=>s.id===stageId);if(!stage)throw Error('stage');const random=bRng(seed),rows=Array.from({length:stage.rows},()=>bRandomRow(stage,random,stage.rocks?.08:0));return {stage,rows,shift:0,random,score:0,combo:0,pending:0,pendingRocks:[],lost:false};}
export function pushRow(f,rocks=0){bInsertRow(f,rocks,f.random);f.lost=bLowest(f)>=B_DEAD;}
// Pure board result. No implicit rival, self-cancel or hostile insertion.
export function resolveBubble(f,r,c,v,skill=null){
 if(f.lost||!Number.isInteger(r)||r<0||r>B_DEAD+2||!Number.isInteger(c)||c<0||c>=B_COLS||![1,2,3,4,5,B_BOMB].includes(v)||bGet(f,r,c)||r>0&&!bNeighbors(f,r,c).some(([a,b])=>bGet(f,a,b)))throw Error('invalid impact');
 bSet(f,r,c,v);const slide=f.slide||0,xy=([a,b])=>[bX(f,a,b),bY(a)-slide],piece=([a,b])=>({xy:xy([a,b]),v:bGet(f,a,b)}),before=skill==='match'?bNeighbors(f,r,c).map(([a,b])=>[a,b,bGet(f,a,b)]):[];let pop=skill?bSkillCells(f,r,c,v,skill):v===B_BOMB?bBombCells(f,r,c,f.random):bCluster(f,r,c);if(!skill&&v!==B_BOMB&&pop.length<3)pop=[];
 const visual={impact:xy([r,c]),pops:pop.map(piece),falls:[],changed:before.filter(([a,b,w])=>w!==bGet(f,a,b)).map(([a,b,w])=>({xy:xy([a,b]),from:w,to:v})),edges:[]};
 if(skill==='lightning')for(let n=1;n<pop.length;n++){const [a,b]=pop[n],adj=bNeighbors(f,a,b),parent=pop.slice(0,n).find(([x,y])=>adj.some(([p,q])=>p===x&&q===y));if(parent)visual.edges.push([xy(parent),xy(pop[n])]);}
 let dropped=0,attack=0,rocks=0,clear=false;
 if(pop.length){f.combo++;for(const [a,b] of pop)bSet(f,a,b,0);const fl=bFloating(f);visual.falls=fl.map(piece);dropped=fl.length;for(const [a,b] of fl)bSet(f,a,b,0);f.score+=bRemovalScore(pop.length,dropped);attack=bAttackRows(pop.length,dropped,f.combo);rocks=bRockCount(f.combo);
 if(bLowest(f)<0){clear=true;f.score+=300;for(let k=0;k<3;k++){f.rows.unshift(bRandomRow(f.stage,f.random,0));f.shift^=1;}}
 }else f.combo=0;
 f.lost=bLowest(f)>=B_DEAD;return {removed:pop.length,dropped,attack,rocks,clear,score:f.score,visual};
}
// Compatibility for the previous 1v1 headless probe; not used by new survival adapter.
export function settleBubble(f,rival,r,c,v){const res=resolveBubble(f,r,c,v);let attack=res.attack;const canceled=Math.min(attack,f.pending);f.pending-=canceled;f.pendingRocks.splice(0,canceled);attack-=canceled;if(attack){rival.pending+=attack;for(let k=0;k<attack;k++)rival.pendingRocks.push(k===0?res.rocks:0);}if(res.clear){rival.pending+=2;rival.pendingRocks.push(0,0);}if(f.pending>0){f.pending--;pushRow(f,f.pendingRocks.shift()||0);}return {...res,attack};}

import {rng} from '../physics.mjs';import {shuffle} from '../suite/board-rules.mjs';
// Original five-leg random party rally and extra rounds if tied. Only approved adapters included.
export const RALLY_POOL=['tug','mole','pop','rush','draw','match','simon','stroop','four','bomb','slash','flap','bricks','stack','paint','dots','calc','spot','rps','archery','balloon','dodge','sort','tron','tiles','flash'];
export const RALLY_STAGE={rush:'r16',match:'p6',bomb:'n30',paint:'s20',dots:'n3'};
export class Rally{
 constructor(seed,eligible){const pool=RALLY_POOL.filter(g=>eligible.includes(g));if(pool.length<5)throw Error('insufficient approved games');this.games=shuffle(pool,rng(seed));this.index=0;this.wins=[0,0];this.result=null;this.revision=0;this.phase='ready';}
 start(revision){if(revision!==this.revision||this.phase!=='ready')throw Error('rally state');this.phase='playing';this.revision++;return {game:this.games[this.index],stage:RALLY_STAGE[this.games[this.index]]||null,index:this.index};}
 finish(revision,{index,game,winner}){if(revision!==this.revision||this.phase!=='playing'||index!==this.index||game!==this.games[index]||![0,1,2].includes(winner))throw Error('result mismatch');if(winner)this.wins[winner-1]++;this.index++;this.revision++;if(this.index>=5&&this.wins[0]!==this.wins[1]||this.index>=this.games.length){this.phase='finished';this.result={winner:this.wins[0]===this.wins[1]?0:this.wins[0]>this.wins[1]?1:2,wins:[...this.wins]};}else this.phase='ready';}
 view(){return {revision:this.revision,phase:this.phase,index:this.index,wins:[...this.wins],game:this.games[this.index]||null,result:structuredClone(this.result)};}
}

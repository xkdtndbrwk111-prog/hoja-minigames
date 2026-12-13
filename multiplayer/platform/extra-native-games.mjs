// Isolated native-host adapters. No advertised pool capability until P5
// accepts the game-specific result schema and physical capacity is measured.
import {classroomGame} from './classroom-games.mjs';
export const EXTRA_GAMES=Object.freeze({
 'infinite-stairs':Object.freeze({engine:'stairs',mode:'race',min:2,max:30,durationMs:40000}),
 'fish-bread':Object.freeze({engine:'bakery',mode:'coop',sizes:Object.freeze([2,4]),durationMs:120000}),
 'dance':Object.freeze({engine:'dance',mode:'coop',sizes:Object.freeze([2]),durationMs:63000})
});
export function extraGame(gameId,capacity){
 const c=EXTRA_GAMES[gameId];
 if(!Object.hasOwn(EXTRA_GAMES,gameId)||!Number.isInteger(capacity)||!(c.sizes?c.sizes.includes(capacity):capacity>=c.min&&capacity<=c.max))throw Error('unsupported game or capacity');
 const factory=classroomGame({game:c.engine,people:c.sizes?capacity:2});
 return {hz:factory.hz,create(roster){
  if(roster.some(p=>p.classId!==roster[0].classId)||c.sizes&&roster.length!==capacity)throw Error('invalid class or co-op roster size');
  const inner=factory.create(roster);
  const member=new Map(roster.map(p=>[p.id,p]));
  function history(){
   if(inner.phase!=='finished')return [];
   const r=inner.history()[0];if(!r)throw Error('missing outcome');
   const base={schema:2,gameId,round:1,mode:c.mode};
   if(c.mode==='race'){
    return [{...base,reason:'race-complete',rows:r.rows.map(p=>({id:p.id,number:member.get(p.id).number,classId:member.get(p.id).classId,score:p.score,rank:p.rank,completedAt:p.completedAt,outcome:p.outcome}))}];
   }
   // A single shared outcome, never copy a team score into each student's record.
   const {team,...metrics}=r;
   return [{...base,reason:'cooperative-complete',rows:roster.map(p=>({id:p.id,number:p.number,classId:p.classId})),metrics}];
  }
  return {get phase(){return inner.phase},get round(){return inner.round},startRound:t=>inner.startRound(t),prepareNextRound(){throw Error('single round only')},command:(id,input)=>inner.command(id,input),step:()=>inner.step(),view:id=>({...inner.view(id),gameId,...(inner.phase==='waiting'?{round:1}:{})}),history,
   scoreboard(){const v=inner.scoreboard();if(c.mode==='race'){const state=inner.view(roster[0].id).state;return {...v,gameId,mode:c.mode,remainingMs:state?Math.max(0,Math.ceil(state.endAt-state.now)):null,players:v.players.map(p=>({...p,score:p.floor??null})),final:history()[0]??null};}
    const first=inner.view(roster[0].id);return {...v,gameId,mode:c.mode,metrics:first.coop?.metrics??[],remainingMs:v.remainingMs??null,final:history()[0]??null};
   }
  };
 }};
}

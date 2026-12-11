// One contextual competition HUD; own game score remains in the game renderer.
export function competitionHud({mode,kind}){
 if(mode==='tournament')return 'tournament-notice';
 if(mode==='duel'||mode==='coop')return null;
 if(['race','class'].includes(mode))return kind==='position'?'position':kind==='score'?'score':null;
 return null;
}

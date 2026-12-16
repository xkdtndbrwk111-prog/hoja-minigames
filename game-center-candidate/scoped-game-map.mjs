// Trusted composition opt-in only: no quotes or URL can enable these games.
const base=Object.freeze({bubble:'puzzle-bubble',hockey:'air-hockey'});
const extras=Object.freeze({stairs:'infinite-stairs',shop:'fish-bread',dance:'dance'});
export function scopedGameMap(extraScopedGames=false){
 if(typeof extraScopedGames!=='boolean')throw Error('SCOPED_GAME_CONFIG');
 return Object.freeze(extraScopedGames?{...base,...extras}:{...base});
}
export function extraCapacity(game,n,enabled=false){
 if(!enabled||!Number.isInteger(n)||n<2||n>22)return false;
 return game==='stairs'||game==='shop'&&(n===2||n===4)||game==='dance'&&n===2;
}

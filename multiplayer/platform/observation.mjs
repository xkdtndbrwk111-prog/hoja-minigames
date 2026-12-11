// Shared read-only observation schema v1. Do not expose private player state.
const phase=(start,now,final)=>final?'finished':start===null?'lobby':now<start?'countdown':'playing';
const seat=(id,score,ready,terminal,stale=false,rank=null)=>({id:String(id),score:Number.isFinite(score)?score:0,ready:!!ready,terminal:terminal||null,stale:!!stale,rank:Number.isInteger(rank)?rank:null});
function envelope({id,game,stage=null,start,now,final,players,scene=null,end=null}){
 return {schema:1,roomId:String(id),game,stage,phase:phase(start,now,final),countdownMs:start!==null&&now<start?start-now:0,remainingMs:end===null?null:Math.max(0,end-now),players,scene};
}
const ranks=final=>new Map((final?.rows||[]).map(x=>[x.id,x.rank]));
export function localObservation(room,id='A',game=room.game||'flap'){
 const key=room.players.keys().next().value;if(key)room.view(key);
 const now=room.clock(),rr=ranks(room.final);
 const players=[...room.players.values()].map(p=>seat(p.id,p.score,p.ready,p.terminal,!p.terminal&&room.startAt!==null&&now>room.startAt+3000&&(p.seen===null||now-p.seen>3000),rr.get(p.id)));
 players.sort((a,b)=>(a.rank??999)-(b.rank??999)||b.score-a.score||a.id.localeCompare(b.id));
 return envelope({id,game,start:room.startAt,now,final:room.final,players,end:room.startAt===null?null:room.startAt+room.duration*1000});
}
export function suiteObservation(room,id='A'){
 const now=room.clock();room.tick(now);const m=room.match&&now>=room.startAt?room.match:null,final=m?.result||null,rr=ranks(final);
 const players=[...room.players.values()].map(p=>{const i=Number(p.seat)-1,r=room.type==='race'?m?.players.get(p.seat):null;return seat(p.seat,room.type==='race'?r?.score:m?.scores?.[i],p.ready,final?'finished':r?.done?'complete':null,false,rr.get(p.seat)??(final&&room.type!=='race'&&final.winner===i+1?1:null));});
 let scene=null;
 // Only visible board state; hide answers, hidden decks, sequences, RNG and reaction cues.
 if(m&&room.type!=='race'&&!['match','simon','bomb','draw'].includes(room.game)){
 const s=m.view(now);
 if(Array.isArray(s.board))scene={kind:'board',n:s.n,cells:[...s.board],turn:s.turn};
 else if(s.game==='dots')scene={kind:'dots',n:s.n,edges:{...s.edges},boxes:[...s.boxes]};
 else if(s.game==='paint')scene={kind:'grid',width:24,height:12,cells:[...s.cells]};
 else if(s.game==='tron')scene={kind:'grid',width:64,height:34,cells:[...s.grid]};
 else if(s.game==='tug')scene={kind:'tug',position:s.pos};
 }
 return envelope({id,game:room.game,stage:room.stage,start:room.startAt,now,final,players,scene,end:m?.endAt??null});
}
export function volleyObservation(room){
 const now=room.clock(),snap=room.match?.snapshot(),s=snap?.state;
 const players=room.seats.map(p=>seat(String(p.side+1).padStart(3,'0'),s?.scores[p.side],p.ready,room.ended?'finished':null,!p.socket||p.socket.readyState!==1,s?.winner===p.side?1:null));
 const scene=s&&now>=room.startAt?{kind:'volley',W:s.W,H:s.H,GY:s.GY,stage:s.stage,players:s.players.map(({side,x,y})=>({side,x,y})),ball:{x:s.ball.x,y:s.ball.y,hot:s.ball.hot}}:null;
 return envelope({id:room.id,game:'volley',stage:room.stage,start:room.startAt,now,final:room.ended,players,scene,end:room.startAt===null?null:room.startAt+300000});
}

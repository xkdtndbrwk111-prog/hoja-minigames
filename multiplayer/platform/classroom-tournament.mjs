// Existing src/js/tournament.js bracket helpers, no coin or storage UI.
import {planTeamPairs} from './team-pairing.mjs';
  function tmShuffle(list,rng=Math.random){
    const out=list.slice();for(let i=out.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[out[i],out[j]]=[out[j],out[i]];}return out;
  }
  function tmBracket(ids,rng=Math.random){
    if(!Array.isArray(ids)||ids.length<2||ids.length>40||ids.some(id=>typeof id!=='string'||!id)||new Set(ids).size!==ids.length)throw Error('invalid entrants');
    const size=2**Math.ceil(Math.log2(ids.length)),half=size/2,shuffled=tmShuffle(ids,rng),extra=tmShuffle(Array.from({length:half},(_,i)=>i),rng);
    const first=shuffled.slice(0,half).map(a=>({a,b:null,winner:a,bye:true}));
    extra.slice(0,ids.length-half).forEach((slot,i)=>{const m=first[slot];m.b=shuffled[half+i];if(rng()<.5)[m.a,m.b]=[m.b,m.a];m.winner=null;m.bye=false;});
    const rounds=[first];for(let n=half/2;n>=1;n/=2)rounds.push(Array.from({length:n},()=>({a:null,b:null,winner:null,bye:false})));
    tmPropagate(rounds);return rounds;
  }
  function tmPropagate(rounds){
    for(let r=0;r<rounds.length;r++)rounds[r].forEach((m,i)=>{if(m.fa&&m.fb){const f=x=>x.id??rounds[x.ref[0]][x.ref[1]].winner;m.a=f(m.fa);m.b=f(m.fb);}else if(r>0){m.a=rounds[r-1][i*2].winner;m.b=rounds[r-1][i*2+1].winner;}});
  }
  function tmNext(rounds){
    for(let r=0;r<rounds.length;r++)for(let i=0;i<rounds[r].length;i++){const m=rounds[r][i];if(m.a&&m.b&&!m.winner)return {r,i,m};}
    return null;
  }
  function tmResolve(rounds,r,i,winner){
    const next=tmNext(rounds);if(!next||next.r!==r||next.i!==i||![next.m.a,next.m.b].includes(winner))return false;
    next.m.winner=winner;tmPropagate(rounds);return true;
  }
  function tmRefundable(t,now=Date.now()){
    return Boolean(t&&t.charge&&!t.refundLocked&&(t.firstStart==null||(t.firstEnd??now)-t.firstStart<10000));
  }

  // Compact single elimination: store only played matches. Direct seeds are
  // carried into the next round, not represented as fake wins or empty cards.
  function tmSize(n){return n>32?40:n>24?32:n>16?24:2**Math.ceil(Math.log2(n));}
  function tmCompact(ids,rng=Math.random,firstDraw=null){
    if(!Array.isArray(ids)||ids.length<2||ids.length>40||new Set(ids).size!==ids.length)throw Error('invalid entrants');
    const p=2**Math.floor(Math.log2(ids.length)),extra=ids.length-p,sh=firstDraw?[...firstDraw.unpaired]:tmShuffle(ids,rng);
    const firstPairs=firstDraw?firstDraw.pairs.map(x=>[x.a,x.b]):null;
    const prelim=[],slots=[],rounds=[];
    // Spread prelim winners across opposite main matches before filling both sides.
    const positions=tmShuffle(Array.from({length:p/2},(_,i)=>i),rng).map(i=>i*2+(rng()<.5?0:1));
    const candidates=positions.concat(tmShuffle(positions.map(i=>i^1),rng));
    const chosen=new Set(candidates.slice(0,extra));
    for(let i=0;i<p;i++){
      if(chosen.has(i)){const j=prelim.length;const [a,b]=firstPairs?firstPairs.shift():[sh.shift(),sh.shift()];prelim.push({a,b,winner:null,slot:i});slots.push({ref:[0,j]});}
      else slots.push({id:sh.shift()});
    }
    if(extra)rounds.push(prelim);
    if(firstPairs&&!extra){slots.length=0;for(const [a,b] of firstPairs)slots.push({id:a},{id:b});}
    let feeds=slots;
    while(feeds.length>=2){
      const ri=rounds.length,ms=[];
      for(let i=0;i<feeds.length;i+=2){const [fa,fb]=feeds.slice(i,i+2);ms.push({a:fa.id??null,b:fb.id??null,fa,fb,winner:null});}
      rounds.push(ms);feeds=ms.map((_,i)=>({ref:[ri,i]}));
    }
    tmPropagate(rounds);return rounds;
  }
  const tmDualAllowed=n=>n>=3&&n!==5;
  function tmPoolMatches(ids){return [{a:ids[0],b:ids[1],winner:null},{a:ids[1],b:ids[2],winner:null},{a:ids[2],b:ids[0],winner:null}];}
  function tmGroups(ids,rng=Math.random){
    if(!tmDualAllowed(ids.length))throw Error('dual unavailable');
    const sh=tmShuffle(ids,rng),count=Math.ceil(ids.length/4),small=Math.floor(ids.length/count),big=ids.length%count;
    return Array.from({length:count},(_,i)=>{const members=sh.splice(0,small+(i<big?1:0));return {members,qualified:[],matches:members.length===4?[{a:members[0],b:members[1],winner:null},{a:members[2],b:members[3],winner:null},{a:null,b:null,winner:null},{a:null,b:null,winner:null},{a:null,b:null,winner:null}]:tmPoolMatches(members)};});
  }
  const tmLoser=m=>m.winner?(m.winner===m.a?m.b:m.a):null;
  function tmAdvanceGroup(g){
    const m=g.matches;
    if(g.members.length===4){
      if(m[0].winner&&m[1].winner){m[2].a=m[0].winner;m[2].b=m[1].winner;m[3].a=tmLoser(m[0]);m[3].b=tmLoser(m[1]);}
      if(m[2].winner&&m[3].winner){m[4].a=tmLoser(m[2]);m[4].b=m[3].winner;}
      if(m[4].winner)g.qualified=[m[2].winner,m[4].winner];
    }else if(m.every(x=>x.winner)){
      // A 3-person circular 1-1 tie plays another full pool; no lottery.
      const last=m.slice(-3),scores=g.members.map(id=>({id,n:last.filter(x=>x.winner===id).length})).sort((a,b)=>b.n-a.n);
      if(scores.every(x=>x.n===1))m.push(...tmPoolMatches(g.members));
      else g.qualified=scores.slice(0,2).map(x=>x.id);
    }
  }
  function tmPlan(ids,format,rng=Math.random){return format==='dual'?{groups:tmGroups(ids,rng),rounds:[]}:{groups:[],rounds:tmCompact(ids,rng)};}
  function tmPlanNext(t){
    for(let g=0;g<(t.groups||[]).length;g++){
      const ms=t.groups[g].matches;for(let i=0;i<ms.length;i++)if(ms[i].a&&ms[i].b&&!ms[i].winner)return {g,i,m:ms[i],key:'g'+g+':'+i};
      if(!t.groups[g].qualified.length)return null;
    }
    const n=tmNext(t.rounds);return n?{...n,key:'r'+n.r+':'+n.i}:null;
  }
  function tmSeeded(seed){let x=(seed|0)||1;return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};}
  function tmPlanResolve(t,next,id,rng=tmSeeded(t.drawSeed??t.created??1)){
    const n=tmPlanNext(t);if(!n||n.key!==next.key||![n.m.a,n.m.b].includes(id))return false;
    if(n.g!=null){n.m.winner=id;tmAdvanceGroup(t.groups[n.g]);if(t.groups.every(g=>g.qualified.length===2)&&!t.rounds.length)t.rounds=tmCompact(t.groups.flatMap(g=>g.qualified),rng);}
    else if(!tmResolve(t.rounds,n.r,n.i,id))return false;
    t.completed++;return true;
  }
  function tmTotal(t){return (t.groups||[]).length?t.groups.reduce((n,g)=>n+g.matches.length,0)+2*t.groups.length-1:t.players.length-1;}
  const tmChampion=t=>t?.rounds?.at(-1)?.[0]?.winner||null;
  const tmClone=o=>JSON.parse(JSON.stringify(o));

export class ClassroomTournament{
 #t;#active=null;#revision=0;
 constructor(ids,format='single',seed=1){if(!['single','dual'].includes(format)||!Array.isArray(ids)||ids.length<2||ids.length>40||ids.some(id=>typeof id!=='string'||!id)||new Set(ids).size!==ids.length)throw Error('invalid entrants');this.#t={players:[...ids],format,drawSeed:seed,completed:0,...tmPlan(ids,format,tmSeeded(seed))};}
 next(){const n=tmPlanNext(this.#t);return n?{key:n.key,a:n.m.a,b:n.m.b}:null;}
 assign(sessionId){const n=this.next();if(!n||this.#active||typeof sessionId!=='string'||!sessionId)throw Error('invalid assignment');this.#active={...n,sessionId};return {...this.#active};}
 // Trusted completed game-server result only. Not exposed to student endpoints.
 accept({sessionId,key,winner,finished}){const a=this.#active;if(!a||finished!==true||a.sessionId!==sessionId||a.key!==key||![a.a,a.b].includes(winner))return false;const n=tmPlanNext(this.#t);if(!tmPlanResolve(this.#t,n,winner))return false;this.#active=null;this.#revision++;return true;}
 view(){return {revision:this.#revision,completed:this.#t.completed,total:tmTotal(this.#t),champion:tmChampion(this.#t),next:this.next(),active:this.#active?{...this.#active}:null,rounds:structuredClone(this.#t.rounds),groups:structuredClone(this.#t.groups)};}
}

// Same compact single-elimination bracket, but constrain ONLY the first actual
// round (preliminary round for non-powers of two). Class IDs are trusted inputs.
export function planCrossClassTournament(entrants,seed){
 if(!Array.isArray(entrants)||entrants.length<2||entrants.length>40)throw Error('invalid tournament size');
 const n=entrants.length,p=2**Math.floor(Math.log2(n)),k=n===p?n/2:n-p;
 const draw=planTeamPairs(entrants.map(x=>({id:x.id,groupId:x.classId})),k,seed);
 return tmCompact(entrants.map(x=>x.id),tmSeeded(seed),draw);
}

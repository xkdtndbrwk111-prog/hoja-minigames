import {playMatch,digest,snapshot} from './driver.mjs';
const ALL=['HOJA','NAHANSANG','SUMAKSAE','CHILJIDO_ELDER','MURYEONG_KING','BANGASAYUSANG','GWANGGAETO_KING'];
const STAGES=['basic','posts','patrol','speed','items'];
// 1) Determinism: same seed twice => identical end digest, for every character and stage.
let det=0,mism=0;
for(let k=0;k<ALL.length;k++)for(const st of STAGES){const ch=[ALL[k],ALL[(k+3)%7]];
 const a=playMatch({seed:100+k,choices:ch,stage:st,maxTicks:120*30}),b=playMatch({seed:100+k,choices:ch,stage:st,maxTicks:120*30});
 det++;if(digest(a.sim.ctx)!==digest(b.sim.ctx))mism++;}
console.log(`determinism ${det-mism}/${det} identical (30s each)`);
// 2) Full matches: CPU per tick, specials and events seen, snapshot size.
let ticks=0,ns=0,specials={},finished=0,snapBytes=0,snaps=0,evs={};
for(let k=0;k<14;k++){const ch=[ALL[k%7],ALL[(k*3+1)%7]];const t0=process.hrtime.bigint();
 const {sim,tick}=playMatch({seed:k+1,choices:ch,stage:STAGES[k%5],onTick:(s,t)=>{if(t%4===0){snapBytes+=JSON.stringify(snapshot(s.ctx)).length;snaps++;}}});
 ns+=Number(process.hrtime.bigint()-t0);ticks+=tick;if(sim.ctx.phase==='finished')finished++;
 for(const [i,st] of sim.ctx.stats.entries())if(st.special)specials[ch[i]]=(specials[ch[i]]||0)+st.special;
 for(const e of sim.events)evs[e[0]]=(evs[e[0]]||0)+1;}
console.log(`matches 14, finished ${finished}, ticks ${ticks}, ${(ns/ticks/1000).toFixed(2)} us/tick incl. snapshot (node ${process.version}${process.execArgv.join(' ')})`);
console.log('specials fired',JSON.stringify(specials));
console.log('events',JSON.stringify(evs),'per match avg',Math.round(Object.values(evs).reduce((a,b)=>a+b,0)/14));
console.log(`snapshot avg ${Math.round(snapBytes/snaps)} B JSON`);

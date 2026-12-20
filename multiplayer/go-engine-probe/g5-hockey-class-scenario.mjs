// Shared scenario: run under Node and compiled Goja with native crypto shim.
import {G5HockeyClassProbe} from './g5-hockey-class-probe.mjs';
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const rejects=(fn,msg)=>{let bad=false;try{fn()}catch{bad=true}check(bad,msg)};
export function g5ClassScenario(){
  const source=n=>Array.from({length:n},(_,i)=>({number:2*i+1,name:'T'+(i+1)}));
  rejects(()=>new G5HockeyClassProbe({roster:source(21)}),'odd class without explicit CPU');
  rejects(()=>new G5HockeyClassProbe({roster:source(22),botLevel:2}),'unnecessary bot');
  rejects(()=>new G5HockeyClassProbe({roster:[...source(20),{number:41,name:'BOT',bot:true}],botLevel:2}),'fake student bot');
  const summary=[];
  for(const n of [21,22]){
    const cls=new G5HockeyClassProbe({roster:source(n),...(n===21?{botLevel:2}:{})});
    const joined=[];
    for(const p of source(n).slice(0,-1)){
      const ticket=cls.issueHuman(p.number,0);
      const student=cls.redeemHuman(ticket,1);
      check(cls.redeemHuman(ticket,2).id===student.id,'lost redeem identity');
      joined.push(student);
    }
    rejects(()=>cls.start(),'start despite missing human');
    const finalTicket=cls.issueHuman(source(n)[n-1].number,0);
    joined.push(cls.redeemHuman(finalTicket,1));
    rejects(()=>cls.issueHuman(44,0),'unregistered number');
    const cap=cls.start();
    check(cap.humans===n&&cap.bots===n%2&&cap.duels===11,'capacity topology');
    const topo=cls.topology();
    const ids=topo.flatMap(p=>p.humanIds);
    check(ids.length===n&&new Set(ids).size===n&&joined.every(p=>ids.includes(p.id)),'human roster exact');
    const bots=topo.filter(p=>p.botId!==null);
    check(bots.length===n%2,'bot count');
    for(let i=0;i<10;i++)check(topo[i].humanIds.length===2&&topo[i].botId===null,'untouched human duel');
    const last=joined[joined.length-1],token=last.playerToken;
    if(n===21){
      const bot=bots[0].botId;
      check(bot.startsWith('bot:')&&topo[topo.length-1].humanIds[0]===last.id,'separate bot identity');
      rejects(()=>cls.command(bot,{seq:1,s:[[0,1000,380]]}),'external bot command');
      rejects(()=>cls.presence(bot,false),'external bot presence');
      rejects(()=>cls.resetInput(bot),'external bot reset');
      rejects(()=>cls.view(bot),'external bot view');
    }
    const points=new Set();
    for(let k=0;k<1800;k++){
      if(k%2===0)cls.command(token,{seq:k,s:[[k*1000/120,400+Math.sin(k/36)*150,380+Math.sin(k/18)*250]]});
      cls.step();
      if(k>400)points.add(JSON.stringify(cls.view(token).field.state.m[1]));
    }
    if(n===21)check(points.size>20,'native CPU motion without bot token/commands');
    cls.presence(token,false);const old=cls.view(token).field.state.cl;
    for(let k=0;k<60;k++)cls.step();
    check(cls.view(token).field.state.cl===old,'human disconnect pauses assigned duel');
    cls.presence(token,true);cls.resetInput(token);
    for(let k=0;k<361;k++)cls.step();
    check(cls.view(token).field.state.st==='live','same human reconnect resumes');
    // Continue actual simulation for the mixed duel to a terminal outcome.
    // No policy-derived winner or synthetic result injection.
    if(n===21){
      for(let k=0;k<24000&&cls.view(token).phase!=='finished';k++)cls.step();
      check(cls.view(token).phase==='finished','actual mixed duel terminal');
    }
    cls.stopForProbe();const results=cls.results();
    check(results.length===11&&results.every(Boolean),'all projected results present');
    if(n===21){
      const mixed=results[results.length-1];
      check(mixed.schema==='g5-probe-v1'&&mixed.decision==='final'&&mixed.rows.length===1&&mixed.rows[0].id===last.id,'human-only mixed result');
      check(mixed.bot.kind==='bot'&&mixed.bot.id===bots[0].botId&&!('number' in mixed.bot)&&!('classId' in mixed.bot),'non-human result separated');
      check(!mixed.rewards.coins&&!mixed.rewards.hallOfFame&&!mixed.eligibleForHumanRank,'no rank/reward eligibility');
    }
    const humanRows=results.flatMap(r=>r.rows);
    check(humanRows.length===n&&new Set(humanRows.map(r=>r.id)).size===n&&humanRows.every(r=>ids.includes(r.id)),'no bot in human result rows');
    summary.push({humans:n,bots:bots.length,duels:topo.length,humanRows:humanRows.length,cpuMotion:points.size,mixedDecision:n===21?results[results.length-1].decision:null});
  }
  return summary;
}

// Reference shared-room adapters. Server owns time, state, roles, score and results.
import {RaceMatch} from '../suite/race-rules.mjs';
import {createBakery} from '../advanced/bakery-coop.mjs';
import {LocalDance,RH_SONGS} from '../advanced/rhythm-chart.mjs';
import {scoreHud,decorateScoreHud} from './score-hud.mjs';
const metric=(key,label,value,unit)=>({key,label,value,unit});
const roles={prep:'반죽',mold:'굽기',throw:'정리',pack:'포장',dismiss:'손님 관리',pay:'계산'};
export function stairsPosition(rows,selfId,scope){
 if(!Array.isArray(rows)||rows.length<1||rows.length>150||rows.some(p=>typeof p.id!=='string'||!Number.isSafeInteger(p.floor)||p.floor<0||p.floor>2000)||new Set(rows.map(p=>p.id)).size!==rows.length||!rows.some(p=>p.id===selfId))return null;
 // Score in this particular engine is the current physical floor, including falls.
 // Common absolute floor axis, rounded up to the next 50-floor band.
 const extent=Math.max(50,Math.ceil((Math.max(...rows.map(p=>p.floor))+1)/50)*50);
 return {scope,selfId,extent,unit:'층',rows:rows.map(p=>({...p,scope,value:p.floor,position:p.floor/extent}))};
}
export function bakeryHud(s,side){if(!s||!s.roles?.[side])return null;return {game:'bakery',metrics:[metric('earned','공동 매출',s.earned,'원'),metric('served','완료 주문',s.served,'건'),metric('lost','놓친 손님',s.lost,'명'),metric('combo','콤보',s.combo,'')],role:'내 역할 · '+s.roles[side].map(k=>roles[k]).join(' / '),turn:'대기 주문 '+s.tickets.length+'건',final:s.phase==='over'};}
export function danceHud(e,side,final=false){if(!e)return null;const next=e.chart.events[e.next];return {game:'dance',metrics:[metric('score','공동 점수',e.score,'점'),metric('combo','콤보',e.combo,''),metric('miss','놓친 박자',e.miss,'회')],role:(side+1)+'P · 번갈아 누르기',turn:final?'곡 종료':next?.owner===side?'내 차례':'친구 차례',final};}
export function classroomGame({game,seed=7,people=2,songId=RH_SONGS[0].id,stage='d-easy'}={}){
 if(!['stairs','bakery','dance'].includes(game)||!Number.isSafeInteger(seed)||!([2,4].includes(people)))throw Error('invalid game config');
 const hz=60;
 return {hz,create(roster){
  if(!Array.isArray(roster)||roster.length<2||roster.length>30||new Set(roster.map(p=>p.id)).size!==roster.length||game==='bakery'&&roster.length!==people||game==='dance'&&roster.length!==2)throw Error('invalid team size');
  const order=[...roster].sort((a,b)=>a.classId.localeCompare(b.classId)||a.number-b.number),byId=new Map(order.map((p,i)=>[p.id,{...p,side:i}])),seq=new Map();let phase='waiting',round=0,tick=0,at=0,engine=null,result=null;
  const now=()=>at+tick*1000/hz;
  function scores(){return [...engine.players.values()].map(p=>({id:p.id,score:p.score,done:p.done}));}
  function finish(){phase='finished';if(game==='stairs')result=structuredClone(engine.result);else if(game==='bakery'){const s=engine.snapshot();result={team:true,earned:s.earned,served:s.served,lost:s.lost,combo:s.combo};}else result={team:true,score:engine.score,combo:engine.best,miss:engine.miss};}
  function update(){if(game==='stairs'){engine.settle(now());if(engine.result)finish();}else if(game==='bakery'){engine.step();if(engine.snapshot().phase==='over')finish();}else{engine.advance(tick/hz);if(tick/hz>=engine.chart.end+.2)finish();}}
  function startRound(start){if(phase!=='waiting'||round!==0)throw Error('single round reference');at=start;round=1;tick=0;engine=game==='stairs'?new RaceMatch('stairs','race',seed,order.map(p=>p.id),at):game==='bakery'?createBakery(people,seed):new LocalDance(songId,stage);phase='playing';}
  function command(id,cmd){const p=byId.get(id);if(!p||phase!=='playing'||cmd?.round!==round||!Number.isSafeInteger(cmd.seq)||cmd.seq<0||cmd.seq<=(seq.get(id)??-1))return false;const a=cmd.action;if(!a||typeof a!=='object')return false;
   try{if(game==='stairs'){if(!['forward','turn'].includes(a.value))return false;const own=engine.players.get(id);engine.move(id,{value:a.value,round:own.round},now());if(engine.result)finish();}
    else if(game==='bakery'){engine.command(p.side,a);}
    else {if(a.type!=='tap'||a.event!==engine.next||engine.chart.events[engine.next]?.owner!==p.side)return false;if(!engine.hit(p.side,tick/hz))return false;}
    seq.set(id,cmd.seq);return true;
   }catch{return false;}
  }
  function view(id){const p=byId.get(id);if(!p)throw Error('unknown seat');const base={round,phase,game,tick,ack:seq.get(id)??-1,result};
   if(phase==='waiting')return base;
   if(game==='stairs'){const s=engine.view(id,now()),rows=scores().map(x=>{const a=byId.get(x.id);return {id:x.id,number:a.number,classLabel:a.classLabel,color:a.color,floor:x.score,done:phase==='finished'||x.done};});return {...base,state:s,position:stairsPosition(rows,id,'stairs:'+at),scoreHud:decorateScoreHud(scoreHud(phase==='finished'?result.rows:scores(),id,{final:phase==='finished'}),byId)};}
   if(game==='bakery'){const s=engine.snapshot();return {...base,state:s,side:p.side,coop:bakeryHud(s,p.side)};}
   const e=engine.chart.events[engine.next];return {...base,side:p.side,state:{time:tick/hz,next:engine.next,total:engine.chart.events.length,event:e?{owner:e.owner,at:e.at,j:e.j}:null,score:engine.score,combo:engine.combo,miss:engine.miss},coop:danceHud(engine,p.side,phase==='finished')};
  }
  return {get phase(){return phase},get round(){return round},startRound,prepareNextRound(){throw Error('create a new room for the next round')},step(){if(phase==='playing'){tick++;update();}},command,view,scoreboard(){const remainingMs=phase==='waiting'?null:phase==='finished'?0:game==='bakery'?Math.max(0,120000-tick*1000/hz):game==='dance'?Math.max(0,Math.ceil((engine.chart.end+.2-tick/hz)*1000)):null;return {round,phase,result,game,remainingMs,players:order.map(p=>({id:p.id,number:p.number,classId:p.classId,...(game==='stairs'&&engine?{floor:engine.players.get(p.id).score}:{} )}))}},history(){return result?[structuredClone(result)]:[]}};
 }};
}

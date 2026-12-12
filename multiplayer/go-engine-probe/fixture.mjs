import {createEngineBridge} from '../platform/engine-bridge.mjs';import {B_SKILLS,B_MAXANG} from '../../src/shared/bubble-rules.mjs';import {writeFileSync} from 'node:fs';
const cases=[];for(const stage of ['std','fast','rock','bomb']){
 const roster=Array.from({length:14},(_,i)=>({id:'p'+String(i).padStart(2,'0'),classId:i<7?'a':'b',classLabel:i<7?'1반':'2반',number:i%7+1,color:i<7?'#123456':'#654321'})),config={gameId:'puzzle-bubble',roster,options:{mode:'class',stage,seed:42,durationMs:30000}},e=createEngineBridge(config),commands=[];
 const call=(op,args={})=>{const cmd={abi:1,op,...args},value=e.dispatch(cmd);commands.push({cmd,value});return value;};
 call('describe');for(const [i,p] of roster.entries())call('choose',{id:p.id,round:1,character:Object.keys(B_SKILLS)[i%7]});call('start',{round:1,now:100});
 for(let t=0;t<60;t++){for(const [i,p] of roster.entries()){const v=call('view',{id:p.id});if(v.phase==='playing'&&!v.field.shot&&!v.field.lost){if(t%5===0)call('input',{id:p.id,round:1,seq:t*2,action:'skill'});call('input',{id:p.id,round:1,seq:t*2+1,action:'fire',angle:Math.sin(i+t)*B_MAXANG*.55});}}call('step',{round:1,count:60});}
 call('history');cases.push({config,commands});
}
writeFileSync(new URL('./fixture.json',import.meta.url),JSON.stringify(cases));

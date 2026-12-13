import {HockeyMatch} from './hockey-game.mjs';
globalThis.hojaPortableHockeyCheck=()=>{
 const roster=[{id:'a',classId:'A',number:1},{id:'b',classId:'A',number:2}];
 const m=new HockeyMatch({roster,stage:'basic',seed:7,bufferMs:25,profile:{device:'tablet',tabletH:760}});m.choose('a','HOJA');m.choose('b','SUMAKSAE');m.startRound();
 for(let k=0;k<1200;k++){if(k%2===0){m.command('a',{seq:k,s:[[m.nowMs(),200,100+k%500]]});m.command('b',{seq:k,s:[[m.nowMs(),1200,650-k%500]]});}m.step();}
 const before=m.snapshot();m.presence('b',false);for(let k=0;k<1800;k++)m.step();return JSON.stringify({before,final:m.history()[0]});
};

// Test-only bridge from frozen school principal mapping to native host.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {planSchoolMatch} from './school-match-plan.mjs';
import {freezeSchoolSeats,schoolHostRoster,schoolSeatFor,schoolResultIdentity} from './school-seat-projection.mjs';
const [op,path,resultPath]=process.argv.slice(2);
if(op==='prepare'){
 const school='school1',matchId='school-match',rev='a'.repeat(64),now=1000;
 const members=['classA','classB'].flatMap(classId=>['s1','s2'].map(studentId=>({school,classId,studentId,registrationRevision:rev})));
 const plan=planSchoolMatch({school,matchId,gameId:resultPath==='hockey'?'hockey':'bubble',capacity:4,now,members,permits:['classA','classB'].map((classId,i)=>({school,classId,matchId,gameId:resultPath==='hockey'?'hockey':'bubble',mode:'friends',available:true,boardId:'board'+i,policyRevision:'policy'+i,registrationRevision:rev,epoch:1,validUntil:20000,warningAt:60000+i*10000,stopAt:90000+i*10000,fee:3+i*2,students:['s1','s2'].map(studentId=>({studentId,consented:true,balance:40}))}))});
 const evidence=members.map((m,i)=>({...m,number:i%2+1,name:'가상학생',registrationProof:String(i+1).repeat(64)}));
 const mapping=freezeSchoolSeats(plan,evidence),roster=schoolHostRoster(mapping),seats=evidence.map(e=>schoolSeatFor(mapping,e));
 assert.equal(new Set(seats.map(x=>x.number)).size,4);
 writeFileSync(path,JSON.stringify({mapping,roster,seats}),{mode:0o600});
}else if(op==='result'){
 const {mapping}=JSON.parse(readFileSync(path,'utf8')),rows=JSON.parse(readFileSync(resultPath,'utf8'));
 const result=schoolResultIdentity(mapping,rows);
 assert.deepEqual(result.map(x=>[x.classId,x.studentId,x.number]),[['classA','s1',1],['classB','s1',1],['classA','s2',2],['classB','s2',2]]);
 console.log('SCHOOL_NATIVE_RESULT_PROJECTION_PASS');
}else throw Error('invalid operation');

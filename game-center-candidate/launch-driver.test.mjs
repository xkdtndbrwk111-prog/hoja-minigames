import {createLaunchDriver} from './launch-driver.mjs';
import {createTrial,sampleFixture} from './trial-model.mjs';
function runTests(make,createTrial,sampleFixture){
 let n=0;const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify({a,b}))};
 const bad=(fn,reason)=>{try{fn()}catch(e){eq(e.message,reason);return}throw Error('expected '+reason)};
 const t=fn=>{fn();n++};
 function fixture(){
  let now=0,stored=null,fail=false;
  const journal={load:()=>stored,save:s=>{if(fail)throw Error('disk');stored=s}};
  let d=make({journal,clock:()=>now});const trial=createTrial(sampleFixture());
  for(const [dev,c,id] of [['fixture-a','a','a1'],['fixture-b','b','b1']]){trial.setRegistration(c,true);trial.select(dev,c,id);trial.confirm(dev);trial.confirm(dev);trial.setRegistration(c,false)}
  let serial=0,mid=null,mode='solo',startCount=0;
  const event=(type,extra={})=>({type,attemptId:'attempt1',...extra});
  function time(t){now=t;trial.advance(t)}
  function begin(m='solo'){mode=m;d.ui(event('select',{gameId:'bubble',mode:m}));}
  function ready(){d.engine(event('engine-ready'))}
  function executeStart(){
   const x=d.effects().find(e=>e.kind==='request-start');if(!x)throw Error('NO_START_EFFECT');startCount++;
   if(mode==='solo')mid=trial.solo('fixture-a','bubble','touch');else{
    const r=trial.openRoom('fixture-a','bubble','touch','school',2,'가상');trial.join('fixture-b',r,'touch');trial.ready('fixture-a',r);trial.ready('fixture-b',r);mid=trial.startRoom('fixture-a',r)}
   const m=trial.snapshot().matches.find(x=>x.id===mid);
   d.authority(event('grant',{grant:{grantId:'grant1',matchId:mid,attemptId:'attempt1',gameId:'bubble',mode,startBy:now+1000,warningAt:m.warningAt,stopAt:m.stopAt,payment:'committed'}}));
  }
  const mount=()=>{const x=d.effects().find(e=>e.kind==='mount-engine');if(!x)throw Error('NO_MOUNT');d.engine(event('engine-started',{grantId:x.grantId}))};
  function finish(){
   const e=d.effects().find(e=>e.kind==='report-end');if(!e)throw Error('NO_END_EFFECT');
   let m=trial.snapshot().matches.find(x=>x.id===mid);
   if(m&&['playing','recovering'].includes(m.state)){
    if(e.reason==='time-limit')throw Error('fixture clock must reach stop');
    trial.result(mid,mode==='solo'?'fixture-local':'fixture-host',e.reason==='normal'?'normal':e.reason==='server-fault'?'server-fault':'start-failure');
   }
   m=trial.snapshot().matches.find(x=>x.id===mid);
   d.authority(event('settlement',{matchId:mid,receiptId:'receipt-'+(++serial),status:m.state==='refunded'?'refunded':'settled'}));
  }
  const balance=id=>trial.snapshot().students.find(x=>x.id===id).balance;
  return {d:()=>d,trial,event,begin,ready,executeStart,mount,finish,time,balance,mid:()=>mid,count:()=>startCount,fail:()=>{fail=true},reboot:()=>{d=make({journal,clock:()=>now});eq(d.effects(),[]);bad(()=>d.tick(),'RECOVERY_REQUIRED');d.restart();return d},stored:()=>stored};
 }
 t(()=>{const f=fixture();f.begin();eq(f.balance('a1'),50);f.ready();eq(f.balance('a1'),50);f.executeStart();eq(f.balance('a1'),45);f.mount();eq(f.d().snapshot().phase,'playing');f.d().engine(f.event('engine-end',{reason:'normal'}));eq(f.d().snapshot().phase,'settling');f.finish();eq(f.balance('a1'),45);f.d().ui(f.event('return'));eq(f.d().snapshot().phase,'center');eq(f.count(),1)});
 t(()=>{const f=fixture();f.begin('friends');f.ready();f.executeStart();f.mount();eq([f.balance('a1'),f.balance('b1')],[45,27]);f.d().link(f.event('disconnect',{recoverBy:2000}));f.time(2000);f.d().tick();f.finish();eq([f.balance('a1'),f.balance('b1')],[50,30]);eq(f.d().snapshot().active.receipt.status,'refunded');bad(()=>f.d().authority(f.event('settlement',{matchId:f.mid(),receiptId:'late',status:'settled'})),'BAD_PHASE')});
 t(()=>{const f=fixture();f.begin();f.ready();f.executeStart();f.mount();f.trial.setLinks('a',false,false);f.d().link(f.event('disconnect'));f.time(480000);f.d().tick();eq(f.d().snapshot().active.warned,true);f.time(510000);f.d().tick();f.finish();eq(f.d().snapshot().active.receipt.status,'settled')});
 t(()=>{const f=fixture();f.begin();f.ready();f.executeStart();const d=f.reboot();eq(d.snapshot().phase,'settling');eq(d.effects().some(x=>x.kind==='mount-engine'),false);eq(d.effects().some(x=>x.kind==='request-start'),false);eq(d.effects().some(x=>x.kind==='reconcile'),true);eq(f.count(),1);eq(f.balance('a1'),45)});
 t(()=>{const f=fixture();f.begin();f.ready();bad(()=>f.d().ui(f.event('grant')),'WRONG_CHANNEL');bad(()=>f.d().engine(f.event('settlement')),'WRONG_CHANNEL')});
 t(()=>{const f=fixture();f.begin();f.fail();bad(()=>f.ready(),'JOURNAL_FAILED');eq(f.d().effects(),[]);eq(f.stored().phase,'preparing');bad(()=>f.d().tick(),'JOURNAL_FAILED')});
 t(()=>{const f=fixture();f.begin();const e=f.d().effects()[0];f.d().ack(e.effectId);eq(f.stored().outbox,[]);f.d().ack(e.effectId);eq(f.d().effects(),[])});
 return n;
}
console.log('LAUNCH_DRIVER_PASS',runTests(createLaunchDriver,createTrial,sampleFixture));

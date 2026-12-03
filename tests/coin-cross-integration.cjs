const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const C=require(path.resolve(process.argv[2]));
const source=fs.readFileSync(path.join(__dirname,'../src/js/coins.js'),'utf8');
const body=source.slice(0,source.indexOf('/* Dashboards from V1.16'));
const run=new Function('C','assert','crypto',String.raw`
const EMBED=true,DASHBOARD_ORIGIN='https://board.invalid',HOF={players:[],playerNames:[]},HOF_GAMES=[],PARTY_GAMES={},aiLevel=1,
localStorage={getItem:()=>null,setItem:()=>{}},document={addEventListener:()=>{}},listeners={},sent=[],timers=new Map();
let idx=0,currentGame='stairs',played=0,failed=[];
const window={parent:{postMessage:m=>sent.push(m)},addEventListener:(k,f)=>listeners[k]=f};
const setTimeout=f=>{timers.set(++idx,f);return idx},clearTimeout=id=>timers.delete(id),setInterval=()=>0;
const hofToast=()=>{},hofSyncDue=()=>{},hofUseRoster=()=>{},hofPick=(n,done)=>done(),
preference=()=>'',remember=()=>{},sfx=()=>{},$=id=>({hidden:true});
`+'\n'+body+'\n'+String.raw`
const cls='A',at='2026-12-03T00:00:00Z',roster={cls,students:['s','t','z','u'].map(id=>({id,name:id}))};
const events=[{cls,type:'setting',enabled:true},...roster.students.map((s,i)=>({cls,type:'grant',id:s.id,amount:[2,1,0,1][i]}))];
const balance=id=>C.balanceOf(C.stateOf(events,cls),id);
const refresh=()=>{COIN.students=roster.students.map(s=>({...s,balance:balance(s.id)}))};
COIN.ready=true;COIN.protocol=4;COIN.coinUnit=C.COIN_UNIT;COIN.classId=cls;COIN.on=true;COIN.enabled=true;refresh();
const deliver=m=>listeners.message({origin:DASHBOARD_ORIGIN,source:window.parent,data:{...m,sessionId:COIN_SESSION}});
function spend(p){
 assert.equal(p.coinUnit,C.COIN_UNIT);
 const r=C.checkedSpend(events,roster,{cls:p.classId,ids:p.ids,game:p.game,charge:p.txId,at});
 if(r.ok)events.push(...r.events.map(e=>C.decodeEvent(C.encodeEvent(e))));
 return {type:'hoja-coin-result',req:p.req,ok:r.ok,classId:cls,charge:p.txId,price:r.price,message:r.message,balances:Object.fromEntries(p.ids.map(id=>[id,balance(id)]))};
}
function pay(ids,game){
 const n=sent.length;coinSpend(ids,()=>played++,m=>failed.push(m),game);
 if(sent.length===n)return null;
 const p=sent.at(-1);assert.equal(p.type,'hoja-coin-spend');deliver(spend(p));return p;
}
const p=pay(['s']);assert(p);assert.equal(played,1);assert.equal(balance('s'),0);assert.equal(pay(['s']),null);
assert.equal(spend(p).ok,true);assert.equal(events.filter(e=>e.type==='spend').length,1);
assert(roundClose());const q=sent.at(-1);assert.equal(q.type,'hoja-coin-refund');assert.equal(q.charge,p.txId);
const refund=C.cancelOrRefund(events,{cls,charge:q.charge,at});assert(refund.ok);events.push(...refund.events);
assert.equal(C.cancelOrRefund(events,{cls,charge:q.charge,at}).events.length,0);
deliver({type:'hoja-refund-result',ok:true,charge:q.charge,classId:cls,balances:{s:balance('s')}});
assert.equal(balance('s'),2);
assert.equal(pay(['t','z']),null);
const stale=COIN.students.find(s=>s.id==='z');stale.balance=1;
assert(pay(['t','z']));assert.equal(played,1);assert.equal(balance('t'),1);assert.equal(balance('z'),0);
refresh();assert(pay(['t','u']));assert.equal(played,2);assert.equal(balance('t'),0);assert.equal(balance('u'),0);
assert.equal(pay(['t','u']),null);assert.equal(pay(['s','s']),null);
assert(Object.values(C.stateOf(events,cls).balances).every(n=>n>=0));
console.log('PASS actual board and minigame coin logic: exact solo and duo, insufficient and stale balance, duplicate transaction, refund once and duplicate player rejection');
`);
run(C,assert,require('node:crypto').webcrypto);

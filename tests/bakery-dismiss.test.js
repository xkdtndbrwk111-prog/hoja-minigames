const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('src/js/bakery.js','utf8');
const cut=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)));
function fixture(mode){
 const t={id:1,done:false,packed:false},other={id:2,done:false},s={tickets:[t,other],combo:4,rush:5,lost:0,earned:900,served:2,tray:[{f:0,q:2}]},opponent={tickets:[],combo:3,rush:0,lost:0},bag={t,change:500},otherBag={t:other,change:1000};
 const co=mode.startsWith('co')?{bags:[bag,otherBag],packing:{t,time:.2},cooked:[{f:0,q:3}]}:null;
 const SH={phase:'day',money:2000,earned:5000,co,shops:[s,opponent]},log=[];
 const c=vm.createContext({SH,Math,s,t,other,bag,shRushTempo(){log.push('tempo')},shSay(){},sfx(){},shFloat(){},shSale(){log.push('sale')}});
 vm.runInContext(cut('  function shDismissCustomer(','  // conquer:')+cut('  function shCoPay(','  function shStepCo(')+cut('  function shTicketControls(','  function shDrawDismiss('),c);
 return {SH,s,t,other,opponent,bag,otherBag,c,log};
}
test('manual dismissal breaks combo and rush, counts one loss, preserves money and opponent in all modes',()=>{
 for(const mode of ['solo','versus','co2','co4']){
  const f=fixture(mode);assert.equal(f.c.shDismissCustomer(f.s,f.t,0,0),true);
  assert.equal(f.s.combo,0);assert.equal(f.s.rush,0);assert.equal(f.s.lost,1);assert.equal(f.t.done,true);assert.equal(f.t.happy,false);
  assert.equal(f.SH.money,2000);assert.equal(f.SH.earned,5000);assert.equal(f.s.earned,900);assert.equal(f.s.served,2);assert.equal(f.s.tray.length,1);
  assert.equal(f.opponent.combo,3);assert.equal(f.other.done,false);assert.equal(f.c.shDismissCustomer(f.s,f.t,0,0),false);assert.equal(f.s.lost,1);
  if(f.SH.co){assert.equal(f.SH.co.bags.length,1);assert.equal(f.SH.co.bags[0],f.otherBag);assert.equal(f.SH.co.packing,null);assert.equal(f.SH.co.cooked.length,1);f.c.shCoPay(f.bag,500,0,0);assert.ok(!f.log.includes('sale'));}
 }
});
test('packed orders can be dismissed, pause and stale objects cannot',()=>{const f=fixture('co4');f.t.packed=true;f.SH.phase='paused';assert.equal(f.c.shDismissCustomer(f.s,f.t,0,0),false);f.SH.phase='day';assert.equal(f.c.shDismissCustomer(f.s,{id:9},0,0),false);assert.equal(f.c.shDismissCustomer(f.s,f.t,0,0),true);});
test('small far-left dismiss versus large far-right fulfil; touch slop never intersects',()=>{
 const f=fixture('solo');
 for(const w of [200,235,260,450,600])for(const h of [65,85,110,160,220]){
  const {dismiss:d,serve:s}=f.c.shTicketControls(10,20,w,h);
  assert.ok(d.w<s.w&&d.h<s.h);assert.ok(s.x-(d.x+d.w)>16);assert.ok(s.x+s.w<=10+w);
  assert.ok(d.y>=20&&d.y+d.h<=20+h&&s.y>=20&&s.y+s.h<=20+h);
 }
 assert.match(src,/shHitAdd\(key,p.x,p.y,p.w,p.h/);assert.match(src,/shHitAdd\(key,x,y,w,h,\(\)=>shDismissCustomer/);
});

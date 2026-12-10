const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('src/js/hockey.js','utf8');
const constants=source.match(/const CUT_TIME=.*?;/)[0];
const code=source.slice(source.indexOf('  function cannonStep('),source.indexOf('  /* ---------- Stage ---------- */'));
function run(attacker,offset,angle=0,step=16,far=false){
 const dir=attacker===0?1:-1,ux=dir*Math.cos(angle),uy=Math.sin(angle),mx=700,my=350;
 const px=mx-ux*50-uy*offset,py=my-uy*50+ux*offset;
 const m={x:mx,y:my,r:42,svy:0},shot={cannon:{attacker,broken:false}};
 const events=[],puck={x:px+ux*step,y:py+uy*step,vx:ux*1650,vy:uy*1650};
 const c=vm.createContext({Math,R:20,shot,mallets:[m,m],puck,clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),lastHitBy:-1,rallyHits:0,freeze:0,rings:[],SIDE_COLOR:['a','b'],updateRally(){},burst(){},kick(){},sfx(){},floatText(...a){events.push(a[2])},setMood(){},addGauge(i,n){events.push(n)}});
 vm.runInContext(constants+'\n'+code,c);
 if(far){puck.x=px-ux*100;puck.y=py-uy*100;}
 const result=c.cannonStep(far?px-ux*120:px,far?py-uy*120:py);
 return {result,shot,puck,c,events,dir,again:()=>c.cannonStep(px,py)};
}
test('Hoja cannon: exact centre and offsets within 14 stop either side; off-centre hits break guard',()=>{
 for(const attacker of [0,1])for(const angle of [-.45,0,.45])for(const step of [8,16,32])for(const offset of [-38,-20,-14.1,-13.5,-13,-12.5,-11,0,11,12.5,13,13.5,14.1,20,38]){
  const t=run(attacker,offset,angle,step),perfect=Math.abs(offset)<=14;
  assert.equal(t.result,perfect,JSON.stringify({attacker,angle,step,offset}));
  if(perfect){assert.equal(t.shot.cannon,null);assert.equal(t.puck.vx,-t.dir*1200);assert.equal(t.c.lastHitBy,1-attacker);assert.ok(t.events.includes(40));}
  else{assert.equal(t.shot.cannon.broken,true);assert.equal(t.again(),false);assert.ok(t.events.includes('가드 브레이크!'));assert.equal(t.events.includes(40),false);assert.ok(Math.abs(Math.hypot(t.puck.vx,t.puck.vy)-1650)<1e-8);}
 }
});
test('horizontal exact boundary is inclusive; missing the mallet does not break guard',()=>{
 for(const a of [0,1]){assert.equal(run(a,14).result,true);assert.equal(run(a,-14).result,true);assert.equal(run(a,14.001).result,false);assert.equal(run(a,-14.001).result,false);const t=run(a,0,0,16,true);assert.equal(t.result,false);assert.equal(t.shot.cannon.broken,false);}
});
test('cannon speed is 1650; normal speed cap, widened goal, hidden aiming line and shield exception stay unchanged',()=>{
 assert.match(source,/CANNON_SPEED=1650,CANNON_PERFECT=14/);
 assert.match(source,/SPEED_CAP=1750/);
 assert.match(source,/vx:dx\/len\*CANNON_SPEED,vy:dy\/len\*CANNON_SPEED/);
 assert.match(source,/GOAL_PENALTY_SCALE=1\.5/);
 assert.match(source,/cannonWide=1-i/);
 assert.match(source,/choices\[specialCut\.attacker\]!=='HOJA'/);
 assert.match(source,/if\(shields\[1-atk\]>0\)\{shot\.cannon=null;bounceShield\(1-atk\);\}/);
});

const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const s=fs.readFileSync('src/js/bubble.js','utf8');
const slice=(a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
test('all effects draw without mutation, including reduced motion',()=>{
 const c=vm.createContext({Math,B_W:680,B_H:69,B_FH:1050,B_TINT:['#a00','#0a0','#00a'],B_SKILLS:{A:{color:'#abc'}}});
 vm.runInContext(slice('  function bVfxHeart(','  function bSkillMark('),c);
 const calls=[];c.g=new Proxy({}, {get:(t,k)=>t[k]??((...args)=>calls.push([k,...args])),set:(t,k,v)=>(t[k]=v,true)});
 for(const kind of ['cannon','lightning','match','shield','conquer','time']){
  c.f={skill:{id:'A',kind,left:1,fx:{kind,x:100,y:100,ttl:.35,duration:.7,points:[[100,100],[180,100]],edges:[[[100,100],[180,100]]],changed:[{xy:[180,100],from:1,to:2}]}}};
  const before=JSON.stringify(c.f);
  for(const reduced of [false,true]){c.reduced=reduced;vm.runInContext('bVfxEffect(g,f,reduced);bVfxSustain(g,f,0)',c);}
  assert.equal(JSON.stringify(c.f),before);
 }assert.ok(calls.some(x=>x[0]==='bezierCurveTo'));assert.ok(calls.length<1000);
});
test('cannon and lightning capture actual affected cells, match captures changed colors',()=>{
 const c=vm.createContext({clamp:(x,a,b)=>Math.max(a,Math.min(b,x)),sfx(){}});vm.runInContext(slice('  const B_R=','  /* ---------- Puzzle Bubble: match ---------- */'),c);
 for(const kind of ['cannon','lightning','match']){
  c.kind=kind;c.f={rows:[[1,2,3],[2,1,2],[1,2,3]],shift:0,slide:10,skill:{}};
  const n=vm.runInContext('bSkillShot(f,1,1,1,kind).length',c);
  assert.equal(c.f.skill.fx.points.length,n);if(kind==='lightning')assert.equal(c.f.skill.fx.edges.length,n-1);if(kind==='match')assert.equal(c.f.skill.fx.changed.length,2);
 }
});
test('VFX code leaves normal physics, timing and layout path wired',()=>{assert.match(s,/B_R=40,B_D=80/);assert.match(s,/bVfxEffect\(g,f,reducedMotion\)/);assert.match(s,/for\(const f of BB.fields\)\{bStepField\(f,dt\)/);assert.doesNotMatch(slice('  function bVfxHeart(','  function bSkillMark('),/Math\.random|setTimeout|BB\.phase\s*=/);});

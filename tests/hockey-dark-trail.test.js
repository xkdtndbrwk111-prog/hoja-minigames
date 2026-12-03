const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const s=fs.readFileSync('src/js/hockey.js','utf8');
const a=s.slice(s.indexOf('  function puckBrightness('),s.indexOf('  // The second puck'));
const b=s.slice(s.indexOf('  function drawPuckTrail('),s.indexOf('  function drawPuck('));
function fixture(side,time){
 const calls=[],ctx={globalAlpha:1,save(){calls.push(['save'])},restore(){calls.push(['restore'])},beginPath(){},rect(...v){calls.push(['rect',...v])},clip(){calls.push(['clip'])},arc(x,y,r){calls.push(['arc',x,y,r])},fill(){calls.push(['fill'])}};
 const trail=[{x:580,y:100,ttl:.16,c:'normal'},{x:599,y:100,ttl:.2,c:'cannon'},{x:600,y:100,ttl:.32,c:'zig',zig:true},{x:620,y:100,ttl:.16,c:'normal'}];
 const c=vm.createContext({W:1200,H:640,R:26,Math,ctx,trail,darkTime:time,darkSide:side});
 vm.runInContext(a+b,c);c.drawPuckTrail();return {calls,ctx,trail,c};
}
test('dark left and right: no normal, cannon or lightning trail samples from dark half, and clip crossing circles',()=>{
 for(const side of [0,1]){
  const t=fixture(side,2.4),arcs=t.calls.filter(x=>x[0]==='arc');
  assert.deepEqual(arcs.map(x=>x[1]),side===0?[600,620]:[580,599]);
  assert.deepEqual(t.calls.find(x=>x[0]==='rect'),['rect',side===0?600:0,0,600,640]);
  assert.ok(t.calls.findIndex(x=>x[0]==='clip')<t.calls.findIndex(x=>x[0]==='arc'));
  assert.equal(t.calls.at(-1)[0],'restore');assert.equal(t.ctx.globalAlpha,1);assert.equal(t.trail.length,4);
  assert.equal(t.c.puckBrightness(side===0?580:620),.5);
 }
});
test('expiry restores trails instantly, no clipping and alpha remains normal',()=>{
 const t=fixture(0,0);assert.deepEqual(t.calls.filter(x=>x[0]==='arc').map(x=>x[1]),[580,599,600,620]);assert.ok(!t.calls.some(x=>x[0]==='clip'));assert.equal(t.ctx.globalAlpha,1);assert.equal(t.c.puckBrightness(580),1);
});
test('renderer calls clipped trail helper and dark item duration stays unchanged',()=>{
 assert.match(s,/drawStage\(\);\s*drawPuckTrail\(\);/);assert.match(s,/if\(kind==='half'\)\{darkTime=2\.4;darkSide=foe;\}/);
});

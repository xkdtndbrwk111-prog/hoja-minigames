const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('src/js/hockey.js','utf8');
const c=vm.createContext({Math});
vm.runInContext(source.slice(source.indexOf('  const ZIG_CAP=1950;'),source.indexOf('  function capZig()')),c);
test('Chiljido: 2688 open-rink trajectories across both sides, board/tablet and time fields',()=>{
 const counts=new Set();let cases=0;
 for(const H of [500,640,800,1040])for(const dir of [-1,1])for(const d of [80,160,300,500,700,900,1100,1300])for(const yf of [.03,.15,.3,.5,.7,.85,.97])for(const random of [0,.99])for(const rate of [.45,1,1.5]){
  const W=1440,R=H===500?20:26,half=H===500?92:Math.round(H*.2);
  let x=dir>0?W-R-d:R+d,y=Math.max(R,Math.min(H-R,H*yf));
  const dist=()=>Math.max(1,dir>0?W-R-x:x-R);
  const z=c.zigPlan(y,dist(),H,R,half,random);counts.add(z.left);
  let {vx,vy}=c.zigVelocity(dir*950,c.zigSlope(y,z.ty,z.left,y<H/2?1:-1,H-2*R,R,dist()),z.left?1625:1950),ok=false;
  for(let steps=0;steps<2400;steps++){
   const dt=rate/120;x+=vx*dt;y+=vy*dt;const drag=Math.pow(.88,dt);vx*=drag;vy*=drag;
   if(y<R||y>H-R){y=y<R?R:H-R;vy=(y===R?1:-1)*Math.abs(vy)*.96;vx*=.985;assert.ok(z.left>0);({vx,vy}=c.zigReflect(vx,y,vy,z,H,R,dist()));}
   assert.ok(Math.hypot(vx,vy)<=1950+1e-8);
   if((dir>0?x>W-R:x<R)&&Math.abs(y-H/2)>=half)break;
   if(dir>0?x>W+R*.4:x<-R*.4){ok=z.left===0;break;}
  }
  assert.ok(ok,JSON.stringify({H,dir,d,yf,random,rate,x,y,z}));cases++;
 }
 assert.equal(cases,2688);assert.deepEqual([...counts].sort(),[0,1,2,3,4,5]);
});
test('ordinary cap and defensive cancellation remain isolated',()=>{
 assert.match(source,/const SPEED_CAP=1750/);
 assert.match(source,/shot\.curve=null;clearZig\(\);shot\.cannon=null/);
 assert.match(source,/function bounceShield\(side\)\{\s*clearZig\(\)/);
 assert.match(source,/if\(proj<0\)\{if\(b===puck\)clearZig\(\)/);
 assert.match(source,/stageStep\(dt\);capZig\(\)/);
});

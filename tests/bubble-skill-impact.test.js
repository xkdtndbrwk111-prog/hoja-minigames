const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const s=fs.readFileSync('src/js/bubble.js','utf8');
const slice=(a,b)=>s.slice(s.indexOf(a),s.indexOf(b,s.indexOf(a)));
test('all seven skill sound profiles play through shared bus, silent when off',()=>{
 const played=[],nodes=[],params=()=>({value:0,setValueAtTime(){},exponentialRampToValueAtTime(){},linearRampToValueAtTime(){}});
 const ac={state:'running',currentTime:1,sampleRate:8000,createOscillator(){return node()},createGain(){return node()},createBufferSource(){return node()},createBiquadFilter(){return node()},createBuffer(n,l){return {getChannelData:()=>new Float32Array(l)}}};
 function node(){const o={gain:params(),frequency:params(),Q:params(),connect(){},start(){nodes.push(o)},stop(){}};return o}
 const c=vm.createContext({ac,sfxBus:{},soundMode:'all',sfx:(...a)=>played.push(a)});vm.runInContext(slice('  const B_SKILL_SOUND=','  const bSkillState='),c);
 vm.runInContext("for(const k of Object.keys(B_SKILL_SOUND))for(const p of Object.keys(B_SKILL_SOUND[k]))bSkillSound(k,p)",c);
 assert.ok(played.length>=14);assert.ok(nodes.length>=25);const count=nodes.length;c.soundMode='off';vm.runInContext("bSkillSound('lightning','hit')",c);assert.equal(nodes.length,count);
});
test('electric impact uses layered crackling, and cut-in grows without layout changes',()=>{
 assert.match(s,/noise\(0,\.22,\.32,3400,'highpass'\)/);assert.match(s,/w=210,h=76/);assert.match(s,/cy-34,68,68/);assert.match(s,/B_R=40,B_D=80/);assert.match(s,/k.cut=\.8/);assert.match(s,/for\(const f of BB.fields\)\{bStepField\(f,dt\)/);
});

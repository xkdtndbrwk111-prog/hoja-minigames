import test from 'node:test';import assert from 'node:assert/strict';import {createFieldDiagnostics} from '../platform/field-diagnostics.mjs';
function fixture(){let t=0,show=true,id=0;const frames=new Map();const d=createFieldDiagnostics({now:()=>t,raf:f=>{frames.set(++id,f);return id;},cancel:i=>frames.delete(i),visible:()=>show,geometry:()=>({width:834,height:1112,dpr:2})});return {d,advance(n){t+=n;const pending=[...frames.values()];frames.clear();for(const f of pending)f(t);},hide(){show=false;d.visibility();},show(){show=true;d.visibility();},pending:()=>frames.size};}
test('sample only visible play; bounded aggregates; no hidden gap',()=>{const f=fixture(),d=f.d;d.view({round:1,phase:'waiting'});assert.equal(f.pending(),0);d.view({round:1,phase:'playing',name:'SECRET',playerToken:'SECRET'});f.advance(16);f.advance(16);f.advance(40);d.view({round:1,phase:'playing'});f.hide();f.advance(1000);assert.equal(f.pending(),0);f.show();f.advance(16);f.advance(16);d.view({round:1,phase:'playing'});d.view({round:1,phase:'finished'});assert.equal(f.pending(),0);const r=d.report();assert.equal(r.animation_frame_interval.count,3);assert.equal(r.counts.frameOver33,1);assert.equal(r.visible_play_ms,104);assert.equal(r.delivered_view_gap.count,1);assert.equal(r.counts.hidden,1);assert.ok(!JSON.stringify(r).includes('SECRET'));});
test('input outcomes unchanged; count actual accepted RTT and reconnects',async()=>{const f=fixture(),d=f.d;d.view({round:1,phase:'playing'});d.connection('connected');d.connection('reconnecting');d.connection('reconnecting');d.connection('connected');const obj={accepted:true,view:{playerToken:'secret'}};assert.equal(await d.input(async()=>{f.advance(22);return obj;},{}),obj);assert.deepEqual(await d.input(async()=>({accepted:false}),{}),{accepted:false});await assert.rejects(d.input(async()=>{throw Error('private raw error')},{}),/private raw error/);d.error('error');d.error('unhandled');const r=d.report();assert.equal(r.counts.reconnects,1);assert.equal(r.counts.accepted,1);assert.equal(r.counts.rejected,1);assert.equal(r.counts.inputErrors,1);assert.equal(r.accepted_input_ack_rtt.p95_ms,22);assert.equal(r.counts.errors,1);assert.equal(r.counts.unhandled,1);assert.ok(!JSON.stringify(r).includes('private raw error'));d.dispose();assert.equal(f.pending(),0);});
test('last 4096 samples bounded',()=>{const f=fixture(),d=f.d;d.view({round:1,phase:'playing'});for(let i=0;i<5002;i++)f.advance(16);const r=d.report();assert.equal(r.animation_frame_interval.count,5001);assert.equal(r.animation_frame_interval.window,4096);assert.equal(r.animation_frame_interval.p95_ms,16);d.dispose();});

test('leaving the match stops sampling until new visible play',()=>{const f=fixture(),d=f.d;d.view({round:1,phase:'playing'});f.advance(16);d.leave();assert.equal(f.pending(),0);f.advance(1000);assert.equal(d.report().visible_play_ms,16);d.view({round:1,phase:'playing'});assert.equal(f.pending(),1);d.dispose();});

test('finished report copy handles success and blocked clipboard without claiming success', async()=>{
 const saved={document:globalThis.document,window:globalThis.window,navigator:globalThis.navigator,innerWidth:globalThis.innerWidth,innerHeight:globalThis.innerHeight,devicePixelRatio:globalThis.devicePixelRatio};
 try{
  for(const permitted of [true,false]){
   const body={children:[],append(...items){this.children.push(...items);}};
   const doc={body,visibilityState:'visible',addEventListener(){},execCommand(command){assert.equal(command,'copy');return permitted;},createElement(tag){return {tag,children:[],textContent:'',value:'',setAttribute(){},append(...items){this.children.push(...items);},focus(){},select(){this.selected=true;},remove(){}};}};
   Object.defineProperty(globalThis,'document',{value:doc,configurable:true});
   Object.defineProperty(globalThis,'window',{value:{addEventListener(){}},configurable:true});
   Object.defineProperty(globalThis,'navigator',{value:{},configurable:true});
   for(const [k,v] of Object.entries({innerWidth:834,innerHeight:696,devicePixelRatio:2}))Object.defineProperty(globalThis,k,{value:v,configurable:true});
   const {mountFieldDiagnostics}=await import('../platform/field-diagnostics.mjs');
   const d=mountFieldDiagnostics();d.view({phase:'finished',round:1});
   const panel=body.children[0],box=panel.children.find(x=>x.tag==='textarea');
   const button=panel.children.find(x=>x.tag==='button'&&x.textContent==='진단 결과 복사');
   await button.onclick();assert.equal(JSON.parse(box.value).phase,'finished');assert.equal(box.selected,true);
   const status=panel.children.find(x=>x.textContent.includes(permitted?'복사했습니다':'자동 복사를 허용하지'));
   assert.ok(status);
  }
 } finally {for(const [k,v] of Object.entries(saved)){if(v===undefined)delete globalThis[k];else Object.defineProperty(globalThis,k,{value:v,configurable:true});}}
});

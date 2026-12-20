import assert from 'node:assert/strict';
import {createGenerationFencedPhoneTransport} from './phone-https-transport.mjs';
globalThis.location={origin:'https://phone.test',protocol:'https:'};
const v={version:1},old='a'.repeat(64),fresh='b'.repeat(64);
const response=(target,status,body)=>{const r=new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});Object.defineProperty(r,'url',{value:target});return r};
let calls=0;let finish;
globalThis.fetch=(url,opts)=>{
 ++calls;const op=new URL(url).pathname.split('/').at(-1);
 if(op==='getRecoveryScope'){
  assert.equal(opts.headers['X-Hoja-Recovery-Scope'],undefined);
  return response(url,200,{...v,scope:old});
 }
 assert.equal(opts.headers['X-Hoja-Recovery-Scope'],old);
 if(op==='getContext')return new Promise(resolve=>finish=()=>resolve(response(url,200,{version:1})));
 return response(url,401,{state:'denied'});
};
const wire=createGenerationFencedPhoneTransport();
await assert.rejects(()=>wire('bootstrap',v),/PHONE_WIRE_UNAVAILABLE/);assert.equal(calls,0);
await wire('getRecoveryScope',v);
const delayed=wire('getContext',v);
await assert.rejects(()=>wire('createRoom',v),/PHONE_WIRE_UNAVAILABLE/);
finish();await assert.rejects(delayed,/PHONE_WIRE_UNAVAILABLE/);
await assert.rejects(()=>wire('getRecoveryScope',v),/PHONE_WIRE_UNAVAILABLE/);
assert.equal(calls,3);
// Two concurrent initial scope reads: mismatch poisons the new transport even
// though both responses were independently well formed.
let releases=[];
globalThis.fetch=(url)=>new Promise(resolve=>releases.push(scope=>resolve(response(url,200,{...v,scope}))));
const concurrent=createGenerationFencedPhoneTransport(),a=concurrent('getRecoveryScope',v),b=concurrent('getRecoveryScope',v);
releases[0](old);await a;releases[1](fresh);await assert.rejects(b,/PHONE_WIRE_UNAVAILABLE/);
await assert.rejects(()=>concurrent('getRecoveryScope',v),/PHONE_WIRE_UNAVAILABLE/);
console.log('GENERATION_FENCE_TRANSPORT_PASS late response after observed denial, no rebound or retry, concurrent discovery mismatch');

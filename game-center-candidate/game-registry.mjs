// Game center candidate registry. Production is fail-closed; preview data is synthetic only.
export function createRegistry(){
 const categories=[["arcade","아케이드"],["board","보드게임"],["party1","파티게임 1"],["party2","파티게임 2"],["party3","파티게임 3"],["rhythm","리듬게임"]];
 const pin="c3e150691c5bed54dbc36698b882dbfa9f97d94c";
 const original=(inputs,source)=>({inputs,source,status:"source-inspected"});
 const candidate=(inputs,source,extra={})=>({inputs,source,status:"candidate",...extra});
 const rows=[
 {id:"bubble",hostId:"puzzle-bubble",name:"퍼즐버블",category:"arcade",cardSource:"openBubble",original:original(["touch","keyboard","mouse"],["src/js/bubble.js","src/js/keyboard.js"]),native:candidate(["touch","mouse","keyboard"],["multiplayer/advanced/bubble-adapter.mjs"],{browserVerifiedInputs:["keyboard"],browserEvidence:{revision:"07d880828084d22e37d767d51dac5c86ed36c2c8",run:49571262775},scope:["class"],capacity:{min:2,max:null}}),preview:{solo:["touch","keyboard","mouse"],friends:["touch","keyboard","mouse"],caps:[2,4]}},
 {id:"hockey",hostId:"air-hockey",name:"에어하키",category:"arcade",cardSource:"openHockey",original:original(["touch","mouse"],["src/js/hockey.js"]),native:candidate(["touch","mouse"],["multiplayer/hockey-student/hockey-adapter.mjs"],{browserVerifiedInputs:["touch","mouse"],browserEvidence:{revision:"07d880828084d22e37d767d51dac5c86ed36c2c8",run:49571262775},scope:["class"],capacity:{min:2,max:2}}),preview:{solo:["touch","mouse"],friends:["touch","mouse"],caps:[2]}},
 {id:"stairs",hostId:"infinite-stairs",name:"무한 계단",category:"arcade",cardSource:"openStairs",original:original(["touch","keyboard","mouse"],["src/js/stairs.js","src/js/keyboard.js"]),native:candidate(["touch","mouse","keyboard"],["multiplayer/classroom-probe/adapters.mjs","multiplayer/platform/extra-native-games.mjs"],{browserVerifiedInputs:["keyboard"],browserEvidence:{revision:"6c5f03f7d256e09f6aefe89b4ed628f922d371a5",run:49573427870},scope:["class"],capacity:{min:2,max:30}}),preview:{solo:["touch","keyboard","mouse"],friends:["touch","mouse","keyboard"],caps:[2,4]}},
 {id:"jump",hostId:null,name:"호자 점프",category:"arcade",cardSource:"openJump",original:original(["touch","keyboard"],["src/js/keyboard.js","src/index.template.html"]),native:null,preview:{solo:["touch","keyboard"],friends:[],caps:[]}},
 {id:"shop",hostId:"fish-bread",name:"붕어빵 가게",category:"arcade",cardSource:"openShop",original:original(["touch","mouse"],["src/js/bakery.js"]),native:candidate(["touch","mouse"],["multiplayer/classroom-probe/adapters.mjs","multiplayer/platform/extra-native-games.mjs"],{scope:["class"],capacity:{sizes:[2,4]}}),preview:{solo:["touch","mouse"],friends:["touch","mouse"],caps:[2,4]}},
 {id:"volley",hostId:null,name:"호자 배구",category:"arcade",cardSource:"openVolley",original:original(["touch","keyboard"],["src/js/keyboard.js","src/index.template.html"]),native:null,preview:{solo:["touch","keyboard"],friends:[],caps:[]}},
 {id:"dance",hostId:"dance",name:"호자와 나한상의 춤",category:"rhythm",cardSource:null,original:original(["touch","keyboard","mouse"],["src/js/dance.js"]),native:candidate(["touch","mouse","keyboard"],["multiplayer/classroom-probe/adapters.mjs","multiplayer/platform/extra-native-games.mjs"],{browserVerifiedInputs:["keyboard"],browserEvidence:{revision:"6c5f03f7d256e09f6aefe89b4ed628f922d371a5",run:49573427870},scope:["class"],capacity:{sizes:[2]}}),preview:{solo:["touch","keyboard","mouse"],friends:["touch","mouse","keyboard"],caps:[2]}}
 ];
 // No operational grants: the game center integration is not approved or implemented yet.
 return {schema:1,evidencePin:pin,categories,rows,operatingGrants:[]};
}
export function validateRegistry(r){
 const check=(v,m)=>{if(!v)throw Error(m)},uniq=a=>new Set(a).size===a.length;
 const allowed=["touch","keyboard","mouse"],modes=["solo","friends","teacher"];
 check(r.schema===1&&Array.isArray(r.categories)&&Array.isArray(r.rows)&&Array.isArray(r.operatingGrants),"BAD_SCHEMA");
 check(uniq(r.categories.map(c=>c[0]))&&uniq(r.rows.map(x=>x.id)),"DUPLICATE_ID");
 const hosts=r.rows.map(x=>x.hostId).filter(Boolean);check(uniq(hosts),"DUPLICATE_HOST");
 const list=v=>Array.isArray(v)&&uniq(v)&&v.every(x=>allowed.includes(x));
 for(const x of r.rows){check(r.categories.some(c=>c[0]===x.category),"UNKNOWN_CATEGORY");check(list(x.original.inputs)&&x.original.source.length,"BAD_SOURCE");check(list(x.preview.solo)&&list(x.preview.friends),"BAD_PREVIEW_INPUTS");check(x.preview.caps.every(n=>Number.isInteger(n)&&n>=2)&&uniq(x.preview.caps),"BAD_CAPACITY");check(!!x.preview.friends.length===!!x.preview.caps.length,"MODE_CAPACITY_MISMATCH");if(x.native){check(x.hostId&&list(x.native.inputs)&&list(x.native.pendingInputs??[])&&x.native.source.length,"BAD_NATIVE");check(!(x.native.pendingInputs??[]).some(i=>x.native.inputs.includes(i)),"OVERLAP");check(list(x.native.browserVerifiedInputs??[])&&(x.native.browserVerifiedInputs??[]).every(i=>x.native.inputs.includes(i)),"BAD_BROWSER_EVIDENCE");if(x.native.browserVerifiedInputs?.length)check(/^[a-f0-9]{40}$/.test(x.native.browserEvidence?.revision)&&Number.isSafeInteger(x.native.browserEvidence?.run),"BAD_BROWSER_EVIDENCE");}}
 check(uniq(r.operatingGrants.map(g=>g.id+":"+g.mode)),"DUPLICATE_GRANT");
 for(const g of r.operatingGrants){const row=r.rows.find(x=>x.id===g.id);check(row&&modes.includes(g.mode)&&list(g.inputs)&&g.inputs.length,"BAD_GRANT");check(g.approved===true&&/^[a-f0-9]{40}$/.test(g.revision)&&typeof g.evidence==="string"&&g.evidence.length>0,"UNVERIFIED_GRANT");check(g.mode==="solo"||row.hostId,"MISSING_HOST");check(Array.isArray(g.scope)&&g.scope.length>0&&uniq(g.scope)&&g.scope.every(x=>["class","school"].includes(x)),"BAD_SCOPE");}
 return true;
}
export function getCatalog(r,environment="operating"){
 validateRegistry(r);if(!["preview","operating"].includes(environment))throw Error("BAD_ENVIRONMENT");
 return Object.fromEntries(r.rows.map(x=>{
  const grant=m=>r.operatingGrants.find(g=>g.id===x.id&&g.mode===m);
  const mode=m=>environment==="preview"?(x.preview[m]??[]):(grant(m)?.inputs??[]);
  return [x.id,{name:x.name,category:x.category,hostId:x.hostId,cardSource:x.cardSource,solo:mode("solo"),friends:mode("friends"),teacher:mode("teacher"),caps:environment==="preview"?x.preview.caps:[],scopes:environment==="preview"?["class","school"]:grant("friends")?.scope??[]}];
 }));
}
export function visibleGames(catalog,category,mode,inputs){
 return Object.entries(catalog).filter(([,g])=>g.category===category&&g[mode]?.length).map(([id,g])=>({id,inputs:g[mode],enabled:g[mode].some(i=>inputs.includes(i))}));
}

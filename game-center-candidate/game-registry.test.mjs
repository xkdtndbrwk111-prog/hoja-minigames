import {createRegistry,validateRegistry,getCatalog,visibleGames} from "./game-registry.mjs";
function tests(make,validate,get,visible){
 const assert=(v,m)=>{if(!v)throw Error(m)},throws=(fn,m)=>{try{fn()}catch(e){assert(e.message===m,e.message);return}throw Error("missing "+m)},r=make();let n=0;const t=(f)=>{f();n++};
 t(()=>assert(validate(r),"valid"));t(()=>assert(Object.values(get(r)).every(g=>!g.solo.length&&!g.friends.length&&!g.teacher.length),"default deny"));
 const c=get(r,"preview");t(()=>assert(visible(c,"arcade","friends",["keyboard"]).find(x=>x.id==="stairs").enabled===true,"stairs keyboard browser verified"));
 t(()=>assert(visible(c,"arcade","friends",["mouse"]).find(x=>x.id==="shop").enabled,"mouse buttons"));
 t(()=>assert(!visible(c,"arcade","friends",["touch"]).some(x=>x.id==="jump"),"unimplemented hidden"));
 t(()=>assert(visible(c,"rhythm","solo",["keyboard"])[0].enabled,"original dance keyboard"));
 t(()=>assert(visible(c,"rhythm","friends",["keyboard"])[0].enabled===true,"native dance keyboard browser verified"));
 t(()=>assert(visible(c,"board","solo",["touch"]).length===0,"empty category"));
 t(()=>{const x=make();x.rows.push(x.rows[0]);throws(()=>validate(x),"DUPLICATE_ID")});
 t(()=>{const x=make();x.rows[0].category="missing";throws(()=>validate(x),"UNKNOWN_CATEGORY")});
 t(()=>{const x=make();x.operatingGrants.push({id:"bubble",mode:"friends",inputs:["keyboard"],approved:false});throws(()=>get(x),"UNVERIFIED_GRANT")});
 t(()=>{const x=make();x.operatingGrants.push({id:"bubble",mode:"friends",inputs:["touch"],approved:true,revision:"a".repeat(40),evidence:"synthetic test",scope:["class"]});const g=get(x).bubble;assert(g.friends.length===1&&!g.solo.length&&g.scopes.join()==="class","per-mode grant")});
 return n;
}
console.log("REGISTRY_PASS",tests(createRegistry,validateRegistry,getCatalog,visibleGames));

// Isolated audit harness (not production). Loads the UNMODIFIED canonical
// src/js/hockey.js simulation sections (lines before "Visual effects") into a
// headless vm context. DOM/audio/VFX calls become recorded events.
import fs from 'node:fs';import vm from 'node:vm';import {fileURLToPath} from 'node:url';
const SRC=fileURLToPath(new URL('../../src/js/hockey.js',import.meta.url));
export function rng(seed){let x=seed>>>0;return()=>{x=(x+0x6D2B79F5)>>>0;let t=Math.imul(x^(x>>>15),1|x);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};}
// Geometry of src/js/core.js: board (non-tablet) or tablet with a given H.
export function geometry(device='board',tabletH=760){
 const TABLET=device==='tablet',W=1440,H=TABLET?tabletH:500,RM=TABLET?36:26;
 return {TABLET,W,H,RM,LW:W+RM*2,LH:H+RM*2,R:TABLET?26:20,MALLET_R:TABLET?54:42,GOAL_HALF:TABLET?Math.round(H*.2):92,POST_SPREAD:TABLET?H/500*.72:1};
}
// Presentation-only helpers outside hockey.js; all no-ops on the server.
export const UI_NOOPS=['setTimeout','tryOpen','fitGameHeadline'];
export function createSim({seed=1,device='board',tabletH=760,choices=['HOJA','NAHANSANG'],stage='basic',aiLevel=3,clockNow=()=>0}={}){
 const src=fs.readFileSync(SRC,'utf8');
 const cut=src.indexOf('  /* ---------- Visual effects ---------- */');if(cut<0)throw Error('canonical marker moved');
 const events=[];const ev=(type,...a)=>events.push([type,...a]);
 const stub=new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>'':k==='closest'?()=>stub:stub,apply:()=>stub,set:()=>true});
 const R=rng(seed),M=Object.create(Math);M.random=R;
 const g=geometry(device,tabletH);
 const ctx=vm.createContext({
  Math:M,...g,FACE:[Math.PI/2,-Math.PI/2],SIDE_COLOR:['#2f9c8c','#e0694f'],SIDE_GLOW:['#7ff0da','#ffb59c'],
  EMBED_ASSETS:new Proxy({},{get:()=>''}),Image:class{addEventListener(){}},performance:{now:clockNow},
  $:()=>stub,document:stub,
  SPECIALS:canonicalSpecials(),choices:[...choices],activeStage:stage,
  clamp:(n,a,b)=>Math.max(a,Math.min(b,n)),reducedMotion:true,
  sfx:(k,v,r)=>ev('sfx',k),cheer:()=>ev('cheer'),setBgmTempo(){},playMood(){},victoryJingle:()=>ev('jingle'),
  roundBegin:()=>ev('roundBegin'),roundFinish:()=>ev('roundFinish'),roundClose(){},tournamentResult:()=>false,hofWin:()=>{},
  syncCharacterUI(){},portraitFor:()=>'',gamePlayerName:i=>'P'+i,leaveGame(){},enterSelection(){},remember(){},applySoundMode(){},
  soundMode:'all',ac:null,bgmNode:null,playBgm(){},
  ...Object.fromEntries(UI_NOOPS.map(n=>[n,()=>{}])),
 });
 vm.runInContext(src.slice(0,cut),ctx,{filename:'hockey.js'});
 // Visual hooks replaced by event recorders (positions only, no randomness consumed).
 vm.runInContext(`kick=function(n){};burst=function(x,y,n,c,s,conf){__ev('burst',Math.round(x),Math.round(y),n)};floatText=function(x,y,t){__ev('text',t)};`,Object.assign(ctx,{__ev:ev}));
 // let-bound names (kick/burst/floatText are declared after the cut) must exist before use.
 ctx.aiLevelInit=aiLevel;vm.runInContext('aiLevel=aiLevelInit;inGame=true;resetMatch();',ctx);
 const names=['phase','scores','clock','golden','puck','mallets','gauge','rallyHits','stats','lunch','drop','twin','shields','slowField','conquer','specialCut','serve','midX','ghosts','shot','goalWide','walls','iceTime','darkTime','darkSide','cannonWide','stageTime','possession','freeze','lastHitBy','W','H'];
 const fns=['step','setTarget','resetMatch','clampTarget'];
 const view=vm.runInContext('({'+names.map(n=>`get ${n}(){return ${n}}`).join(',')+','+fns.map(n=>`${n}`).join(',')+'})',ctx);
 return {ctx:view,raw:ctx,events,run:code=>vm.runInContext(code,ctx)};
}
// SPECIALS is read from canonical core.js text (no copied balance literals).
function canonicalSpecials(){const c=fs.readFileSync(fileURLToPath(new URL('../../src/js/core.js',import.meta.url)),'utf8');const a=c.indexOf('const SPECIALS='),b=c.indexOf('};',a);if(a<0||b<0)throw Error('SPECIALS moved');return vm.runInNewContext('('+c.slice(a+15,b+1)+')');}

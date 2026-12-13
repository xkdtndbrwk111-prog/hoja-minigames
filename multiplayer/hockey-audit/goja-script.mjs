// Builds ONE plain script (no modules, no node APIs) = stubs + canonical hockey.js sim section + bench glue.
// The same text runs in Node vm and in goja, one runtime per match. Usage: node goja-script.mjs > out.js
import fs from 'node:fs';import {fileURLToPath} from 'node:url';
const read=p=>fs.readFileSync(fileURLToPath(new URL(p,import.meta.url)),'utf8');
export function buildScript({tabletH=760}={}){
 const hockey=read('../../src/js/hockey.js'),core=read('../../src/js/core.js');
 const cut=hockey.indexOf('  /* ---------- Visual effects ---------- */');if(cut<0)throw Error('marker');
 const a=core.indexOf('const SPECIALS='),b=core.indexOf('};',a);if(a<0||b<0)throw Error('SPECIALS');
 const H=tabletH,G={W:1440,H,RM:36,LW:1512,LH:H+72,R:26,MALLET_R:54,GOAL_HALF:Math.round(H*.2),POST_SPREAD:H/500*.72,TABLET:true};
 return `var __tick=0,__events=0;
${Object.entries(G).map(([k,v])=>`var ${k}=${JSON.stringify(v)};`).join('')}
var FACE=[Math.PI/2,-Math.PI/2],SIDE_COLOR=['#2f9c8c','#e0694f'],SIDE_GLOW=['#7ff0da','#ffb59c'];
var __stub=new Proxy(function(){},{get:function(t,k){return k===Symbol.toPrimitive?function(){return 0}:k==='closest'?function(){return __stub}:__stub},apply:function(){return __stub},set:function(){return true}});
var EMBED_ASSETS=new Proxy({},{get:function(){return ''}});
function Image(){} Image.prototype.addEventListener=function(){};
function $(){return __stub} var document=__stub;
var performance={now:function(){return __tick*1000/120}};
var SPECIALS=${core.slice(a+15,b+1)};
var choices=['HOJA','NAHANSANG'],activeStage='basic',reducedMotion=true,soundMode='all',ac=null,bgmNode=null;
function clamp(n,a,b){return Math.max(a,Math.min(b,n))}
function __e(){__events++}
var sfx=__e,cheer=__e,victoryJingle=__e,roundBegin=__e,roundFinish=__e;
function tournamentResult(){return false}
function gamePlayerName(i){return 'P'+i} function portraitFor(){return ''}
${['setBgmTempo','playMood','roundClose','hofWin','syncCharacterUI','leaveGame','enterSelection','remember','applySoundMode','playBgm','fitGameHeadline','tryOpen','setTimeout'].map(n=>`function ${n}(){}`).join(' ')}
function __rng(seed){var x=seed>>>0;return function(){x=(x+0x6D2B79F5)>>>0;var t=Math.imul(x^(x>>>15),1|x);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};}
${hockey.slice(0,cut)}
kick=function(){};burst=function(){__events++};floatText=function(){__events++};
var __r,__jit=[0,0];
function __init(seed,c0,c1,stage){Math.random=__rng(seed);__r=__rng(seed+99);choices=[c0,c1];activeStage=stage;aiLevel=0;inGame=true;resetMatch();mallets[0].id='s0';mallets[1].id='s1';}
function __step(k){
 var p=puck;
 if(k%2===1)for(var side=0;side<2;side++){var me=mallets[side],dir=side?-1:1,own=side?p.x>midX:p.x<midX,tx,ty;
  if(k%30===1)__jit[side]=(__r()-.5)*60;
  if(own){var behind=side?me.x>p.x+10:me.x<p.x-10;if(behind){tx=p.x+dir*140;ty=p.y+__jit[side]*.3;}else{tx=p.x-dir*90;ty=p.y+(me.y<p.y?-70:70);}}
  else{tx=side?W-170:170;ty=H/2+(p.y-H/2)*.5+__jit[side];}
  setTarget(side,{x:tx,y:ty});}
 step(1/120);__tick++;
}
function __snap(){var q=Math.round;return JSON.stringify({t:__tick,ph:phase,cl:Math.ceil(clock*10),sc:scores,p:[q(puck.x),q(puck.y),q(puck.vx),q(puck.vy)],m:mallets.map(function(m){return [q(m.x),q(m.y),q(m.r)]}),ga:gauge.map(q),sh:shields,sl:slowField,cq:conquer,tw:twin&&[q(twin.x),q(twin.y)],it:drop&&[q(drop.x),q(drop.y)],lu:lunch.map(function(b){return [b.kind,q(b.x),q(b.y)]}),ra:rallyHits});}
function __digest(){return JSON.stringify([phase,scores,clock,puck,mallets.map(function(m){return [m.x,m.y,m.svx,m.svy]}),gauge,stats,__events]);}
`;}
if(process.argv[1]===fileURLToPath(import.meta.url))process.stdout.write(buildScript());

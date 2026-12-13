// Build only: exact canonical simulation prefix, no runtime eval or Node APIs.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const source=readFileSync(new URL('../../src/js/hockey.js',import.meta.url),'utf8');
const core=readFileSync(new URL('../../src/js/core.js',import.meta.url),'utf8');
const marker='  /* ---------- Visual effects ---------- */',cut=source.indexOf(marker),a=core.indexOf('const SPECIALS='),b=core.indexOf('};',a);
if(cut<0||a<0||b<0||source.indexOf(marker,cut+1)>=0)throw Error('canonical marker drift');
const names=['phase','scores','clock','golden','puck','mallets','gauge','rallyHits','stats','lunch','drop','twin','shields','slowField','conquer','specialCut','serve','midX','ghosts','shot','goalWide','walls','iceTime','darkTime','darkSide','cannonWide','stageTime','possession','freeze','lastHitBy','W','H','bestRally','goalCamp','smashSide','puckHidden'];
const prefix=`// Generated hockey.js SHA256 ${createHash('sha256').update(source).digest('hex')}
export function rng(seed){let x=seed>>>0;return()=>{x=(x+0x6D2B79F5)>>>0;let t=Math.imul(x^(x>>>15),1|x);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296;};}
export function createSim({seed=1,device='tablet',tabletH=760,choices:initialChoices=['HOJA','NAHANSANG'],stage='basic',aiLevel:initialAI=0,clockNow=()=>0}={}){
 const events=[],ev=(type,...args)=>events.push([type,...args]);
 const stub=new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>0:k==='closest'?()=>stub:stub,apply:()=>stub,set:()=>true});
 const Math=Object.create(globalThis.Math);Math.random=rng(seed);
 const TABLET=device==='tablet',W=1440,H=TABLET?tabletH:500,RM=TABLET?36:26,LW=W+RM*2,LH=H+RM*2,R=TABLET?26:20,MALLET_R=TABLET?54:42,GOAL_HALF=TABLET?Math.round(H*.2):92,POST_SPREAD=TABLET?H/500*.72:1;
 const FACE=[Math.PI/2,-Math.PI/2],SIDE_COLOR=['#2f9c8c','#e0694f'],SIDE_GLOW=['#7ff0da','#ffb59c'];
 const EMBED_ASSETS=new Proxy({},{get:()=>''}),Image=class{addEventListener(){}},performance={now:clockNow},$=()=>stub,document=stub;
 const SPECIALS=${core.slice(a+15,b+1)};
 let choices=[...initialChoices],activeStage=stage,soundMode='all',ac=null,bgmNode=null;
 const reducedMotion=true,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const sfx=(k,gain=1,pitch=1)=>ev('sfx',k,gain,pitch),cheer=(gain=1)=>ev('cheer',gain),victoryJingle=()=>ev('jingle'),roundBegin=()=>ev('roundBegin'),roundFinish=()=>ev('roundFinish');
 const tournamentResult=()=>false,portraitFor=()=>'',gamePlayerName=i=>'P'+i;
 ${['setBgmTempo','playMood','roundClose','hofWin','syncCharacterUI','leaveGame','enterSelection','remember','applySoundMode','playBgm','fitGameHeadline','tryOpen','setTimeout'].map(n=>'function '+n+'(){}').join('\n')}
 const kick=n=>ev('shake',n),burst=(x,y,n,colors,speed,confetti=false)=>ev('burst',Math.round(x),Math.round(y),n,colors,speed,confetti),floatText=(x,y,t,color,size=28,ttl=1)=>ev('text',t,Math.round(clamp(x,TABLET?60:110,W-(TABLET?60:110))),Math.round(clamp(y,TABLET?170:44,H-(TABLET?170:40))),color,size,ttl);
`;
const suffix=`
 aiLevel=initialAI;inGame=true;resetMatch();
 const view={${names.map(n=>'get '+n+'(){return '+n+'}').join(',')},step,setTarget,resetMatch,clampTarget};
 return {ctx:view,events,holdSeats(){mallets[0].id='seat0';mallets[1].id='seat1';},stopMallet(i){if(i!==0&&i!==1)throw Error('side');mallets[i].tx=mallets[i].x;mallets[i].ty=mallets[i].y;}};
}
`;
writeFileSync(new URL('./hockey-canonical.generated.mjs',import.meta.url),prefix+source.slice(0,cut)+suffix);

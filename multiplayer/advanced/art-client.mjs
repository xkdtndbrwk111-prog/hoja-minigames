const images=new Map(),sounds=new Map();
export function pic(path){if(!images.has(path)){const im=new Image();im.src='/art/images/'+path;images.set(path,im);}return images.get(path);}
export function drawPic(g,path,x,y,w,h){const im=pic(path);if(im.complete&&im.naturalWidth){g.drawImage(im,x,y,w,h);return true;}return false;}
const moods={neutral:'01_neutral',angry:'03_angry',sad:'06_sad',happy:'09_sparkling',surprised:'02_surprised'};
export const face=(id,mood)=>'core/portraits/'+id.toLowerCase()+'_'+(moods[mood]||moods.neutral)+'.webp';
export function preload(ids){for(const id of ids)for(const mood of Object.keys(moods))pic(face(id,mood));}
import {SFX_FILES,BGM_POOLS} from '/shared/audio-config.mjs';
let ctx=null,bus=null,musicBus=null,music=null,musicRequest=0,currentMood=null,wantedMood=null,loadingMood=null,preloaded=false;
const buffers=new Map(),turn={},lastSoundAt={},audioStats={unlockAttempts:0,resumeErrors:0,decoded:0,decodeFailed:0,effectsStarted:0,musicStarted:0};
const decode=(raw)=>new Promise((resolve,reject)=>{try{const p=ctx.decodeAudioData(raw,resolve,reject);if(p?.then)p.then(resolve,reject);}catch(e){reject(e);}});
function load(file){if(!buffers.has(file)){const p=(async()=>{for(const path of ['/art/audio/backup/'+file+'.mp3','/art/audio/'+file+'.ogg'])try{const r=await fetch(path);if(!r.ok)continue;const b=await decode(await r.arrayBuffer());if(b){audioStats.decoded++;return b;}}catch{}audioStats.decodeFailed++;return null;})();buffers.set(file,p);}return buffers.get(file);}
export function unlock(){audioStats.unlockAttempts++;try{if(!ctx){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;ctx=new AC({latencyHint:'interactive'});const comp=ctx.createDynamicsCompressor();comp.connect(ctx.destination);bus=ctx.createGain();bus.gain.value=.9;bus.connect(comp);musicBus=ctx.createGain();musicBus.gain.value=.34;musicBus.connect(comp);ctx.addEventListener?.('statechange',()=>{if(ctx.state==='running')startWanted();});}
 if(ctx.state!=='running'){ctx.resume().then(startWanted,()=>audioStats.resumeErrors++);}else startWanted();
 if(!preloaded){preloaded=true;for(const file of new Set(Object.values(SFX_FILES).flat()))load(file);}
 }catch{audioStats.resumeErrors++;}}
export function sound(name,gain=1,rate=0){if(!ctx||ctx.state!=='running')return;const now=performance.now();if(now-(lastSoundAt[name]??-Infinity)<(name==='rail'?45:name==='flip'?15:40))return;lastSoundAt[name]=now;const list=SFX_FILES[name]||SFX_FILES.hit,file=list[Math.floor(Math.random()*list.length)];load(file).then(buffer=>{if(!buffer||ctx.state!=='running'||performance.now()-now>180)return;const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=buffer;s.playbackRate.value=rate||(.93+Math.random()*.14);g.gain.value=Math.min(1.25,Math.max(0,gain));s.connect(g);g.connect(bus);s.start();audioStats.effectsStarted++;}).catch(()=>{});}
function clearMusic(){musicRequest++;currentMood=null;loadingMood=null;if(music){try{music.stop();}catch{}music=null;}}
export function stopMusic(){wantedMood=null;clearMusic();}
function startWanted(){const mood=wantedMood;if(!ctx||ctx.state!=='running'||!mood||currentMood===mood||loadingMood===mood)return;clearMusic();loadingMood=mood;const request=musicRequest,pool=BGM_POOLS[mood],n=turn[mood]||0,file=pool[n%pool.length];load(file).then(buffer=>{if(request!==musicRequest)return;loadingMood=null;if(!buffer||wantedMood!==mood||ctx.state!=='running')return;const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=buffer;s.loop=true;g.gain.value=file==='think'?.9:.85;s.connect(g);g.connect(musicBus);s.start();music=s;currentMood=mood;turn[mood]=n+1;audioStats.musicStarted++;}).catch(()=>{if(request===musicRequest)loadingMood=null;});}
export function playMood(mood){if(!Object.prototype.hasOwnProperty.call(BGM_POOLS,mood))return;if(wantedMood!==mood){clearMusic();wantedMood=mood;}startWanted();}
export function audioOutput(){return {context:ctx,bus};}
export function audioDiagnostic(){return {context:ctx?.state??'not-created',...audioStats,musicPlaying:!!music};}

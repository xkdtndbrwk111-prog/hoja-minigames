const images=new Map(),sounds=new Map();
export function pic(path){if(!images.has(path)){const im=new Image();im.src='/art/images/'+path;images.set(path,im);}return images.get(path);}
export function drawPic(g,path,x,y,w,h){const im=pic(path);if(im.complete&&im.naturalWidth){g.drawImage(im,x,y,w,h);return true;}return false;}
const moods={neutral:'01_neutral',angry:'03_angry',sad:'06_sad',happy:'09_sparkling',surprised:'02_surprised'};
export const face=(id,mood)=>'core/portraits/'+id.toLowerCase()+'_'+(moods[mood]||moods.neutral)+'.webp';
export function preload(ids){for(const id of ids)for(const mood of Object.keys(moods))pic(face(id,mood));}
import {SFX_FILES,BGM_POOLS} from '/shared/audio-config.mjs';
let ctx=null,bus=null,musicBus=null,music=null,musicRequest=0,currentMood=null;const buffers=new Map(),turn={},lastSoundAt={};
function load(file){if(!buffers.has(file))buffers.set(file,(async()=>{for(const path of ['/art/audio/'+file+'.ogg','/art/audio/backup/'+file+'.mp3'])try{const r=await fetch(path);if(!r.ok)continue;return await ctx.decodeAudioData(await r.arrayBuffer());}catch{}return null;})());return buffers.get(file);}
export function unlock(){try{if(!ctx){ctx=new (window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive'});const comp=ctx.createDynamicsCompressor();comp.connect(ctx.destination);bus=ctx.createGain();bus.gain.value=.9;bus.connect(comp);musicBus=ctx.createGain();musicBus.gain.value=.34;musicBus.connect(comp);}ctx.resume().catch(()=>{});for(const file of new Set(Object.values(SFX_FILES).flat()))load(file);}catch{}}
export function sound(name,gain=1,rate=0){if(!ctx||ctx.state!=='running')return;const now=performance.now();if(now-(lastSoundAt[name]??-Infinity)<(name==='rail'?45:name==='flip'?15:40))return;lastSoundAt[name]=now;const list=SFX_FILES[name]||SFX_FILES.hit,file=list[Math.floor(Math.random()*list.length)];load(file).then(buffer=>{if(!buffer||ctx.state!=='running'||performance.now()-now>180)return;const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=buffer;s.playbackRate.value=rate||(.93+Math.random()*.14);g.gain.value=Math.min(1.25,Math.max(0,gain));s.connect(g);g.connect(bus);s.start();}).catch(()=>{});}
export function stopMusic(){musicRequest++;currentMood=null;if(music){try{music.stop();}catch{}music=null;}}
export function playMood(mood){if(!ctx||!Object.hasOwn(BGM_POOLS,mood)||currentMood===mood)return;stopMusic();currentMood=mood;const request=musicRequest,pool=BGM_POOLS[mood],n=turn[mood]||0,file=pool[n%pool.length];turn[mood]=n+1;load(file).then(buffer=>{if(!buffer||request!==musicRequest||ctx.state!=='running')return;const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=buffer;s.loop=true;g.gain.value=file==='think'?.9:.85;s.connect(g);g.connect(musicBus);s.start();music=s;}).catch(()=>{});}

// Shared audio output for bounded game-specific synthesized layers.
export function audioOutput(){return {context:ctx,bus};}

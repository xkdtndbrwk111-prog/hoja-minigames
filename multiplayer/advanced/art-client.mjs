const images=new Map(),sounds=new Map();
export function pic(path){if(!images.has(path)){const im=new Image();im.src='/art/images/'+path;images.set(path,im);}return images.get(path);}
export function drawPic(g,path,x,y,w,h){const im=pic(path);if(im.complete&&im.naturalWidth){g.drawImage(im,x,y,w,h);return true;}return false;}
const moods={neutral:'01_neutral',angry:'03_angry',sad:'06_sad',happy:'09_sparkling',surprised:'02_surprised'};
export const face=(id,mood)=>'core/portraits/'+id.toLowerCase()+'_'+(moods[mood]||moods.neutral)+'.webp';
export function preload(ids){for(const id of ids)for(const mood of Object.keys(moods))pic(face(id,mood));}
const clips={hit:'hit0',tap:'tap0',rail:'rail0',smash:'smash0',goal:'bell',menu:'menu',shot:'force0',charge:'force1',low:'low',zap:'laserS',shield:'glass',boom:'crunch',soft:'soft',coin:'coin0',flip:'flip0',item:'retro',glass:'glass'};
let ctx=null;const buffers=new Map();
export function unlock(){try{ctx??=new (window.AudioContext||window.webkitAudioContext)();ctx.resume().catch(()=>{});for(const file of new Set(Object.values(clips)))if(!buffers.has(file))buffers.set(file,fetch('/art/audio/backup/'+file+'.mp3').then(r=>{if(!r.ok)throw Error('asset');return r.arrayBuffer();}).then(b=>ctx.decodeAudioData(b)).catch(()=>null));}catch{}}
export function sound(name,gain=.6,rate=1){const b=buffers.get(clips[name]);if(!ctx||ctx.state!=='running'||!b)return;b.then(buffer=>{if(!buffer||ctx.state!=='running')return;const s=ctx.createBufferSource(),g=ctx.createGain();s.buffer=buffer;s.playbackRate.value=Math.max(.5,Math.min(2,rate));g.gain.value=Math.min(.7,Math.max(0,gain*.55));s.connect(g);g.connect(ctx.destination);s.start();}).catch(()=>{});}

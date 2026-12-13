// Generate one portable offline HTML using candidate source, original portraits and MP3s.
import {mkdtempSync,cpSync,readFileSync,writeFileSync,mkdirSync,readdirSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {SFX_FILES,BGM_POOLS} from '../../src/shared/audio-config.mjs';
const root=process.cwd(),out=resolve(process.argv[2]||'bubble-playable-review.html'),tmp=mkdtempSync(join(tmpdir(),'hoja-review-'));
const copy=(p)=>{mkdirSync(join(tmp,p,'..'),{recursive:true});cpSync(join(root,p),join(tmp,p),{recursive:true});};
const edit=(p,fn)=>{const path=join(tmp,p);const before=readFileSync(path,'utf8'),after=fn(before);if(before===after)throw Error('preview asset mapping not applied: '+p);writeFileSync(path,after);};
try{
 for(const p of ['multiplayer/platform','multiplayer/advanced','multiplayer/suite/bubble-review.mjs','src/shared'])copy(p);
 edit('multiplayer/advanced/art-client.mjs',s=>s.replace("from '/shared/audio-config.mjs'","from '../../src/shared/audio-config.mjs'").replace("im.src='/art/images/'+path","im.src=globalThis.__reviewAsset('/art/images/'+path)").replace("fetch(path)","fetch(globalThis.__reviewAsset(path))"));
 edit('multiplayer/advanced/bubble-sprites.mjs',s=>s.replace("im.src='/art/images/core/portraits/'+id.toLowerCase()+'_'+mood+'.webp'","im.src=globalThis.__reviewAsset('/art/images/core/portraits/'+id.toLowerCase()+'_'+mood+'.webp')"));
 edit('multiplayer/advanced/bubble-character-cards.mjs',s=>s.replace("portrait:'/art/images/core/portraits/'+id.toLowerCase()+'_01_neutral.webp'","portrait:globalThis.__reviewAsset('/art/images/core/portraits/'+id.toLowerCase()+'_01_neutral.webp')"));
 const b=spawnSync('npx',['--yes','esbuild@0.25.5','multiplayer/suite/bubble-review.mjs','--bundle','--format=iife','--target=es2020','--outfile=review.js'],{cwd:tmp,stdio:'inherit'});if(b.status!==0)throw Error('review bundle failed');
 const assets={},dir=join(root,'src/assets/images/core/portraits');
 const put=(url,path,type)=>{assets[url]='data:'+type+';base64,'+readFileSync(path).toString('base64');};
 for(const name of readdirSync(dir))if(/_(01_neutral|02_surprised)\.webp$/.test(name))put('/art/images/core/portraits/'+name,join(dir,name),'image/webp');
 for(const name of new Set([...Object.values(SFX_FILES).flat(),...Object.values(BGM_POOLS).flat()])){const p=join(root,'src/assets/audio/backup',name+'.mp3');if(!existsSync(p))throw Error('missing MP3 '+name);put('/art/audio/backup/'+name+'.mp3',p,'audio/mpeg');}
 const css=['multiplayer/platform/hud.css','multiplayer/platform/character-picker.css','multiplayer/advanced/bubble-match.css'].map(p=>readFileSync(join(root,p),'utf8')).join('\n');
 const bundle=readFileSync(join(tmp,'review.js'),'utf8').replace(/<\/script/gi,'<\\/script');
 writeFileSync(out,'<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>HOJA 퍼즐버블 실제 엔진 검토판</title><style>'+css+'\nbody{margin:0;background:#285c64;color:#fff9ee;font-family:system-ui,sans-serif}main{padding:10px;background:#285c64}#review-setup{display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap;padding:5px}#review-setup[hidden]{display:none}#review-setup select,#review-setup button{padding:8px 12px;border-radius:8px;font:inherit}#review-setup button{font-weight:700;background:#ffe6a6;color:#493321}#review-setup span{font-size:12px}</style><main><div id="review-setup"><strong>퍼즐버블 검토판</strong><select id="review-mode" aria-label="경기 방식"><option value="individual">개인전</option><option value="class">학급 대항전</option><option value="team">학급 내 팀전</option></select><select id="review-size" aria-label="인원"><option>8</option><option selected>25</option><option>30</option></select><button id="review-start">경기 시작</button><span>실제 엔진 · 가상 상대 · 서버 연결 없음 · 다시 경기: 새로고침</span></div></main><script>const reviewAssets='+JSON.stringify(assets)+';globalThis.__reviewAsset=p=>reviewAssets[p]||"data:application/octet-stream;base64,";</script><script>'+bundle+'</script></html>');console.log('Offline actual-engine review written:',out);
}finally{rmSync(tmp,{recursive:true,force:true});}

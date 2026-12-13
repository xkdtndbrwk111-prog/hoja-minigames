import {readFileSync,mkdirSync,copyFileSync,readdirSync,existsSync} from 'node:fs';import {dirname,join} from 'node:path';import {SFX_FILES,BGM_POOLS} from '../../src/shared/audio-config.mjs';
const root=new URL('../../',import.meta.url).pathname,output=new URL('./web/',import.meta.url).pathname;
function copy(src,dst=src){const target=join(output,dst);mkdirSync(dirname(target),{recursive:true});copyFileSync(join(root,src),target);}
const server=readFileSync(join(root,'multiplayer/realtime-probe/match-server.mjs'),'utf8'),files=server.match(/const clientFiles=\[(.*?)\];/s)?.[1];if(!files)throw Error('client allowlist missing');
for(const m of files.matchAll(/'([^']+)'/g))copy('multiplayer/'+m[1]);
copy('multiplayer/realtime-probe/match.html','index.html');for(const name of ['teacher.html','teacher.css','teacher.mjs','teacher-transport.mjs'])copy('multiplayer/teacher/'+name,name);copy('src/shared/bubble-rules.mjs');copy('src/shared/audio-config.mjs','shared/audio-config.mjs');
for(const name of readdirSync(join(root,'src/assets/images/core/portraits')))if(/^[a-z_]+_\d\d_[a-z]+\.webp$/.test(name))copy('src/assets/images/core/portraits/'+name,'art/images/core/portraits/'+name);
for(const name of new Set([...Object.values(SFX_FILES).flat(),...Object.values(BGM_POOLS).flat()]))for(const path of ['audio/'+name+'.ogg','audio/backup/'+name+'.mp3'])if(existsSync(join(root,'src/assets',path)))copy('src/assets/'+path,'art/'+path);

for(const name of new Set([...Object.values(SFX_FILES).flat(),...Object.values(BGM_POOLS).flat()]))if(!existsSync(join(output,'art/audio/backup/'+name+'.mp3')))throw Error('missing MP3 fallback '+name);

// Explicit isolated extra-game client allowlist; no production entrypoint change.
for(const name of ['native.html','native-player.mjs','adapters.mjs','style.css'])copy('multiplayer/classroom-probe/'+name);
for(const name of ['match-scene.mjs','landscape-game.mjs','game-layout.mjs','hud-model.mjs','hud-renderer.mjs','survival-hud-model.mjs','survival-hud-renderer.mjs','character-picker.mjs','character-picker-model.mjs','hud.css','match-transport.mjs','match-wire.mjs','character-picker.css'])copy('multiplayer/platform/'+name);

// Pinned hockey student candidate: only runtime modules and exact art allowlist.
for(const name of ['index.html','player.mjs','hockey-adapter.mjs','canonical-audio.mjs','input.mjs','presentation.mjs','rink-renderer.mjs','special-cut.css','special-cut.mjs'])copy('multiplayer/hockey-student/'+name);
for(const name of ['mallet_hoja','mallet_nahan','puck','item_box'])copy('src/assets/images/core/art/'+name+'.webp','art/images/core/art/'+name+'.webp');
for(const name of ['flame','core','slash','star'])copy('src/assets/images/hockey/'+name+'.webp','art/images/hockey/'+name+'.webp');

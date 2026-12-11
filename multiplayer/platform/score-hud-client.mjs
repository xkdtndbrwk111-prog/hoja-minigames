import {mountHud} from './hud-renderer.mjs';
// Compatibility adapter; no independent renderer.
export function mountScoreHud(host){const hud=mountHud(host,{kind:'score',placement:'after'});return data=>hud.update(data);}

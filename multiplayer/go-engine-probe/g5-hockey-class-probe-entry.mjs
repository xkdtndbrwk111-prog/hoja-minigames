import './host-compat.mjs';
import {g5ClassScenario} from './g5-hockey-class-scenario.mjs';
globalThis.hojaG5ClassProbe=()=>JSON.stringify(g5ClassScenario());

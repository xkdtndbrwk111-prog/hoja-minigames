import {createEngineBridge} from '../platform/engine-bridge.mjs';
// Canonical engine uses structuredClone only on JSON-compatible game snapshots.
// Provide the missing Web API inside the isolated runtime, not on browser/Node.
if(typeof globalThis.structuredClone!=='function')globalThis.structuredClone=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
globalThis.hojaCreate=config=>{const engine=createEngineBridge(JSON.parse(config));return raw=>JSON.stringify(engine.dispatch(JSON.parse(raw)));};

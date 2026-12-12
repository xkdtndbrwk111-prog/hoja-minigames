// Runtime compatibility for trusted JSON-only code.
if(typeof globalThis.structuredClone!=='function')globalThis.structuredClone=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));

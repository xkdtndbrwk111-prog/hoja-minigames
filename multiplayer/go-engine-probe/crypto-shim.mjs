// Only embedded Go host supplies cryptographically secure entropy.
export function randomBytes(n){return {toString(format){if(format!=='hex'||n!==24)throw Error('unsupported entropy request');return globalThis.hojaToken();}};}

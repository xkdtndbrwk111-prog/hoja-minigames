// Runtime compatibility for trusted JSON-only code. Native host supplies grapheme segmentation.
if(typeof globalThis.structuredClone!=='function')globalThis.structuredClone=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
if(typeof globalThis.Intl==='undefined')globalThis.Intl={};
if(typeof globalThis.Intl.Segmenter!=='function')globalThis.Intl.Segmenter=class{segment(s){return Array.from(globalThis.hojaGraphemes(s));}};

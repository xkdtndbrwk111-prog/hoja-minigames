// Transport-independent, trusted pre-match selection. One instance per session/game.
export class CharacterSelection{
 #ids;#eligible;#preferences=new Map();#assigned=new Map();#waiting=true;#rng;
 constructor({ids,eligible,random=Math.random}={}){
  if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(x=>typeof x!=='string'||!x)||!Array.isArray(eligible)||!eligible.length||new Set(eligible).size!==eligible.length||eligible.some(x=>typeof x!=='string'||!x||x==='random')||typeof random!=='function')throw Error('invalid selection settings');
  this.#ids=new Set(ids);this.#eligible=Object.freeze([...eligible]);this.#rng=random;
 }
 get waiting(){return this.#waiting;}
 choose(id,character){if(!this.#waiting||!this.#ids.has(id)||character!=='random'&&!this.#eligible.includes(character))return false;if(character==='random')this.#preferences.delete(id);else this.#preferences.set(id,character);return true;}
 lock(){if(!this.#waiting)throw Error('selection already locked');const next=new Map();for(const id of this.#ids){let c=this.#preferences.get(id);if(!c){const r=this.#rng();if(!Number.isFinite(r)||r<0||r>=1)throw Error('invalid random draw');c=this.#eligible[Math.floor(r*this.#eligible.length)];}next.set(id,c);}this.#assigned=next;this.#waiting=false;return new Map(next);}
 reopen(){if(this.#waiting)throw Error('already waiting');this.#assigned.clear();this.#waiting=true;}
 view(id){if(!this.#ids.has(id))throw Error('unknown player');return {waiting:this.#waiting,eligible:[...this.#eligible],choice:this.#preferences.get(id)??null,assigned:this.#assigned.get(id)??null};}
}

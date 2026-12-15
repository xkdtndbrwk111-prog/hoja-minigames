// Isolated preview only. Never generates the operating root index.html.
import {readFileSync,writeFileSync} from 'node:fs';
import {createRegistry,getCatalog} from './game-registry.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
let html=read('./review-v03.html');
const registry=read('./game-registry.mjs').replace(/^export /gm,'');
const original=read('../src/index.template.html');
const cat=getCatalog(createRegistry(),'preview');
const fail=msg=>{throw Error(msg)};
function replace(old,next){if(!html.includes(old))fail('missing '+old.slice(0,70));html=html.replace(old,next)}
function cardFor(id,g){
 let markup;
 if(g.cardSource){
  const anchor=original.indexOf('id="'+g.cardSource+'"'),start=original.lastIndexOf('<button',anchor),end=original.indexOf('</button>',anchor);
  if(anchor<0||start<0||end<0)fail('missing original card '+id);
  markup=original.slice(start,end+9).replace('id="'+g.cardSource+'"','data-game="'+id+'"').replace(/<span class="kb-mark"[\s\S]*?<\/span>/g,'').replace(/<canvas id="cjIcon"[^>]*><\/canvas>/,'<span class="jump-sprite" aria-hidden="true"></span>');
  markup=markup.replace(/data:([\w/+-]+);base64,@@B64:([^@]+)@@/g,(_,mime,p)=>'data:'+mime+';base64,'+readFileSync(new URL('../src/'+p,import.meta.url)).toString('base64'));
  markup=markup.replace('</button>','<span class="game-input"></span></button>');
 }else{
  const anchor=html.indexOf('data-game="'+id+'"'),start=html.lastIndexOf('<button',anchor),end=html.indexOf('</button>',anchor);
  if(anchor<0||start<0||end<0)fail('missing approved fallback card '+id);
  markup=html.slice(start,end+9);
 }
 return markup;
}
const cards=Object.entries(cat).filter(([,g])=>g.solo.length||g.friends.length).map(([id,g])=>cardFor(id,g)).join('');
const grid=html.indexOf('id="games">')+'id="games">'.length,end=html.indexOf('</div><div class="footer">',grid);
if(grid<12||end<0)fail('missing grid');
html=html.slice(0,grid)+cards+html.slice(end);
const start=html.indexOf('const categoryRegistry='),stop=html.indexOf('let category="arcade"',start);
if(start<0||stop<0)fail('missing legacy catalog');
html=html.slice(0,start)+registry+"\nconst gameRegistry=createRegistry(),categoryRegistry=gameRegistry.categories,catalog=getCatalog(gameRegistry,'preview');\n"+html.slice(stop);
replace('V0.3 · UI 검토판','V0.4 · UI 검토판');replace('V0.3 · 화면 검토판','V0.4 · 화면 검토판');
if(html.includes('@@B64:'))fail('unresolved asset');
new Function(html.match(/<script>\s*([\s\S]*?)<\/script>/)[1]);
const output=new URL('./review-v04.html',import.meta.url);
if(process.argv.includes('--check')){if(readFileSync(output,'utf8')!==html)fail('stale generated review');}else writeFileSync(output,html);
console.log('GAME_CENTER_PREVIEW_OK',Object.keys(cat).length);

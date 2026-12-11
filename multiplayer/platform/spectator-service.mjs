import {randomBytes,timingSafeEqual} from 'node:crypto';import {readFile} from 'node:fs/promises';
const reply=(res,n,o)=>{res.writeHead(n,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(o));};
const eq=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
export function spectatorService({admin,observe,clock=Date.now,max=12,ttl=7200000,period=500}){
 const grants=new Map();let cache=null,cachedAt=-Infinity,serial=0;
 function prune(now){for(const [k,g] of grants)if(g.exp<=now)grants.delete(k);}
 function issue(key){if(!eq(key,admin))throw Error('forbidden');const now=clock();prune(now);if(grants.size>=max)throw Error('spectator limit');const token=randomBytes(24).toString('hex');grants.set(token,{exp:now+ttl,last:-Infinity});return {token,expiresAt:now+ttl,periodMs:period};}
 function view(key){const now=clock();prune(now);const g=grants.get(key);if(!g)throw Error('forbidden');if(now-g.last<period)throw Error('rate');g.last=now;
 if(cache===null||now-cachedAt>=period){const rooms=observe();if(!Array.isArray(rooms))throw Error('observation');cache={schema:1,sequence:++serial,rooms};cachedAt=now;}return structuredClone(cache);}
 function revokeAll(key){if(!eq(key,admin))throw Error('forbidden');grants.clear();}
 const staticFiles=new Map([['/spectator','spectator.html'],['/spectator.mjs','spectator.mjs'],['/spectator.css','spectator.css']]);
 async function handle(req,res,path){
 if(req.method==='GET'&&staticFiles.has(path)){const file=staticFiles.get(path),body=await readFile(new URL(file,import.meta.url));res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; style-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});res.end(body);return true;}
 if(!['/api/spectator/grant','/api/spectator/view','/api/spectator/revoke'].includes(path))return false;
 if(req.method!=='POST'||(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)){reply(res,403,{error:'forbidden'});return true;}
 const key=(req.headers.authorization||'').replace(/^Bearer /,'');
 try{if(path.endsWith('/grant'))reply(res,200,issue(key));else if(path.endsWith('/revoke')){revokeAll(key);reply(res,200,{revoked:true});}else reply(res,200,view(key));}catch(e){reply(res,e.message==='rate'?429:e.message==='spectator limit'?409:403,{error:e.message});}return true;
 }
 return {handle,issue,view,revokeAll};
}

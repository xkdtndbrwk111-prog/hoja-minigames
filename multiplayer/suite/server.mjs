import {spectatorService} from '../platform/spectator-service.mjs';import {suiteObservation} from '../platform/observation.mjs';
import {serveAsset} from '../advanced/assets-server.mjs';
import http from 'node:http';import {randomBytes,timingSafeEqual} from 'node:crypto';import {readFile} from 'node:fs/promises';import {fileURLToPath} from 'node:url';import {SuiteRoom,CATALOG} from './room.mjs';
const room=new SuiteRoom({game:process.env.HOJA_GAME||'gomoku',stage:process.env.HOJA_STAGE||'std',capacity:Number(process.env.HOJA_CAPACITY||30)}),admin=randomBytes(24).toString('hex');
const statics=new Map([['/hud-renderer.mjs','../platform/hud-renderer.mjs'],['/hud-model.mjs','../platform/hud-model.mjs'],['/survival-hud-model.mjs','../platform/survival-hud-model.mjs'],['/survival-hud-renderer.mjs','../platform/survival-hud-renderer.mjs'],['/hud.css','../platform/hud.css'],['/score-hud-client.mjs','../platform/score-hud-client.mjs'],['/score-hud.css','../platform/score-hud.css'],['/art-client.mjs','../advanced/art-client.mjs'],['/','./index.html'],['/player.mjs','./player.mjs'],['/style.css','./style.css']]);
const reply=(r,n,x)=>{r.writeHead(n,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});r.end(JSON.stringify(x));};
const same=(a,b)=>a.length===b.length&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const spectator=spectatorService({admin,observe:()=>[suiteObservation(room)]});
const server=http.createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname;if(await spectator.handle(req,res,path))return;if(req.method==='GET'&&await serveAsset(path,res))return;
 if(req.method==='GET'&&statics.has(path)){const f=statics.get(path),body=await readFile(fileURLToPath(new URL(f,import.meta.url)));res.writeHead(200,{'Content-Type':f.endsWith('.html')?'text/html; charset=utf-8':f.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",'X-Content-Type-Options':'nosniff'});return res.end(body);}
 if(req.method==='GET'&&path==='/api/catalog')return reply(res,200,{roomId:room.roomId,game:room.game,stage:room.stage,catalog:CATALOG});
 if(req.method!=='POST'||!['/api/join','/api/ready','/api/view','/api/move','/api/start'].includes(path))return reply(res,404,{error:'not found'});
 if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)return reply(res,403,{error:'origin'});
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return reply(res,415,{error:'content type'});
 const key=(req.headers.authorization||'').replace(/^Bearer /,'');let size=0,parts=[];for await(const chunk of req){size+=chunk.length;if(size>4096){return reply(res,413,{error:'body too large'});}parts.push(chunk);}
 const body=JSON.parse(Buffer.concat(parts).toString('utf8')||'{}');
 if(path==='/api/join')return reply(res,200,room.join());
 if(path==='/api/start'){if(!same(key,admin))return reply(res,403,{error:'forbidden'});return reply(res,200,room.start());}
 if(path==='/api/ready')return reply(res,200,room.ready(key));
 if(path==='/api/move')return reply(res,200,room.move(key,body));
 return reply(res,200,room.view(key));
 }catch(e){reply(res,400,{error:String(e.message).slice(0,100)});}});
const host=process.env.HOJA_HOST||'127.0.0.1',port=Number(process.env.PORT||8788);server.listen(port,host,()=>{console.log('TEST ONLY',room.game,room.stage,'http://'+host+':'+port);console.log('Start after ready: curl -X POST -H "Content-Type: application/json" -H "Authorization: Bearer '+admin+'" -d "{}" http://127.0.0.1:'+port+'/api/start');});

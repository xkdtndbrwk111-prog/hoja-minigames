import {spectatorService} from '../platform/spectator-service.mjs';import {localObservation} from '../platform/observation.mjs';
import {serveAsset} from '../advanced/assets-server.mjs';
import http from 'node:http';import {randomBytes} from 'node:crypto';import {readFile} from 'node:fs/promises';import {ActionRoom} from './room.mjs';
const room=new ActionRoom({game:process.env.HOJA_GAME||'mole',capacity:Number(process.env.HOJA_CAPACITY||30)}),admin=randomBytes(24).toString('hex');
const staticPaths=new Map([['/hud-renderer.mjs','../platform/hud-renderer.mjs'],['/hud-model.mjs','../platform/hud-model.mjs'],['/hud.css','../platform/hud.css'],['/score-hud-client.mjs','../platform/score-hud-client.mjs'],['/score-hud.css','../platform/score-hud.css'],['/art-client.mjs','../advanced/art-client.mjs'],['/','./index.html'],['/player.mjs','./player.mjs'],['/action/physics.mjs','./physics.mjs'],['/action/jump-original.mjs','./jump-original.mjs'],['/physics.mjs','../physics.mjs']]);
const json=(r,n,x)=>{r.writeHead(n,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});r.end(JSON.stringify(x));};
const spectator=spectatorService({admin,observe:()=>[localObservation(room)]});
const server=http.createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname;if(await spectator.handle(req,res,path))return;if(req.method==='GET'&&await serveAsset(path,res))return;
 if(req.method==='GET'&&staticPaths.has(path)){const f=staticPaths.get(path),body=await readFile(new URL(f,import.meta.url));res.writeHead(200,{'Content-Type':f.endsWith('.html')?'text/html; charset=utf-8':f.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",'X-Content-Type-Options':'nosniff'});return res.end(body);}
 if(req.method!=='POST'||!['/api/join','/api/ready','/api/start','/api/sync'].includes(path))return json(res,404,{error:'not found'});
 if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)return json(res,403,{error:'origin'});
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return json(res,415,{error:'content type'});
 let n=0,a=[];for await(const c of req){n+=c.length;if(n>2048)return json(res,413,{error:'size'});a.push(c);}const body=JSON.parse(Buffer.concat(a).toString('utf8')||'{}'),key=(req.headers.authorization||'').replace(/^Bearer /,'');
 if(path==='/api/join')return json(res,200,room.join());if(path==='/api/start'){if(key!==admin)return json(res,403,{error:'forbidden'});room.start();return json(res,200,{startAt:room.startAt});}
 if(path==='/api/ready')room.ready(key);else if(body.state||body.abandon===true)room.update(key,body.state,body.abandon===true);return json(res,200,room.view(key));
 }catch(e){json(res,400,{error:String(e.message).slice(0,100)});}});
const host=process.env.HOJA_HOST||'127.0.0.1',port=Number(process.env.PORT||8789);server.listen(port,host,()=>{console.log('TEST ONLY',room.game,'http://'+host+':'+port);console.log('Start after ready: curl -X POST -H "Content-Type: application/json" -H "Authorization: Bearer '+admin+'" -d "{}" http://127.0.0.1:'+port+'/api/start');});

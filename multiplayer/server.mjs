import {spectatorService} from './platform/spectator-service.mjs';import {localObservation} from './platform/observation.mjs';
import http from 'node:http';import {readFile} from 'node:fs/promises';import {resolve,dirname} from 'node:path';import {fileURLToPath} from 'node:url';import {randomBytes} from 'node:crypto';import {Room} from './room.mjs';
const root=dirname(fileURLToPath(import.meta.url)),room=new Room({capacity:Number(process.env.HOJA_CAPACITY||30)}),admin=randomBytes(24).toString('hex');
const assets=['images/party-page1/sky.webp','images/party-page1/ground.webp','images/party-page1/rockDown.webp','images/party-page1/rockUp.webp','images/core/portraits/hoja_02_surprised.webp'];
const allowed=new Map([['/','index.html'],['/client.mjs','client.mjs'],['/physics.mjs','physics.mjs'],['/ghost-buffer.mjs','ghost-buffer.mjs'],...assets.map(p=>['/assets/'+p,'../src/assets/'+p])]);
const respond=(res,status,body)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));};
const spectator=spectatorService({admin,observe:()=>[localObservation(room)]});
const server=http.createServer(async(req,res)=>{try{
 const path=new URL(req.url,'http://localhost').pathname;if(await spectator.handle(req,res,path))return;
 if(req.method==='GET'&&allowed.has(path)){const f=allowed.get(path),data=await readFile(resolve(root,f));res.writeHead(200,{'Content-Type':f.endsWith('.html')?'text/html; charset=utf-8':f.endsWith('.mjs')?'text/javascript; charset=utf-8':'image/webp','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'"});return res.end(data);}
 if(req.method!=='POST'||!['/api/join','/api/ready','/api/sync','/api/start'].includes(path))return respond(res,404,{error:'not found'});
 if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)return respond(res,403,{error:'origin'});
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return respond(res,415,{error:'content type'});
 let data='';for await(const chunk of req){data+=chunk;if(data.length>2048){return respond(res,413,{error:'size'});}}
 const body=JSON.parse(data||'{}'),key=(req.headers.authorization||'').replace(/^Bearer /,'');
 if(path==='/api/join')return respond(res,200,room.join());
 if(path==='/api/start'){if(key!==admin)return respond(res,403,{error:'forbidden'});room.start();return respond(res,200,{startAt:room.startAt});}
 if(path==='/api/ready'){room.ready(key);return respond(res,200,{});}
 if(body.abandon===true)room.abandon(key);else if(body.state)room.update(key,body.state);return respond(res,200,room.view(key,true));
 }catch(e){respond(res,400,{error:String(e.message).slice(0,100)});}});
const host=process.env.HOJA_HOST||'127.0.0.1',port=Number(process.env.PORT||8787);
server.listen(port,host,()=>{console.log('TEST ONLY http://'+host+':'+port);console.log('Start after all ready: curl -X POST -H "Content-Type: application/json" -H "Authorization: Bearer '+admin+'" -d "{}" http://127.0.0.1:'+port+'/api/start');});

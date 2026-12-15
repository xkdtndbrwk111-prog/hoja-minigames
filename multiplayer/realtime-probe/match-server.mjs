// Independent candidate server; no change to existing production/probe endpoints.
import http from 'node:http';import {randomBytes,timingSafeEqual} from 'node:crypto';import {readFile} from 'node:fs/promises';import {WebSocketServer} from 'ws';
import {MatchRoom} from '../platform/match-room.mjs';import {bubbleGame} from '../advanced/bubble-game.mjs';import {serveAsset} from '../advanced/assets-server.mjs';
import {createRosterEncoder,createFieldEncoder} from '../platform/match-wire.mjs';
const defaultClasses=[{id:'A',label:'1반',color:'#3779ca',numbers:Array.from({length:30},(_,i)=>i+1)},{id:'B',label:'2반',color:'#c94b4b',numbers:Array.from({length:30},(_,i)=>i+1)}];
const clientFiles=['platform/match-transport.mjs','platform/field-diagnostics.mjs','platform/match-wire.mjs','platform/match-scene.mjs','platform/landscape-game.mjs','platform/game-layout.mjs','platform/render-surface.mjs','platform/character-picker.mjs','platform/character-picker-model.mjs','platform/character-picker.css','platform/hud.css','platform/hud-model.mjs','platform/hud-renderer.mjs','platform/survival-hud-model.mjs','platform/survival-hud-renderer.mjs','advanced/bubble-adapter.mjs','advanced/bubble-input.mjs','advanced/bubble-keyboard.mjs','advanced/bubble-sprites.mjs','advanced/bubble-motion.mjs','advanced/bubble-effects.mjs','advanced/bubble-result.mjs','advanced/bubble-beams.mjs','advanced/bubble-audio.mjs','advanced/art-client.mjs','advanced/bubble-character-cards.mjs','advanced/bubble-match.css','realtime-probe/match-player.mjs','realtime-probe/match.css'];
const staticFiles=new Map(clientFiles.map(p=>['/multiplayer/'+p,'../'+p]));staticFiles.set('/','./match.html');staticFiles.set('/src/shared/bubble-rules.mjs','../../src/shared/bubble-rules.mjs');
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; connect-src 'self' ws: wss:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'"};
const json=(res,status,data)=>{res.writeHead(status,{...headers,'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
async function body(req){let n=0,parts=[];for await(const b of req){n+=b.length;if(n>4096)throw Error('body too large');parts.push(b);}return JSON.parse(Buffer.concat(parts).toString()||'{}');}
export function createMatchServer({classes=defaultClasses,game=bubbleGame(),capacity=150,host='127.0.0.1',port=0,snapshotHz=15,rosterCache=true,fieldDelta=true,rosterPatch=true,sharedProjection=true}={}){
 if(!Number.isFinite(snapshotHz)||snapshotHz<1||snapshotHz>30)throw Error('invalid snapshot rate');
 const room=new MatchRoom({classes,game,capacity}),admin=randomBytes(24).toString('hex'),peers=new Map(),wss=new WebSocketServer({noServer:true,maxPayload:4096,perMessageDeflate:false});
 let stopped=false,fault=null,clockTimer=null,pushTimer=null,pingTimer=null;
 const metrics={frames:0,bytes:0,stateFrames:0,stateBytes:0,ackFrames:0,ackBytes:0,slow:0,maxLagMs:0};
 const auth=req=>{const a=Buffer.from(req.headers.authorization??''),b=Buffer.from('Bearer '+admin);return a.length===b.length&&timingSafeEqual(a,b);};
 const server=http.createServer(async(req,res)=>{try{
  const path=new URL(req.url,'http://localhost').pathname;
  if(req.method==='GET'&&await serveAsset(path,res))return;
  if(req.method==='GET'&&staticFiles.has(path)){const file=staticFiles.get(path),data=await readFile(new URL(file,import.meta.url));res.writeHead(200,{...headers,'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8'});return res.end(data);}
  if(req.method!=='POST')return json(res,404,{error:'not found'});
  if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)return json(res,403,{error:'origin'});
  if(path==='/api/admin/invitations'){if(!auth(req))return json(res,403,{error:'forbidden'});return json(res,200,{sessionId:room.sessionId,classes:room.invitations()});}
  if(path==='/api/admin/prepare'){if(!auth(req))return json(res,403,{error:'forbidden'});if(fault)return json(res,503,{error:'match fault'});const b=await body(req);const v=room.prepare(performance.now(),b.delayMs);broadcast();return json(res,200,v);}
  if(path==='/api/admin/status'){if(!auth(req))return json(res,403,{error:'forbidden'});return json(res,200,{phase:room.phase,round:room.round,connected:peers.size,roster:room.roster(),lagMs:room.lag,fault});}
  if(path==='/api/invitation')return json(res,200,room.available((await body(req)).entryToken));
  if(path==='/api/join')return json(res,200,room.claim(await body(req)));
  if(path==='/api/self')return json(res,200,room.self(await body(req)));
  if(path==='/api/correct')return json(res,200,room.correct(await body(req)));
  if(path==='/api/admin/release'){if(!auth(req))return json(res,403,{error:'forbidden'});const b=await body(req),result=room.release(b),old=peers.get(b.id);if(old){peers.delete(b.id);old.ws.close(4003,'seat revoked');}return json(res,200,result);}
  return json(res,404,{error:'not found'});
 }catch(e){return json(res,400,{error:String(e.message).slice(0,100)});}});
 server.on('upgrade',(req,socket,head)=>{if(req.url!=='/match'||req.headers.origin!=='http://'+req.headers.host||wss.clients.size>=capacity+20){socket.destroy();return;}wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws));});
 function send(ws,m){if(ws.readyState!==1)return false;if(ws.bufferedAmount>262144){metrics.slow++;ws.close(1013,'slow connection');return false;}const payload=JSON.stringify(m),bytes=Buffer.byteLength(payload);ws.send(payload);metrics.frames++;metrics.bytes+=bytes;if(m.type==='state'){metrics.stateFrames++;metrics.stateBytes+=bytes;}if(m.type==='ack'){metrics.ackFrames++;metrics.ackBytes+=bytes;}return true;}
 function view(p,baseline=false,batch=null){const v=room.view(p.id,{after:baseline?Number.MAX_SAFE_INTEGER:p.after,fieldAfter:baseline?Number.MAX_SAFE_INTEGER:p.fieldAfter,batch,online:room.phase==='waiting'?(batch?(batch.online??=new Set(peers.keys())):new Set(peers.keys())):null});return v;}
 function cursor(p,v){p.after=v.eventSeq??0;p.fieldAfter=v.field?.eventSeq??0;p.round=v.round;}
 function sendView(p,type,extra={},baseline=false,batch=null){if(p.round!==room.round){p.after=0;p.fieldAfter=0;}const v=view(p,baseline,batch);let wire=p.encoder?p.encoder.encode(v,{baseline}):v;if(p.fieldEncoder)wire=p.fieldEncoder.encode(wire,{baseline});if(send(p.ws,{type,...extra,view:wire}))cursor(p,v);}
 function broadcast(){if(fault)return;const batch=sharedProjection?{}:null;for(const p of peers.values())sendView(p,'state',{},false,batch);}
 function fail(e){if(fault)return;fault=String(e?.message??e).slice(0,160);for(const p of peers.values())p.ws.close(1011,'match fault');}
 wss.on('connection',ws=>{let p=null,count=0,windowAt=performance.now();ws.alive=true;ws.on('pong',()=>ws.alive=true);ws.on('error',()=>{});const timeout=setTimeout(()=>{if(!p)ws.close(1008,'authenticate');},5000);
  ws.on('message',(buf,binary)=>{try{
   const now=performance.now();if(now-windowAt>=1000){windowAt=now;count=0;}if(binary||++count>60){ws.close(1008,'rate');return;}
   const m=JSON.parse(buf.toString());if(!m||typeof m!=='object'||Array.isArray(m)){ws.close(1008,'invalid message');return;}if(!p){
    if(m.type!=='hello'||m.version!==1||m.sessionId!==room.sessionId||fault){send(ws,{type:'fatal'});ws.close(1008);return;}
    let seat;try{seat=room.authenticate(m.playerToken);}catch{send(ws,{type:'fatal'});ws.close(1008);return;}
    const old=peers.get(seat.id);if(old)old.ws.close(4001,'replaced');p={ws,id:seat.id,after:0,fieldAfter:0,round:0,lastRequest:0,encoder:rosterCache&&m.rosterCache===true?createRosterEncoder({patch:rosterPatch&&m.rosterPatch===true}):null,fieldEncoder:fieldDelta&&m.fieldDelta===true?createFieldEncoder():null};peers.set(p.id,p);clearTimeout(timeout);room.advance(now);sendView(p,'welcome',{},true);return;
   }
   if(peers.get(p.id)!==p||fault){ws.close(1008);return;}
   if(!Number.isSafeInteger(m.requestId)||m.requestId<=p.lastRequest||!['choice','input'].includes(m.type)){ws.close(1008,'invalid request');return;}p.lastRequest=m.requestId;
   const accepted=m.type==='choice'?room.choose(p.id,{round:m.round,character:m.character},now):room.command(p.id,{round:m.round,seq:m.seq,action:m.action,angle:m.angle,slot:m.slot},now);
   sendView(p,'ack',{requestId:m.requestId,accepted});
  }catch(e){if(e instanceof SyntaxError){ws.close(1008,'invalid json');return;}if(p){fail(e);}else ws.close(1008);}});
  ws.on('close',()=>{clearTimeout(timeout);if(p&&peers.get(p.id)===p)peers.delete(p.id);});
 });
 const start=()=>new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,host,()=>{clockTimer=setInterval(()=>{if(!fault)try{room.advance(performance.now());metrics.maxLagMs=Math.max(metrics.maxLagMs,room.lag);}catch(e){fail(e);}},4);pushTimer=setInterval(()=>{try{broadcast();}catch(e){fail(e);}},1000/snapshotHz);pingTimer=setInterval(()=>{for(const ws of wss.clients){if(!ws.alive){ws.terminate();continue;}ws.alive=false;ws.ping();}},10000);resolve(server.address());});});
 const close=async()=>{if(stopped)return;stopped=true;clearInterval(clockTimer);clearInterval(pushTimer);clearInterval(pingTimer);for(const ws of wss.clients)ws.terminate();wss.close();if(server.listening)await new Promise(r=>server.close(r));};
 return {start,close,admin,room,metrics:()=>({...metrics,connected:peers.size,fault,phase:room.phase,round:room.round,lagMs:room.lag})};
}
if(process.argv[1]&&new URL(import.meta.url).pathname===process.argv[1]){const app=createMatchServer({host:process.env.HOJA_HOST||'127.0.0.1',port:Number(process.env.PORT||8791),game:bubbleGame({mode:process.env.HOJA_MODE||'class'})});const addr=await app.start();console.log('MATCH CANDIDATE http://'+addr.address+':'+addr.port);console.log('ADMIN '+app.admin);for(const c of app.room.invitations())console.log(c.classLabel+' http://'+addr.address+':'+addr.port+'/#entry='+c.entryToken);}

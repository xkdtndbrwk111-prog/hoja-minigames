// Isolated loopback reference host. Synthetic names only, no production credentials.
import http from 'node:http';import {readFile} from 'node:fs/promises';import {randomBytes,timingSafeEqual} from 'node:crypto';
import {MatchRoom} from '../platform/match-room.mjs';import {classroomGame} from '../platform/classroom-games.mjs';
const game=process.env.HOJA_GAME||'stairs',people=Number(process.env.HOJA_PEOPLE||2),port=Number(process.env.PORT||17980);
const rows=Array.from({length:people},(_,i)=>({number:i+1,name:'가상학생 '+(i+1)}));
const room=new MatchRoom({classes:[{id:'test',label:'시험 학급',color:'#3779ca',numbers:rows.map(p=>p.number),roster:rows}],capacity:people,game:classroomGame({game,people})});
const admin=randomBytes(24).toString('hex'),invite=room.invitations()[0].entryToken;
const files=new Set(['classroom-probe/index.html','classroom-probe/player.mjs','classroom-probe/adapters.mjs','classroom-probe/style.css','platform/match-scene.mjs','platform/landscape-game.mjs','platform/game-layout.mjs','platform/hud-model.mjs','platform/hud-renderer.mjs','platform/survival-hud-model.mjs','platform/survival-hud-renderer.mjs','platform/character-picker.mjs','platform/character-picker-model.mjs','platform/hud.css']);
const reply=(res,code,body)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body));};
const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://localhost'),path=u.pathname;
 if(req.method==='GET'&&path==='/api/config')return reply(res,200,{game});
 const file=path==='/'?'classroom-probe/index.html':path.slice(1);
 if(req.method==='GET'&&files.has(file)){const data=await readFile(new URL('../'+file,import.meta.url));res.writeHead(200,{'Content-Type':file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css; charset=utf-8':'text/javascript; charset=utf-8','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});return res.end(data);}
 if(req.method!=='POST'||!path.startsWith('/api/'))return reply(res,404,{error:'not found'});
 if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)return reply(res,403,{error:'origin'});
 if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return reply(res,415,{error:'content type'});
 let size=0,parts=[];for await(const x of req){size+=x.length;if(size>8192)return reply(res,413,{error:'body too large'});parts.push(x);}const b=JSON.parse(Buffer.concat(parts).toString('utf8')||'{}');
 const op=path.slice(5);room.advance(Date.now());
 if(op==='invitation')return reply(res,200,room.available(b.entryToken));
 if(op==='join')return reply(res,200,room.claim(b));
 if(op==='correct')return reply(res,200,room.correct(b));
 if(op==='start'){const k=(req.headers.authorization||'').replace(/^Bearer /,'');if(!/^[a-f0-9]{48}$/.test(k)||!timingSafeEqual(Buffer.from(k),Buffer.from(admin)))return reply(res,403,{error:'forbidden'});return reply(res,200,room.prepare(Date.now(),500));}
 const self=room.self(b);
 if(op==='self')return reply(res,200,self);
 if(op==='view')return reply(res,200,room.view(self.id));
 if(op==='input'){const accepted=room.command(self.id,b.input,Date.now());return reply(res,200,{accepted,view:room.view(self.id)});}
 return reply(res,404,{error:'not found'});
 }catch(e){return reply(res,400,{error:String(e.message).slice(0,100)});}});
const timer=setInterval(()=>room.advance(Date.now()),20);server.on('close',()=>clearInterval(timer));
server.listen(port,'127.0.0.1',()=>console.log('TEST ONLY '+game+' ENTRY '+invite+' ADMIN '+admin));

// Loopback-only candidate asset proxy. The Go host's root 503 remains unchanged.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url)),target=new URL(process.env.HOCKEY_HOST),port=Number(process.env.PORT||0);
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.webp':'image/webp','.mp3':'audio/mpeg','.ogg':'audio/ogg','.woff2':'font/woff2'};
function localPath(path){if(path==='/')return 'multiplayer/hockey-student/index.html';if(path.startsWith('/multiplayer/'))return path.slice(1);if(path.startsWith('/art/images/'))return 'src/assets/images/'+path.slice(12);if(path.startsWith('/art/audio/'))return 'src/assets/audio/'+path.slice(11);if(path==='/shared/audio-config.mjs')return 'src/shared/audio-config.mjs';if(path.startsWith('/src/shared/'))return path.slice(1);return null;}
const headers=req=>({...req.headers,host:target.host,origin:target.origin});
const server=http.createServer(async(req,res)=>{const path=new URL(req.url,'http://localhost').pathname;if(path.startsWith('/api/')){const q=http.request(target.origin+req.url,{method:req.method,headers:headers(req)},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)});q.on('error',()=>{res.writeHead(502);res.end()});req.pipe(q);return;}
 const name=localPath(path);if(!name||name.includes('..')){res.writeHead(404);res.end();return;}try{const body=await readFile(resolve(root,name));res.writeHead(200,{'Content-Type':mime[extname(name)]||'application/octet-stream','Cache-Control':'no-store'});res.end(body)}catch{res.writeHead(404);res.end()}});
server.on('upgrade',(req,socket,head)=>{const q=http.request(target.origin+req.url,{method:'GET',headers:headers(req)});q.on('upgrade',(r,up,upHead)=>{socket.write('HTTP/1.1 101 Switching Protocols\r\n'+Object.entries(r.headers).map(([k,v])=>k+': '+v+'\r\n').join('')+'\r\n');if(upHead.length)socket.write(upHead);if(head.length)up.write(head);up.pipe(socket);socket.pipe(up)});q.on('error',()=>socket.destroy());q.end()});
server.listen(port,'127.0.0.1',()=>console.log('HOCKEY_PROXY_READY '+server.address().port));

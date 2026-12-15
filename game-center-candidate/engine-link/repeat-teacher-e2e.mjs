// Loopback-only test: three independent native hosts, two real browser contexts.
// The proxy and coordinator are test fixtures, not deployed student/auth/ledger APIs.
import {spawn,spawnSync} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import http from 'node:http';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright-core');
const bin=process.env.HOCKEY_HOST_BIN;if(!bin)throw Error('set HOCKEY_HOST_BIN');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function poll(fn,label,ms=30000){const end=Date.now()+ms;while(Date.now()<end){const v=await fn();if(v)return v;await sleep(50)}throw Error('timeout '+label)}
const dir=await mkdtemp(join(tmpdir(),'hoja-repeat-teacher-')),hosts=[],sockets=new Set(),errors=[];
let browser,proxy;
const attempts=[new Set(),new Set()];let current=0,offered=false,charges=0,lostReplies=0;
const journalDir=join(dir,'ledger');
const journalURL=new URL('../fixture-journal.mjs',import.meta.url).href;
// Each command opens the journal in a fresh process. spawnSync serializes this test's single writer.
function ledger(op,data={}){
 const code='import {openFixtureJournal} from '+JSON.stringify(journalURL)+';const [dir,op,payload]=process.argv.slice(1);const j=openFixtureJournal(dir,{a:50,b:50});const d=JSON.parse(payload);const value=op==="snapshot"?j.snapshot():op==="charge"?j.charge(d):op==="finalize"?j.finalize(d):null;console.log(JSON.stringify(value));';
 const child=spawnSync(process.execPath,['--input-type=module','-e',code,journalDir,op,JSON.stringify(data)],{encoding:'utf8',timeout:5000});
 assert.equal(child.status,0,child.stderr||String(child.error||''));return JSON.parse(child.stdout);
}
const seat=i=>i?'b':'a',balances=()=>{const s=ledger('snapshot');return [s.balances.a,s.balances.b]};
const tx=(r,i)=>({txId:r.id+'-'+seat(i),matchId:r.sessionId,seat:seat(i),price:r.mode==='friends'?5:0});
const final=(r,i)=>ledger('finalize',{txId:tx(r,i).txId,matchId:r.sessionId,evidence:{kind:'normal',evidenceId:'result-'+r.id}});

const rooms=[{id:'free-1',mode:'friends'},{id:'free-2',mode:'friends'},{id:'teacher-1',mode:'teacher',offerId:'offer-1'}].map(r=>({...r,game:'bubble',seats:[{},{}],starts:0,acked:false}));
const publicRoom=r=>r?{id:r.id,game:r.game,mode:r.mode,...(r.offerId?{offerId:r.offerId}:{})}:null;
async function post(r,path,data={},auth=false){const res=await fetch(r.base+'/api/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+r.admin}:{})},body:JSON.stringify(data),signal:AbortSignal.timeout(6000)});const j=await res.json();if(!res.ok)throw Error(path+' '+JSON.stringify(j));return j}
async function start(r){const rd=join(dir,r.id);const p=spawn(bin,['serve'],{env:{...process.env,HOJA_HOST_GAME:'puzzle-bubble',HOJA_HOST_SEATS:'2',HOJA_RESULT_DIR:rd,HOJA_STUDENT_BIND:'',HOJA_POOL_CONFIG:'',HOJA_CONTROL_CONFIG:''},stdio:['ignore','pipe','pipe']});hosts.push(p);let out='',err='';p.stdout.on('data',d=>out+=d);p.stderr.on('data',d=>err+=d);
 const m=await poll(()=>{if(p.exitCode!==null)throw Error(err);return out.match(/GO_HOST_READY ([^ ]+) ([a-f0-9]+)\n/)},'host '+r.id);
 r.address=m[1];r.base='http://'+m[1];r.admin=m[2];
 let inv=await post(r,'admin/invitations',{},true);await post(r,'admin/setup',{sessionId:inv.sessionId,gameId:'puzzle-bubble',mode:'individual',durationMs:10000,expected:2,classes:[{label:'가상 5학년 2반',capacity:2}]},true);inv=await post(r,'admin/invitations',{},true);r.sessionId=inv.sessionId;r.entryToken=inv.classes[0].entryToken;
}
function track(s){sockets.add(s);s.once('close',()=>sockets.delete(s))}
async function fixture(i,kind,d){
 if(kind==='config')return {fixture:true,game:'bubble',seat:i,recoverMs:2000};
 if(kind==='lobby')return {room:publicRoom(rooms[current]),offer:offered&&current<3?{id:'offer-1',game:'bubble'}:null};
 let r,s;
 if(kind==='admit'){r=rooms[current];assert.ok(r&&r.id===d.roomId&&d.game==='bubble');s=r.seats[i];assert.ok(!s.attempt&&!attempts[i].has(d.attemptId));attempts[i].add(d.attemptId);s.attempt=d.attemptId;s.admission=await post(r,'join',{entryToken:r.entryToken,number:i+1,name:i?'가상나':'가상가'});assert.equal(s.admission.sessionId,r.sessionId);return s.admission}
 r=rooms.find(x=>x.seats[i].attempt===d.attemptId);assert.ok(r,'unknown attempt');s=r.seats[i];
 if(kind==='ready'){
  assert.ok(s.admission&&!s.ready);assert.ok(['HOJA','SUMAKSAE','NAHANSANG','random'].includes(d.choice));s.ready=true;
  if(r.seats.every(x=>x.ready)&&!r.charged){for(let j=0;j<2;j++){const t=tx(r,j);assert.deepEqual(ledger('charge',t),ledger('charge',t));if(t.price)charges++}r.charged=true;}
  await poll(()=>r.charged,'ready '+r.id);return {grantId:'grant-'+r.id+'-'+i,matchId:r.sessionId,balance:balances()[i],startMs:15000,warningMs:240000};
 }
 assert.equal(d.matchId,r.sessionId);
 if(kind==='armed'){s.armed=true;if(r.seats.every(x=>x.armed)&&!r.prepare){r.starts++;r.prepare=post(r,'admin/prepare',{delayMs:600},true)}await poll(()=>!!r.prepare,'armed '+r.id);await r.prepare;return {ok:true}}
 if(kind==='status'){const rows=(await post(r,'admin/results',{},true)).results;const found=rows.find(x=>x.sessionId===r.sessionId);if(!found)return {hostDead:false,result:null};assert.equal(found.gameId,'puzzle-bubble');assert.ok(found.digest&&found.resultId);r.result=found;return {hostDead:false,result:{matchId:r.sessionId,reason:'normal'}}}
 if(kind==='settle'){
  if(s.receipt)return s.receipt;
  if(!r.result)return {pending:true};
  assert.equal(d.reason,'normal');
  const durable=final(r,i);assert.equal(durable.status,'settled');
  // The first reply for each seat/round is intentionally lost after the commit.
  if(!s.firstReceipt){s.firstReceipt=durable;lostReplies++;return {pending:true}}
  assert.deepEqual(durable,s.firstReceipt);
  s.receipt={receiptId:r.result.resultId,status:r.mode==='teacher'?'free':'settled',balance:durable.balance};
  if(r.seats.every(x=>x.receipt)&&!r.ackPromise){r.ackPromise=(async()=>{await post(r,'admin/results/ack',{resultId:r.result.resultId,digest:r.result.digest},true);const rows=(await post(r,'admin/results',{},true)).results;assert.ok(rows.find(x=>x.resultId===r.result.resultId).acked);r.acked=true;assert.equal(rooms[current],r);current++})()}
  if(r.ackPromise)await r.ackPromise;return s.receipt;
 }
 throw Error('bad fixture route '+kind);
}
try{
 for(const r of rooms)await start(r);
 assert.equal(new Set(rooms.map(r=>r.sessionId)).size,3);
 // Test-only same-origin proxy, fixed allowlist of three loopback hosts. No admin API exposed.
 proxy=http.createServer((req,res)=>{if(!['GET','HEAD'].includes(req.method)||!(req.url==='/shared/audio-config.mjs'||['/multiplayer/','/art/','/src/shared/'].some(prefix=>req.url.startsWith(prefix)))){res.writeHead(404);res.end();return}const target=rooms[0];const up=http.request(target.base+req.url,{method:req.method,headers:{...req.headers,host:target.address}},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)});up.on('error',()=>{res.destroy()});req.pipe(up)});
 proxy.on('connection',track);
 proxy.on('upgrade',(req,socket,head)=>{const u=new URL(req.url,'http://127.0.0.1');const r=rooms.find(x=>x.id===u.searchParams.get('room'));if(u.pathname!=='/match'||!r){socket.destroy();return}
  const up=http.request(r.base+'/match',{headers:{...req.headers,host:r.address,origin:r.base}});up.on('upgrade',(response,remote,first)=>{track(remote);let h='HTTP/1.1 101 Switching Protocols\r\n';for(let i=0;i<response.rawHeaders.length;i+=2)h+=response.rawHeaders[i]+': '+response.rawHeaders[i+1]+'\r\n';socket.write(h+'\r\n');if(first.length)socket.write(first);if(head.length)remote.write(head);socket.pipe(remote);remote.pipe(socket);socket.on('error',()=>remote.destroy());remote.on('error',()=>socket.destroy());socket.on('close',()=>remote.destroy());remote.on('close',()=>socket.destroy())});up.on('response',()=>socket.destroy());up.on('error',()=>socket.destroy());up.end();
 });
 await new Promise(r=>proxy.listen(0,'127.0.0.1',r));const addr='127.0.0.1:'+proxy.address().port,base='http://'+addr;
 const files={'review-v05.html':'./review-v05.html','review-v05.mjs':'./review-v05.mjs','center-v05.css':'./center-v05.css','engine-v05.css':'./engine-v05.css','launch-driver.mjs':'../launch-driver.mjs','launch-contract.mjs':'../launch-contract.mjs'};
 const src=Object.fromEntries(await Promise.all(Object.entries(files).map(async([k,p])=>[k,await readFile(new URL(p,import.meta.url),'utf8')])));
 browser=await chromium.launch({headless:true,args:['--no-sandbox']});const pages=[];
 for(let i=0;i<2;i++){const ctx=await browser.newContext({viewport:{width:1024,height:768}});const p=await ctx.newPage();pages.push(p);p.on('pageerror',e=>{errors.push(e.message);console.error('PAGE',e.message)});p.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico')){const msg='HTTP '+r.status()+' '+new URL(r.url()).pathname;errors.push(msg);console.error(msg)}});p.on('console',m=>{if(m.type()==='error')console.error('BROWSER',m.text().slice(0,200))});
  await p.route(base+'/__gc/**',async route=>{const kind=new URL(route.request().url()).pathname.split('/').at(-1);
   if(Object.hasOwn(src,kind))return route.fulfill({status:200,contentType:kind.endsWith('.html')?'text/html':kind.endsWith('.css')?'text/css':'text/javascript',body:src[kind],headers:{'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ws://"+addr+"; media-src 'self' data: blob:"}});
   try{return route.fulfill({json:await fixture(i,kind,route.request().method()==='POST'?route.request().postDataJSON():{})})}catch(e){errors.push('FIXTURE '+e.message);return route.fulfill({status:400,json:{error:e.message}})}
  });await p.goto(base+'/__gc/review-v05.html');
 }
 async function enterFree(){for(const p of pages){await p.locator('[data-game=bubble]:enabled').waitFor().catch(async e=>{console.error('CENTER_STATE',await p.evaluate(()=>({phase:document.body.dataset.phase,error:document.getElementById('error')?.textContent,card:document.querySelector('[data-game=bubble]')?.outerHTML.slice(0,250)})));throw e});await p.locator('[data-game=bubble]').click();await p.locator('#roomList .room-row').click();await p.locator('#joinRoom').click()}}
 async function pickReady(){for(let i=0;i<2;i++){const p=pages[i];await p.waitForSelector('[data-character=HOJA]');await p.click('[data-character='+(i?'SUMAKSAE':'HOJA')+']');await poll(()=>p.locator('.picker-status').textContent().then(s=>s.includes('현재 선택:')&&!s.includes('랜덤')),'picker ACK')};await Promise.all(pages.map(p=>p.locator('#ready').click()));for(const p of pages)await poll(()=>p.evaluate(()=>document.body.dataset.phase==='playing'),'playing')}
 async function result(){for(const p of pages)await poll(()=>p.evaluate(()=>document.body.dataset.phase==='result'),'result',25000)}
 async function back(){for(const p of pages){await p.locator('#return').click();await poll(()=>p.evaluate(()=>document.body.dataset.phase==='center'),'return');assert.equal(await p.locator('.hoja-game-viewport').count(),0)}}
 await enterFree();assert.deepEqual(balances(),[50,50]);await pickReady();assert.deepEqual(balances(),[45,45]);await result();await back();
 await enterFree();assert.deepEqual(balances(),[45,45]);await pickReady();assert.deepEqual(balances(),[40,40]);
 // Offer during second paid match. No forced early cancellation/refund policy assumed.
 offered=true;await poll(()=>rooms[1].acked,'second durable settlement',25000);
 for(const p of pages){await poll(()=>p.evaluate(()=>document.body.dataset.phase==='preparing'&&document.getElementById('gameName').textContent.includes('선생님')),'automatic teacher lobby',15000);assert.equal(await p.locator('.hoja-game-viewport').count(),0)}
 assert.deepEqual(balances(),[40,40]);await pickReady();assert.deepEqual(balances(),[40,40]);await result();
 for(const p of pages)assert.equal(await p.locator('#receipt').textContent(),'무료 경기 완료');
 await back();assert.equal(current,3);assert.equal(charges,4);assert.equal(lostReplies,6);const disk=ledger('snapshot');assert.equal(Object.keys(disk.transactions).length,6);assert.ok(Object.values(disk.transactions).every(t=>t.status==='settled'&&t.receipt));assert.deepEqual(balances(),[40,40]);assert.ok(rooms.every(r=>r.acked&&r.starts===1));assert.deepEqual(attempts.map(x=>x.size),[3,3]);assert.equal(new Set(rooms.map(r=>r.result.resultId)).size,3);assert.ok(!errors.length,errors.join('\n'));
 console.log('GAME_CENTER_DURABLE_ENGINE_PASS: 3 hosts, 2 browsers, 4 paid debits, 2 zero-price records, 6 lost receipt replies, process reopen, 3 durable ACKs, return');
}finally{await browser?.close();for(const s of sockets)s.destroy();if(proxy)await new Promise(r=>proxy.close(r));for(const h of hosts)if(h.exitCode===null&&h.signalCode===null){const stopped=new Promise(r=>h.once('exit',r));h.kill();await stopped}await rm(dir,{recursive:true,force:true})}

import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const game=spawn(process.execPath,['multiplayer/server.mjs'],{env:{...process.env,PORT:'17887',HOJA_HOST:'127.0.0.1'},stdio:'ignore'});
const driver=spawn('chromedriver',['--port=19515','--allowed-ips=127.0.0.1'],{stdio:'ignore'});
let session;
async function api(path,method='GET',body){const res=await fetch('http://127.0.0.1:19515'+path,{method,headers:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});const j=await res.json();if(!res.ok||j.value?.error)throw Error(JSON.stringify(j.value));return j.value;}
async function until(fn){for(let i=0;i<100;i++){try{if(await fn())return;}catch{}await wait(100);}throw Error('timeout');}
const cmd=(p,b)=>api('/session/'+session+p,'POST',b);
const exec=script=>cmd('/execute/sync',{script,args:[]});
try{
 await until(async()=> (await fetch('http://127.0.0.1:17887/')).ok);
 await until(async()=> (await api('/status')).ready);
 session=(await api('/session','POST',{capabilities:{alwaysMatch:{browserName:'chrome','goog:chromeOptions':{args:['--headless=new','--no-sandbox','--disable-dev-shm-usage','--window-size=1600,1000']}}}})).sessionId;
 await cmd('/url',{url:'http://127.0.0.1:17887/'});
 for(const [width,height,dpr] of [[1920,1080,1],[1024,768,2],[844,390,2],[390,844,2],[768,1024,2],[320,180,1]]){
  await cmd('/goog/cdp/execute',{cmd:'Emulation.setDeviceMetricsOverride',params:{width,height,deviceScaleFactor:dpr,mobile:false}});
  await until(async()=>await exec('const c=document.querySelector("canvas"),r=c.getBoundingClientRect();return Math.abs(c.width-r.width*Math.min(2,devicePixelRatio))<=1&&Math.abs(c.height-r.height*Math.min(2,devicePixelRatio))<=1;'));
  const bounds=await exec('const c=document.querySelector("canvas"),r=c.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,innerWidth,innerHeight,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight,pixel:[...c.getContext("2d").getImageData(2,2,1,1).data]};');
  assert.ok(bounds.left>=0&&bounds.right<=width+1&&bounds.top>=0&&bounds.bottom<=height+1&&bounds.width>100&&bounds.height>40,JSON.stringify(bounds));
  assert.ok(bounds.scrollWidth<=width+1&&bounds.scrollHeight<=height+1,JSON.stringify(bounds));assert.equal(bounds.pixel[3],255);
  console.log('PASS viewport',width,height,dpr,bounds.width,bounds.height);
 }
}finally{if(session)await api('/session/'+session,'DELETE').catch(()=>{});driver.kill();game.kill();}

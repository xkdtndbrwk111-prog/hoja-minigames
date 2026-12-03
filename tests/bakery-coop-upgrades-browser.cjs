const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),{chromium}=require('playwright');
let html=fs.readFileSync('index.html','utf8');
const anchor='  syncMode();\n  tournamentInit();';
assert.ok(html.includes(anchor),'bootstrap marker missing');
html=html.replace(anchor,anchor+`
  window.__bakeryUpgradeTest={
    start(mode){if(SH.on)leaveShop();shopStage=mode;enterShop();SH.phase='day';SH.time=0;},
    three(){
      // The offer is always rendered, but its purchase hitbox is disabled until funded.
      SH.money=20000;
      SH.co.bags=Array.from({length:3},(_,i)=>({t:{id:1000+i,face:'HOJA'},due:1000+500*i,paid:2000+500*i,change:1000,opts:[500,1000,1500],shake:0}));
      shDraw(performance.now(),0);
      const answers=SH.hits.filter(h=>/^o100[0-2]_/.test(h.key));
      const upgrade=SH.hits.find(h=>h.key.startsWith('coUpgrade-'));
      const all=SH.hits;
      return {answers,upgrade,all,meta:{money:SH.money,earned:SH.earned,offer:SH.co.offer?.id,slots:SH.co.bags.length}};
    },
    geometry(){
      const r=shCanvas.getBoundingClientRect(),screen=$('shopScreen').getBoundingClientRect();
      const dpr=Math.min(window.devicePixelRatio||1,1.5,1600/Math.max(1,screen.width));
      const h=SH.hits.find(h=>h.key.startsWith('coUpgrade-'));
      return {width:shCanvas.width,height:shCanvas.height,expectedWidth:Math.round(screen.width*dpr),expectedHeight:Math.round(screen.height*dpr),cssWidth:r.width,cssHeight:r.height,screenHeight:screen.height,worldHeight:SH.H,offer:h?{x:r.left+(h.x+h.w/2)/SH.W*r.width,y:r.top+(h.y+h.h/2)/SH.H*r.height,bitmapBottom:(h.y+h.h)*shCanvas.width/SH.W}:null,money:SH.money,bought:SH.co.bought,price:SH.co.offer?shCoPrice(SH.co.offer):null,earned:SH.earned};
    },
    buy(){
      SH.money=20000;SH.earned=35000;
      const offer=SH.co.offer,slot=SH.co.offerSlot,before=SH.money,earned=SH.earned;
      shCoBuy(offer.id,slot);const pending=SH.money;
      shCoBuy(offer.id,slot);
      const out={offer:offer.id,price:shCoPrice(offer),before,pending,after:SH.money,earnedBefore:earned,earnedAfter:SH.earned,bought:SH.co.bought,changed:!!SH.co.up[offer.id]};
      shDraw(performance.now(),0);return out;
    }
  };`);
const server=http.createServer((q,r)=>{if(q.url.startsWith('/sw.js')){r.statusCode=404;return r.end()}r.setHeader('Content-Type','text/html; charset=utf-8');r.end(html)});
(async()=>{
 let browser;await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 try{
  browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:1920,height:1080}});
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:')?route.continue():route.abort());
  await page.goto('http://127.0.0.1:'+server.address().port+'/?mode=board#debug');
  await page.waitForFunction(()=>window.__bakeryUpgradeTest);
  await page.evaluate(()=>window.__bakeryUpgradeTest.start('co4'));
  for(const [width,height] of [[1920,1080],[1366,768],[1024,768],[1280,720]]){
    await page.setViewportSize({width,height});
    const state=await page.evaluate(()=>window.__bakeryUpgradeTest.three());
    assert.equal(state.answers.length,9,JSON.stringify({width,height,issue:'must keep all nine cashier answer buttons',state}));
    assert.ok(state.upgrade,JSON.stringify({width,height,issue:'offer must be visible and purchasable from start'}));
    const bottom=Math.max(...state.answers.map(h=>h.y+h.h));
    assert.ok(bottom+8<state.upgrade.y-8,JSON.stringify({width,height,issue:'upgrade must not cover cashier answers',bottom,offer:state.upgrade}));
    assert.ok(state.upgrade.x>1400&&state.upgrade.y>500,JSON.stringify(state.upgrade));
    assert.equal(state.meta.slots,3);
    console.log('PASS 3 complete cashier cards and 9 answer buttons remain unobscured with rotating upgrade offer',width,height);
  }
  const purchase=await page.evaluate(()=>window.__bakeryUpgradeTest.buy());
  assert.equal(purchase.before,purchase.pending,'first touch only arms confirmation');
  assert.equal(purchase.after,purchase.before-purchase.price,'second touch deducts exact cost');
  assert.equal(purchase.earnedAfter,purchase.earnedBefore,'upgrade spending cannot alter team cumulative sales/star score');
  assert.ok(purchase.bought&&purchase.changed);
  console.log('PASS cooperative team-money spending preserves earned and upgrades apply immediately',JSON.stringify(purchase));
  await page.evaluate(()=>window.__bakeryUpgradeTest.start('co2'));
  const two=await page.evaluate(()=>window.__bakeryUpgradeTest.three());
  assert.equal(two.answers.length,9);assert.ok(two.upgrade,'two-player cooperation gets identical cashier upgrade offer');
  console.log('PASS 2P cooperation has the same 9 calculation choices and upgrade footer');
  // Same-width, height-only transitions reproduce the refund-ready bar being removed.
  for(const mode of ['co2','co4']){
    await page.setViewportSize({width:1366,height:768});
    await page.evaluate(mode=>{document.body.classList.add('hoja-refund-ready');window.__bakeryUpgradeTest.start(mode)},mode);
    const matches=()=>{const s=window.__bakeryUpgradeTest.geometry();return s.width===s.expectedWidth&&s.height===s.expectedHeight&&Math.abs(s.cssHeight-s.screenHeight)<1};
    await page.waitForFunction(matches);
    const short=await page.evaluate(()=>window.__bakeryUpgradeTest.geometry());
    await page.evaluate(()=>document.body.classList.remove('hoja-refund-ready'));
    await page.waitForFunction(()=>{const s=window.__bakeryUpgradeTest.geometry();return s.screenHeight===innerHeight});
    await page.waitForFunction(matches);
    await page.evaluate(()=>window.__bakeryUpgradeTest.three());
    const full=await page.evaluate(()=>window.__bakeryUpgradeTest.geometry());
    assert.equal(full.width,short.width,'must exercise height-only resize');
    assert.ok(full.height>short.height,'backing canvas must expand with the screen');
    assert.ok(full.offer&&full.offer.bitmapBottom<=full.height&&full.offer.y<768,'entire upgrade hitbox must fit the backing bitmap');
    assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.id,full.offer),'shCanvas');
    await page.mouse.click(full.offer.x,full.offer.y);
    await page.waitForTimeout(120);
    await page.mouse.click(full.offer.x,full.offer.y);
    const paid=await page.evaluate(()=>window.__bakeryUpgradeTest.geometry());
    assert.equal(paid.money,full.money-full.price,'real pointer purchase deducts exact cost after height change');
    assert.equal(paid.earned,full.earned);assert.ok(paid.bought);
    await page.setViewportSize({width:1366,height:700});
    await page.waitForFunction(()=>window.__bakeryUpgradeTest.geometry().screenHeight===700);
    await page.waitForFunction(matches);
    console.log('PASS height-only expansion and contraction, visible offer and actual purchase',mode);
  }
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});

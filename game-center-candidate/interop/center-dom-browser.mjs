import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE);
const [base]=process.argv.slice(2);
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});const contexts=[],errors=[];
async function open(path){const c=await browser.newContext({ignoreHTTPSErrors:true,viewport:{width:1024,height:768}});contexts.push(c);const p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base+path);return p}
try{
 const a=await open('/__test/a'),b=await open('/__test/b'),anon=await open('/__test/anonymous');
 await a.locator('body[data-phase=center]').waitFor();await b.locator('body[data-phase=center]').waitFor();
 assert.ok((await a.locator('#who').textContent()).startsWith('7번'));assert.ok((await b.locator('#who').textContent()).startsWith('12번'));
 assert.equal(await a.locator('#cards [data-game]:visible').count(),1);await a.locator('[data-game=bubble]').click();
 await a.locator('#createRoom:enabled').click();await a.locator('#readyRoom:visible').waitFor();assert.ok((await a.locator('#members').textContent()).includes('7번'));
 await b.locator('[data-game=bubble]').click();await b.locator('#roomList button').filter({hasText:'1/2'}).click();assert.equal(await b.locator('#members .room-row').count(),0);
 await b.locator('#joinRoom:enabled').click();await b.locator('#readyRoom:visible').waitFor();assert.equal(await b.locator('#members .room-row').count(),2);
 await a.locator('#refreshRooms:enabled').click();await a.locator('#members .room-row').nth(1).waitFor();
 await a.locator('#readyRoom').click();await a.locator('#readyRoom[aria-pressed=true]').waitFor();
 await b.locator('#refreshRooms:enabled').click();await b.locator('#readyRoom').click();await b.locator('#readyRoom[aria-pressed=true]').waitFor();
 assert.equal(await b.locator('#balance').textContent(),'40 코인');assert.equal(await b.locator('#matchPanel').isVisible(),false);
 await b.locator('#leaveRoom').click();await b.locator('#createRoom:enabled').waitFor();assert.equal(await b.locator('#members .room-row').count(),0);
 await a.locator('#refreshRooms:enabled').click();await a.locator('#leaveRoom').click();await a.locator('#createRoom:enabled').waitFor();
 await anon.locator('#closedScreen:visible').waitFor();assert.equal(await anon.locator('#workspace').isVisible(),false);
 assert.deepEqual(errors,[]);console.log('REAL_CENTER_DOM_PASS: original shell, two cookie identities, private room roster, create/join/ready/leave, no debit or launch, closed anonymous');
}finally{for(const c of contexts)await c.close();await browser.close()}

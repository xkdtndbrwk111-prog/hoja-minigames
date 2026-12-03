const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
test('no menu parallax images, canvas, sensor permission or redraw timer remain',()=>{
 const js=read('src/js/menu-background.js'),html=read('src/index.template.html'),css=read('src/css/style.css'),built=read('index.html');
 for(const s of [js,html,css,built])assert.doesNotMatch(s,/MENU_SCENES|menuBg|tiltButton|mbTick|mbStart|assets\/images\/menu-background\//);
 assert.doesNotMatch(js,/deviceorientation|setInterval\(/);
 assert.equal(fs.existsSync(path.join(__dirname,'../src/assets/images/menu-background')),false);
});
test('menu mascots, games and portrait alignment remain',()=>{
 const js=read('src/js/menu-background.js'),html=read('src/index.template.html');
 assert.match(js,/function seatPortrait\(/);assert.match(js,/function seatMascots\(/);
 assert.match(html,/class="menu-mascot left"/);assert.match(html,/class="menu-mascot right"/);
 assert.match(html,/id="openHockey"/);assert.match(html,/id="openHall"/);
});

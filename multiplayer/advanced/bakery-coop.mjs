// Original co-op shop, role-separated command candidate. Visual and audio hooks suppressed.
import {rng} from '../physics.mjs';
export function createBakery(people=4,seed=1){
 if(![2,4].includes(people))throw Error('people');
 const Math=Object.create(globalThis.Math);Math.random=rng(seed);
 const noop=()=>{},sfx=noop,cheer=noop,setBgmTempo=noop,shFloat=noop,shSpark=noop,shSay=noop,shWon=String,SH_SP_FULL=5;
 const SH={people,mode:people===2?'co2':'co4',phase:'day',seq:0,time:0,W:1920,H:1080,TZ:367,money:0,earned:0,shops:[],co:{raw:[],cooked:[],bags:[],prep:[0,0,0],packing:null,targets:people===2?[10000,20000,32000]:[10000,22000,38000],up:{},bag:[],offer:null,offerSlot:0,lastOffer:null,bought:false,confirm:null}};
 const SH_CO_UP=[
    {id:'molds',name:'틀 +1',cost:3000},
    {id:'fire',name:'센 불',cost:2500},
    {id:'patience',name:'친절 교육',cost:2000},
    {id:'tray',name:'완성대 +2',cost:1800},
    {id:'gold',name:'황금 손맛',cost:2200},
    {id:'burn',name:'약한 불',cost:1500},
  ];
  const shCoLevel=id=>SH.co&&SH.co.up&&SH.co.up[id]?1:0;
  function shCoPrice(u){return SH.people===2?Math.round(u.cost*.8/100)*100:u.cost;}
  function shCoOfferNext(){
    const c=SH.co;
    if(!c)return;
    const pool=SH_CO_UP.filter(u=>!c.up[u.id]);
    if(!pool.length){c.offer=null;c.confirm=null;return;}
    if(!c.bag.length){
      c.bag=pool.map(u=>u.id);
      for(let i=c.bag.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[c.bag[i],c.bag[j]]=[c.bag[j],c.bag[i]];}
      // A new bag cannot repeat the last offer when another is available.
      if(c.bag.length>1&&c.bag[c.bag.length-1]===c.lastOffer){
        [c.bag[c.bag.length-1],c.bag[0]]=[c.bag[0],c.bag[c.bag.length-1]];
      }
    }
    let id=c.bag.pop();
    while(c.up[id]&&c.bag.length)id=c.bag.pop();
    const offer=SH_CO_UP.find(u=>u.id===id&&!c.up[u.id])||pool[0];
    c.offer=offer;c.lastOffer=offer.id;c.bought=false;c.confirm=null;
  }
  function shCoOfferTick(){
    const c=SH.co;if(!c)return;
    const slot=Math.min(11,Math.floor(SH.time/10));
    if(slot===c.offerSlot)return;
    c.offerSlot=slot;shCoOfferNext();
  }
  function shCoBuy(id,slot){
    const c=SH.co;if(!c||SH.phase!=='day'||slot!==c.offerSlot||!c.offer||c.offer.id!==id||c.bought)return;
    const price=shCoPrice(c.offer);
    if(SH.money<price){sfx('soft',.7);return;}
    // Two consecutive taps on the same offered item, within two game seconds.
    // A new 10-second offer slot always clears this confirmation.
    if(!c.confirm||c.confirm.id!==id||c.confirm.slot!==slot||c.confirm.until<SH.time){
      c.confirm={id,slot,until:SH.time+2};sfx('menu',.6);return;
    }
    c.confirm=null;c.bought=true;c.up[id]=1;SH.money-=price;
    if(id==='molds')SH.shops[0].molds.push({state:0,t:0,fill:0,q1:2,shake:0,flip:0});
    if(id==='patience')for(const t of SH.shops[0].tickets)if(!t.done){t.patience*=1.2;t.maxP*=1.2;}
    sfx('coin',.85);sfx('item',.65,1.2);
    shFloat(SH.W*.87,SH.H-135,c.offer.name+' 적용!','#167a40',32,1.1);
  }
  
 const SH_COOK=3.2,SH_BURN=3,SH_GOLD=1,SH_TRAY=6,SH_CUT=1.05,SH_CO_TRAY=8,SH_RUSH_AT=5,SH_RUSH_TIME=10,SH_FAST=.55,SH_FAST_PAY=150;
  // Customers have habits. They arrive a few at a time over the five days, so each day adds one new thing to learn.
  const SH_KIND={
    CHILJIDO_ELDER:{wait:1.5,tip:.5,tag:'느긋해요'},
    HOJA:{wait:.7,tip:2.5,tag:'급해요 · 팁 듬뿍'},
    NAHANSANG:{wait:1,tip:1,tag:'많이 사요',bulk:true},
    SUMAKSAE:{wait:1,tip:1.5,tag:'노릇노릇만',minQ:2},
    BANGASAYUSANG:{wait:1.2,tip:1,tag:'주문이 바뀌어요',changes:true},
    MURYEONG_KING:{wait:1.1,tip:1,tag:'황금이면 +300원',goldFan:true},
    GWANGGAETO_KING:{wait:1.3,tip:1.5,tag:'단체 손님',group:true}
  };
  const SH_KIND_DAYS=['CHILJIDO_ELDER','HOJA','NAHANSANG','SUMAKSAE','BANGASAYUSANG','MURYEONG_KING','GWANGGAETO_KING'];
  
 function shCookTime(){return SH_COOK*Math.pow(.85,SH.mode==='solo'?SH.up.fire:shCoLevel('fire'));}
  function shPrice(){return 500+(SH.mode==='solo'?SH.up.price*100:0);}
  function shPatienceMul(){return SH.mode==='solo'?1+SH.up.patience*.25:1+shCoLevel('patience')*.2;}
  function shGold(){return SH_GOLD+(SH.mode==='solo'?SH.up.gold*.5:shCoLevel('gold')*.5);}
  function shBurn(){return SH_BURN+(SH.mode==='solo'?SH.up.burn*.5:shCoLevel('burn')*.5);}
  // Upgrades are for the five-day game; a race starts everyone level.
  function shSpLevel(){return SH.mode==='solo'?SH.up.special:0;}
  
 function shMakeShop(x,w,nMolds,slots,color,label){
    const molds=[];for(let i=0;i<nMolds;i++)molds.push({state:0,t:0,fill:0,q1:2,shake:0,flip:0});
    return {x,w,molds,slots,color,label,tray:[],tickets:[],selected:0,earned:0,served:0,lost:0,combo:0,spawnT:1,id:SH.seq++,face:0,rush:0,sp:0,fx:null,royal:0,who:0,specials:0};
  }
  
 function shDayInfo(){
    if(SH.mode==='solo')return SH_DAYS[SH.day];
    if(SH.mode==='versus')return {fills:3,gap:2.4,max:3};
    return {fills:3,gap:{2:4.2,4:2.6}[SH.people],max:3};
  }
  
 function shSpawn(s){
    const free=[];for(let i=0;i<s.slots;i++)if(!s.tickets.some(t=>t.slot===i))free.push(i);
    if(!free.length)return;
    const d=shDayInfo(),slot=free[Math.floor(Math.random()*free.length)],items={};
    const open=SH.mode==='solo'?SH_KIND_DAYS.slice(0,3+SH.day):SH_KIND_DAYS,face=open[Math.floor(Math.random()*open.length)],k=SH_KIND[face];
    let total=k.bulk?d.max+1+Math.floor(Math.random()*2):k.group?4:1+Math.floor(Math.random()*d.max),left=total;
    const one=Math.floor(Math.random()*d.fills);
    while(left-->0){const f=k.bulk?one:Math.floor(Math.random()*d.fills);items[f]=(items[f]||0)+1;}
    const p=(11+total*4)*k.wait*shPatienceMul()*(SH.people?1.5:1);
    const newcomer={slot,items,total,patience:p,maxP:p,face,kind:k,shake:0,enter:0,packed:false,id:SH.seq++};
    shSay(newcomer,'come');s.tickets.push(newcomer);newcomer.row=shRank(s,newcomer)-1;
    sfx('menu',.55,1.5);
  }
  // Place in the queue: 1 is whoever has waited longest.
  function shRank(s,t){return s.tickets.filter(o=>!o.done&&o.id<=t.id).length;}
  // Everyone moves up when the first customer is served; the slide keeps the eye on who moved.
  
 function shCovers(s,t){
    const pool=SH.co?SH.co.cooked:s.tray;
    const min=t.kind.minQ||0;
    return Object.entries(t.items).every(([f,n])=>pool.filter(b=>b.f===+f&&b.q>=min).length>=n);
  }
  function shTake(s,t){
    // Best-cooked buns go out first, so a burnt-looking leftover never spoils a good order.
    const pool=SH.co?SH.co.cooked:s.tray;let bonus=0;
    const royal=s.royal>0;if(royal)s.royal--;
    for(const [f,n] of Object.entries(t.items)){
      for(let k=0;k<n;k++){
        let best=-1;
        pool.forEach((b,i)=>{if(b.f===+f&&(best<0||b.q>pool[best].q))best=i;});
        // A golden bun sells for half as much again.
        if(pool[best].q===3||royal)bonus+=Math.round(shPrice()*.5)+(t.kind.goldFan?300:0);
        else if(pool[best].q===2)bonus+=100;
        pool.splice(best,1);
      }
    }
    return bonus;
  }
  // Everyone passed over gets angry, and the streak and any rush end, as when a customer walks out.
  function shQueueJump(s,t,x,y){
    for(const o of s.tickets)if(!o.done&&o.id<t.id){o.angry=2.2;o.shake=.6;shSay(o,'cut');}
    s.combo=0;
    if(s.rush>0){s.rush=0;shRushTempo();}
    shFloat(x,y-56,'순서가 틀렸어요! 연속 끊김','#c0321f',34,1.3);
    sfx('boom',.4,1.3);
  }
  function shDismissCustomer(s,t,x,y){
    if(SH.phase!=='day'||t.done||!s.tickets.includes(t))return false;
    t.done=true;t.leave=0;t.happy=false;s.lost++;s.combo=0;
    if(s.rush>0){s.rush=0;shRushTempo();}
    if(SH.co){
      SH.co.bags=SH.co.bags.filter(b=>b.t!==t);
      if(SH.co.packing?.t===t)SH.co.packing=null;
    }
    shSay(t,'gone');sfx('soft',.9,.7);
    shFloat(x,y-40,'손님 쫓아내기 · 콤보 초기화','#c0321f',30,1.2);
    return true;
  }
  // conquer: a sale made by the conquest special, which may take customers out of turn and pays extra.
  function shSale(s,t,bonus,x,y,conquer){
    const base=t.total*shPrice(),tip=Math.round(200*t.kind.tip*t.patience/t.maxP/50)*50;
    const inTurn=conquer!==undefined||shRank(s,t)===1;
    if(inTurn)s.combo++;else shQueueJump(s,t,x,y);
    if(conquer===undefined&&!SH.co&&s.sp<SH_SP_FULL){s.sp++;if(s.sp===SH_SP_FULL){sfx('item',.8,1.1);shSpark(x,y,24,['#ffe14d','#ffffff'],380);}}
    // Green on the patience bar is the speed bonus; a skipped queue earns none.
    const fast=inTurn&&t.patience/t.maxP>=SH_FAST,fastTip=fast?t.total*SH_FAST_PAY:0;
    const comboTip=Math.max(0,Math.min(s.combo-1,5))*50,rushing=s.rush>0,gain=Math.round((base+bonus+tip+comboTip+fastTip)*(rushing?2:1)*(1+(conquer||0))/10)*10;
    s.earned+=gain;s.served++;SH.earned+=gain;SH.money+=gain;
    shFloat(x,y,'+'+shWon(gain)+(rushing?' ×2':''),rushing?'#d6860c':s.color,rushing?54:44,1.1);
    if(s.combo>=3&&!rushing)shFloat(x,y-56,s.combo+'연속 손님!','#c0532f',36,1);
    if(fast)shFloat(x,y+56,'빠른 완료 +'+shWon(fastTip*(rushing?2:1)),'#167a40',34,1.1);
    if(!rushing&&s.combo>=SH_RUSH_AT){
      s.rush=SH_RUSH_TIME;sfx('goal',.8);sfx('item',.7,1.3);cheer(.4);setBgmTempo(1.12);
      shSpark(s.x+s.w/2,SH.TZ,50,['#ffd25a','#fff3c2','#ff9a3d'],520);
    }
    shSpark(x,y,16,['#ffd25a','#fff3c2','#ffffff']);
    sfx('coin',.95);if(bonus>0)sfx('menu',.5,1.6);
    t.done=true;t.leave=0;t.happy=true;shSay(t,bonus>=Math.round(shPrice()*.5)?'gold':fast?'fast':'good');
  }
  function shServe(s,t,x,y){
    if(t.done||SH.co)return;
    if(!shCovers(s,t)){t.shake=.35;sfx('soft',.7);return;}
    shSale(s,t,shTake(s,t),x,y);
  }
  function shTapMold(s,m,x,y){
    if(m.state===0){
      if(SH.co){
        if(!SH.co.raw.length){m.shake=.3;sfx('soft',.6);shFloat(x,y-60,'반죽이 없어요','#8a6a3a',26,.7);return;}
        m.fill=SH.co.raw.shift();
      }else m.fill=s.selected;
      m.state=1;m.t=0;sfx('soft',.8,1.2);shSpark(x,y,6,['#f6e3b0','#ffffff'],160);
      return;
    }
    const cook=shCookTime();
    if(m.state===3){m.state=0;m.t=0;sfx('soft',.8,.7);shFloat(x,y-50,'버렸어요','#6a5e50',26,.6);return;}
    if(m.t<cook*.55){m.shake=.25;sfx('soft',.45);return;}
    const q=m.t<cook?1:m.t<=cook+shGold()?3:2;
    if(m.state===1){m.q1=q;m.state=2;m.t=0;m.flip=.28;sfx('flip',.9);return;}
    // A full tray leaves the bun on the fire, where it keeps cooking.
    const pool=SH.co?SH.co.cooked:s.tray;
    if(pool.length>=shTrayCap()){m.shake=.3;sfx('soft',.7);shFloat(x,y-50,'완성대가 가득!','#c0532f',28,.8);return;}
    const out=Math.min(m.q1,q);
    pool.push({f:m.fill,q:out});
    m.state=0;m.t=0;sfx('wood',.8);
    shFloat(x,y-50,out===3?'황금 붕어빵!':out===2?'노릇노릇!':'조금 덜 익었어요',out===3?'#d6860c':out===2?'#b8701c':'#8a7a5a',out===3?40:out===2?32:24,.8);
    if(out>=2)shSpark(x,y,out===3?20:8,out===3?['#ffd21f','#fff3c2','#ffffff']:['#ffd25a','#ffffff'],out===3?320:220);
    if(out===3)sfx('coin',.7,1.4);
  }
  function shTrayCap(){return SH.co?SH_CO_TRAY+shCoLevel('tray')*2:SH_TRAY+(SH.mode==='solo'?SH.up.tray*2:0);}
  function shRushTempo(){setBgmTempo(SH.shops.some(o=>o.rush>0)?1.12:1);}
  // A tray full of the wrong buns must not end the day, so one can be thrown away.
  function shThrow(pool,f,x,y){
    let worst=-1;pool.forEach((b,i)=>{if(b.f===f&&(worst<0||b.q<pool[worst].q))worst=i;});
    if(worst<0)return;
    pool.splice(worst,1);sfx('soft',.7,.7);shFloat(x,y,'버렸어요','#6a5e50',24,.6);
  }
  
 function shStepShop(s,dt){
    const d=shDayInfo(),cook=shCookTime();
    s.spawnT-=dt;
    if(s.spawnT<=0){shSpawn(s);s.spawnT=d.gap*(.85+Math.random()*.3);}
    if(s.rush>0){s.rush-=dt;if(s.rush<=0){s.rush=0;s.combo=0;shRushTempo();}}
    if(s.fx){s.fx.time-=dt;if(s.fx.time<=0)s.fx=null;}
    for(const m of s.molds){
      m.shake=Math.max(0,m.shake-dt);m.flip=Math.max(0,m.flip-dt);
      if(m.state===1||m.state===2){
        m.t+=dt*(s.fx&&s.fx.kind==='blaze'?2:1);
        // The tile smile holds a ready bun in its golden moment.
        if(s.fx&&s.fx.kind==='tile'&&m.t>cook+shGold()*.9)m.t=cook+shGold()*.9;
        // Under the seven-branch fire nothing burns: a slow hand must not lose what the fire hurried.
        if(s.fx&&s.fx.kind==='blaze'&&m.t>cook+shGold())m.t=cook+shGold()+.01;
        if(m.t>cook+shBurn()){m.state=3;m.t=0;sfx('boom',.35);}
      }
    }
    for(let i=s.tickets.length-1;i>=0;i--){
      const t=s.tickets[i];
      t.enter=Math.min(1,t.enter+dt*3);t.shake=Math.max(0,t.shake-dt);t.angry=Math.max(0,(t.angry||0)-dt);
      if(t.done){if(t.say){t.say.ttl-=dt;if(t.say.ttl<=0)t.say=null;}t.leave+=dt*.9;if(t.leave>=1)s.tickets.splice(i,1);continue;}
      if(t.say){t.say.ttl-=dt;if(t.say.ttl<=0)t.say=null;}
      if(!(s.fx&&s.fx.kind==='calm'))t.patience-=dt;
      if(!t.hurried&&t.patience<t.maxP*.3){t.hurried=true;shSay(t,'hurry');}
      if(t.kind.changes&&!t.changed&&!t.packed&&d.fills>1&&t.patience<t.maxP*.55){
        // Halfway through the wait they think again, and give a little more time for it.
        t.changed=true;t.shake=.45;t.patience+=4;
        const had=+Object.keys(t.items)[0],next=(had+1+Math.floor(Math.random()*(d.fills-1)))%d.fills;
        t.items={[next]:t.total};sfx('menu',.7,.8);shSay(t,'change');
      }
      if(t.patience<=0){
        t.done=true;t.leave=0;t.happy=false;s.lost++;s.combo=0;sfx('soft',.9,.7);
        if(s.rush>0){s.rush=0;shRushTempo();}
        shSay(t,'gone');
        if(SH.co)SH.co.bags=SH.co.bags.filter(b=>b.t!==t);
      }
    }
  }
  /* ---------- Bungeoppang shop: co-op stations ---------- */
  function shCoPrep(f){
    const c=SH.co;
    if(c.prep[f]>0)return;
    if(c.raw.length+c.prep.filter(p=>p>0).length>=5){sfx('soft',.6);shFloat(240,SH.TZ+70,'반죽이 가득해요','#8a6a3a',26,.7);return;}
    c.prep[f]=.55;sfx('tap',.6);
  }
  function shCoPack(s,t,x,y){
    const c=SH.co;
    if(t.done||t.packed||c.packing)return;
    if(!shCovers(s,t)){t.shake=.35;sfx('soft',.7);return;}
    t.bonus=shTake(s,t);t.packed=true;c.packing={t,time:.5};sfx('flip',.7,.8);
  }
  function shMakeBag(t){
    const due=t.total*500;
    const paid=due%1000===0?due+1000:Math.ceil(due/1000)*1000;
    const change=paid-due,wrong=new Set();
    for(const v of [change+500,change-500,change+1000,change+200])if(v>0&&v!==change&&wrong.size<2)wrong.add(v);
    const opts=[change,...wrong].sort(()=>Math.random()-.5);
    return {t,due,paid,change,opts,shake:0};
  }
  function shCoPay(bag,v,x,y){
    const c=SH.co;
    if(!c||SH.phase!=='day'||bag.t.done||!c.bags.includes(bag))return;
    if(v!==bag.change){
      // A wrong answer only costs time: nobody should be punished for arithmetic in front of the class.
      bag.shake=.35;sfx('soft',.9);shFloat(x,y-50,'다시 세어 봐요','#b8531f',28,.8);return;
    }
    c.bags=c.bags.filter(b=>b!==bag);
    shSale(SH.shops[0],bag.t,bag.t.bonus||0,x,y);
  }
  function shStepCo(dt){
    const c=SH.co;
    c.prep.forEach((p,f)=>{if(p>0){c.prep[f]=p-dt;if(c.prep[f]<=0){c.prep[f]=0;c.raw.push(f);sfx('tap',.5,1.3);}}});
    if(c.packing){c.packing.time-=dt;if(c.packing.time<=0){const t=c.packing.t;c.packing=null;if(!t.done)c.bags.push(shMakeBag(t));}}
    for(const b of c.bags)b.shake=Math.max(0,b.shake-dt);
  }
  
 const shop=shMakeShop(0,SH.W,4,4,'#2f9c8c','');SH.shops=[shop];shCoOfferNext();
 const roles=people===2?[['prep','mold','throw'],['pack','pay','dismiss']]:[['prep'],['mold','throw'],['pack','dismiss'],['pay']];
 let tick=0;
 function command(seat,a){
  if(SH.phase!=='day'||!Number.isInteger(seat)||seat<0||seat>=people||!a||!(roles[seat].includes(a.type)||a.type==='upgrade'))throw Error('role/action');
  const c=SH.co,t=shop.tickets.find(t=>t.id===a.ticket&&!t.done);
  if(a.type==='prep'){if(!Number.isInteger(a.fill)||a.fill<0||a.fill>=3)throw Error('fill');shCoPrep(a.fill);}
  else if(a.type==='mold'){if(!Number.isInteger(a.index)||!shop.molds[a.index])throw Error('mold');shTapMold(shop,shop.molds[a.index],0,0);}
  else if(a.type==='throw'){if(!Number.isInteger(a.fill)||a.fill<0||a.fill>=3)throw Error('fill');shThrow(c.cooked,a.fill,0,0);}
  else if(a.type==='pack'){if(!t)throw Error('ticket');shCoPack(shop,t,0,0);}
  else if(a.type==='dismiss'){if(!t)throw Error('ticket');shDismissCustomer(shop,t,0,0);}
  else if(a.type==='pay'){const bag=c.bags.find(x=>x.t===t);if(!bag||!bag.opts.includes(a.value))throw Error('payment');shCoPay(bag,a.value,0,0);}
  else if(a.type==='upgrade'){if(typeof a.id!=='string'||!Number.isInteger(a.slot))throw Error('offer');shCoBuy(a.id,a.slot);}
 }
 function step(){if(SH.phase!=='day')return;tick++;SH.time=tick/60;shCoOfferTick();shStepShop(shop,1/60);shStepCo(1/60);if(tick>=7200)SH.phase='over';}
 function snapshot(){const c=SH.co;return structuredClone({tick,time:SH.time,phase:SH.phase,money:SH.money,earned:SH.earned,roles,targets:c.targets,up:c.up,offer:c.offer,offerSlot:c.offerSlot,confirm:c.confirm,raw:c.raw,cooked:c.cooked,prep:c.prep,packing:c.packing?{ticket:c.packing.t.id,time:c.packing.time}:null,molds:shop.molds,tickets:shop.tickets.filter(t=>!t.done).map(({id,items,total,patience,maxP,face,packed})=>({id,items,total,patience,maxP,face,packed})),bags:c.bags.map(b=>({ticket:b.t.id,due:b.due,paid:b.paid,opts:b.opts})),combo:shop.combo,rush:shop.rush,served:shop.served,lost:shop.lost});}
 return {step,command,snapshot};
}

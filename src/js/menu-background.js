  const PORTRAIT_SEAT={"gwanggaeto_king_09_sparkling":[199,362.81],"bangasayusang_01_neutral":[213.57,355.26],"bangasayusang_09_sparkling":[203.81,353.25],"nahansang_09_sparkling":[181.3,323.4],"sumaksae_03_angry":[204.3,310],"bangasayusang_03_angry":[209.37,356.32],"gwanggaeto_king_01_neutral":[192.81,342.91],"sumaksae_09_sparkling":[205.4,313.4],"chiljido_elder_02_surprised":[196,375],"nahansang_06_sad":[184.4,321],"muryeong_king_09_sparkling":[195.2,363.2],"hoja_01_neutral":[130.1,338.4],"gwanggaeto_king_06_sad":[189.32,348.37],"hoja_03_angry":[124.8,339.6],"sumaksae_01_neutral":[198,309.9],"hoja_02_surprised":[141.4,340.3],"sumaksae_02_surprised":[192.2,310.4],"chiljido_elder_03_angry":[186,375],"nahansang_03_angry":[178.1,322.8],"muryeong_king_06_sad":[195.1,361.4],"nahansang_01_neutral":[179.6,322.3],"bangasayusang_02_surprised":[208.15,356.81],"chiljido_elder_06_sad":[192,375],"chiljido_elder_09_sparkling":[191,375],"nahansang_02_surprised":[182.4,324],"hoja_06_sad":[135.6,346.1],"hoja_09_sparkling":[142.6,344.3],"muryeong_king_03_angry":[198.2,363.1],"muryeong_king_01_neutral":[188.4,364.3],"chiljido_elder_01_neutral":[195,375],"sumaksae_06_sad":[197.6,313.6],"gwanggaeto_king_03_angry":[185.65,340.24],"gwanggaeto_king_02_surprised":[190.32,343.62],"muryeong_king_02_surprised":[197.7,364.6],"bangasayusang_06_sad":[212.63,354.28]};
  /* ---------- Characters lean on what is in front of them ----------
     Every portrait has a point under its hands. Lining that point up with the edge below puts the hands over the edge,
     so the character seems to rest on the panel. Purely a picture: touches pass through. */
  function seatOf(img){
    if(!seatOf.map){seatOf.map=new Map();for(const k of Object.keys(PORTRAIT_SEAT)){const rest=PORTRAIT_SEAT[k.replace(/_\d\d_[a-z]+$/,'_01_neutral')];seatOf.map.set(EMBED_ASSETS['portraits/'+k+'.webp'],[PORTRAIT_SEAT[k][0]-rest[0],PORTRAIT_SEAT[k][1]]);}}
    return seatOf.map.get(img.src);
  }
  function seatPortrait(img){
    const wrap=img.closest('.avatar-wrap'),head=img.closest('.game-header');
    if(!wrap||!head)return;
    wrap.style.transform='';
    const seat=seatOf(img);
    if(!seat||img.closest('.rh-full')||(TABLET&&!img.closest('#partyScreen')))return;
    const w=wrap.getBoundingClientRect(),h=head.getBoundingClientRect();
    if(!w.height||!h.height)return;
    const line=h.bottom-parseFloat(getComputedStyle(head).borderBottomWidth||0),size=Math.min(w.width,w.height),top=w.top+(w.height-size)/2;
    // Sideways only as far as this face differs from the calm one, so changing expression does not make the character jump.
    wrap.style.transform='translate('+Math.round(-seat[0]/384*size)+'px,'+Math.round(line-(top+seat[1]/384*size))+'px)';
  }
  function seatMascots(){
    const zone=document.querySelector('#menuScreen .display-zone'),screenBox=$('menuScreen').getBoundingClientRect();
    if(!screenBox.height)return;
    const z=zone.getBoundingClientRect(),size=z.height*.8;
    for(const [cls,key] of [['left','hoja_01_neutral'],['right','nahansang_09_sparkling']]){
      const m=document.querySelector('.menu-mascot.'+cls);
      m.style.height=size+'px';m.style.top=Math.round(z.bottom-screenBox.top-PORTRAIT_SEAT[key][1]/384*size)+'px';
    }
  }
  document.addEventListener('load',e=>{if(e.target.matches&&e.target.matches('.game-header .avatar-wrap img'))seatPortrait(e.target);},true);
  const seatWatch=new ResizeObserver(entries=>{for(const en of entries)for(const i of en.target.querySelectorAll('.avatar-wrap img'))seatPortrait(i);});
  document.querySelectorAll('.game-header').forEach(h=>seatWatch.observe(h));
  addEventListener('resize',()=>{seatMascots();document.querySelectorAll('.game-header .avatar-wrap img').forEach(seatPortrait);});
  new ResizeObserver(seatMascots).observe($('menuScreen'));
  seatMascots();


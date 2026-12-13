// Canonical special cut-in routines and art from src/js/hockey.js.
export function specialCutIn(host){
 let choices=[];const SX_ART=Object.fromEntries(['flame','core','slash','star'].map(k=>[k,'/art/images/hockey/'+k+'.webp']));
 const portraitFor=(i,mood)=>'/art/images/core/portraits/'+choices[i].toLowerCase()+'_03_angry.webp';
  const SX_COLOR={HOJA:'#ff9a3d',NAHANSANG:'#ffc24a',SUMAKSAE:'#ff5a4a',CHILJIDO_ELDER:'#4ad2ff',MURYEONG_KING:'#b77dff',BANGASAYUSANG:'#ffe14d',GWANGGAETO_KING:'#ff7a3d'};

  const sxImgs={},sxTinted={};
  for(const k of Object.keys(SX_ART)){sxImgs[k]=new Image();sxImgs[k].src=SX_ART[k];}
  function sxTint(name,color){
    const key=name+color;if(sxTinted[key])return sxTinted[key];
    const img=sxImgs[name];if(!img.complete||!img.naturalWidth)return SX_ART[name];
    const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
    const g=c.getContext('2d');g.drawImage(img,0,0);g.globalCompositeOperation='source-in';g.fillStyle=color;g.fillRect(0,0,c.width,c.height);
    return sxTinted[key]=c.toDataURL('image/png');
  }
  function sxPic(cls,src){const i=document.createElement('img');i.className=cls;i.src=src;i.alt='';return i;}
  function sxBox(cls,text){const d=document.createElement('div');d.className=cls;if(text!==undefined)d.textContent=text;return d;}
  // face: the cut-in turns toward the attacker's end of a tablet, where each child sits at their own end of the rink.
  function sxPlay(host,i,sp,face){
    const color=SX_COLOR[choices[i]]||'#ff9a3d',stage=sxBox('sx-stage'+(i?' atk1':''));
    stage.style.setProperty('--sx',color);
    const w=host.clientWidth,h=host.clientHeight;
    let sw=w,sh=h;
    if(face){
      sw=h;sh=w/2;
      stage.style.cssText+=`;width:${sw}px;height:${sh}px;left:${(i?.75:.25)*w-sw/2}px;top:${h/2-sh/2}px;transform:rotate(${i?-90:90}deg)`;
    }
    const side=sxBox('sx-side');
    side.append(
      sxPic('sx-glow',sxTint('core',color)),
      sxPic('sx-flame f1',sxTint('flame',color)),sxPic('sx-flame f2',sxTint('flame','#fff0b0')),sxPic('sx-flame f3',sxTint('flame',color)),
      sxPic('sx-face',portraitFor(i,'angry')));
    const name=sxBox('sx-name'),band=sxBox('sx-band'),title=sxBox('sx-title');
    const chars=[...sp.name],size=Math.min(sw*.56/Math.max(4,chars.length),sh*.2);
    title.style.fontSize=Math.round(size)+'px';
    chars.forEach((ch,k)=>{const s=document.createElement('span');s.textContent=ch===' '?' ':ch;s.style.animationDelay=(.25+k*.055)+'s';title.append(s);});
    name.append(band,title,sxBox('sx-sweep'),sxPic('sx-star',sxTint('star','#ffffff')),sxBox('sx-tip',sp.tip));
    stage.append(sxBox('sx-dim'),side,sxPic('sx-slash',sxTint('slash','#ffffff')),name);
    host.querySelectorAll('.sx-stage').forEach(e=>e.remove());
    host.classList.remove('sx-done');
    host.append(stage);
  }

 return {show(ids,i,name){choices=ids;sxPlay(host,i,{name,tip:''},false);},clear(){host.replaceChildren();}};
}

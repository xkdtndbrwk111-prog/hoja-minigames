  /* ---------- Puzzle Bubble: rules ---------- */
  const B_STAGES=[
    {id:'std',name:'기본모드',desc:'같은 얼굴 3개를 붙이면 터져요',colors:4,push:22,rows:4},
    {id:'fast',name:'빠른 천장',desc:'줄이 금방금방 내려와요',colors:4,push:12,rows:4},
    {id:'rock',name:'바위 판',desc:'바위는 안 터져요 · 붙은 곳을 끊으면 떨어져요',colors:4,push:22,rows:4,rocks:true},
    {id:'bomb',name:'폭탄 판',desc:'여섯 번째마다 폭탄! 닿은 곳 주변이 터져요',colors:5,push:22,rows:4,bomb:6},
  ];
  const B_R=40,B_D=80,B_H=B_D*.866,B_COLS=8,B_DEAD=11,B_W=B_D*8.5,B_LY=B_R+B_DEAD*B_H+B_D*1.45,B_FH=B_LY+B_D*1.22;
  const B_ROCK=9,B_BOMB=8,B_SPEED=1500,B_MAXANG=78*Math.PI/180;
  const B_FACES=['HOJA','NAHANSANG','SUMAKSAE','MURYEONG_KING','GWANGGAETO_KING'],B_TINT=['#e8574a','#3f8ee0','#49b35c','#f2c230','#9a63d6'];
  const bOdd=(f,r)=>((r+f.shift)&1)===1;
  const bX=(f,r,c)=>B_R+c*B_D+(bOdd(f,r)?B_R:0);
  const bY=r=>B_R+r*B_H;
  function bNeighbors(f,r,c){
    const o=bOdd(f,r)?1:0,list=[[r,c-1],[r,c+1],[r-1,c-1+o],[r-1,c+o],[r+1,c-1+o],[r+1,c+o]];
    return list.filter(([a,b])=>a>=0&&b>=0&&b<B_COLS);
  }
  const bGet=(f,r,c)=>(f.rows[r]?f.rows[r][c]:0)||0;
  function bSet(f,r,c,v){while(f.rows.length<=r)f.rows.push(new Array(B_COLS).fill(0));f.rows[r][c]=v;}
  function bCluster(f,r,c){
    const v=bGet(f,r,c),seen=new Set([r+','+c]),out=[[r,c]],st=[[r,c]];
    while(st.length){
      const [a,b]=st.pop();
      for(const [x,y] of bNeighbors(f,a,b)){
        const k=x+','+y;if(seen.has(k)||bGet(f,x,y)!==v)continue;
        seen.add(k);out.push([x,y]);st.push([x,y]);
      }
    }
    return out;
  }
  function bFloating(f){
    // Everything not chained back to the ceiling falls: this is the game's whole depth for a child.
    const seen=new Set(),st=[];
    for(let c=0;c<B_COLS;c++)if(bGet(f,0,c)){seen.add('0,'+c);st.push([0,c]);}
    while(st.length){
      const [a,b]=st.pop();
      for(const [x,y] of bNeighbors(f,a,b)){
        const k=x+','+y;if(seen.has(k)||!bGet(f,x,y))continue;
        seen.add(k);st.push([x,y]);
      }
    }
    const out=[];
    f.rows.forEach((row,r)=>row.forEach((v,c)=>{if(v&&!seen.has(r+','+c))out.push([r,c]);}));
    return out;
  }
  function bLowest(f){for(let r=f.rows.length-1;r>=0;r--)if(f.rows[r].some(Boolean))return r;return -1;}
  const B_MATCH_MS=90000,B_EXTRA_MS=10000;
  function bVerdict(fields){
    const scores=fields.map(f=>f.score);
    return {scores,winner:scores[0]===scores[1]?-1:scores[0]>scores[1]?0:1,reason:'점수'};
  }
  function bPresentColors(f){
    const s=new Set();for(const row of f.rows)for(const v of row)if(v>=1&&v<=5)s.add(v);return [...s];
  }
  function bRandomRow(stage,rng,rockChance){
    const row=new Array(B_COLS).fill(0);
    let prev=0;
    for(let c=0;c<B_COLS;c++){
      // Repeat the neighbour often so a fresh row always offers something to aim at.
      let v=prev&&rng()<.42?prev:1+Math.floor(rng()*stage.colors);
      if(rockChance&&rng()<rockChance)v=B_ROCK;
      row[c]=v;prev=v===B_ROCK?0:v;
    }
    return row;
  }
  function bPlaceSnap(f,x,y){
    // Nearest free hex to the impact point that still touches the ceiling or another bubble.
    let best=null,bd=Infinity;
    const r0=clamp(Math.round((y-B_R)/B_H),0,B_DEAD+2);
    for(let r=Math.max(0,r0-1);r<=r0+1;r++)for(let c=0;c<B_COLS;c++){
      if(bGet(f,r,c))continue;
      const ok=r===0||bNeighbors(f,r,c).some(([a,b])=>bGet(f,a,b));if(!ok)continue;
      const d=Math.hypot(bX(f,r,c)-x,bY(r)-y);
      if(d<bd){bd=d;best=[r,c];}
    }
    return best;
  }
  function bTrace(f,ang){
    // Shared by the aiming guide and the computer, so what the guide promises is what the shot does.
    let x=B_W/2,y=B_LY,vx=Math.sin(ang),vy=-Math.cos(ang);const pts=[[x,y]],step=B_R/3;
    for(let i=0;i<1400;i++){
      x+=vx*step;y+=vy*step;
      if(x<B_R){x=2*B_R-x;vx=-vx;pts.push([B_R,y]);}
      if(x>B_W-B_R){x=2*(B_W-B_R)-x;vx=-vx;pts.push([B_W-B_R,y]);}
      let hit=y<=B_R;
      if(!hit){
        const r0=Math.round((y-B_R)/B_H);
        for(let r=Math.max(0,r0-1);r<=r0+1&&!hit;r++){
          const row=f.rows[r];if(!row)continue;
          for(let c=0;c<B_COLS;c++)if(row[c]&&Math.hypot(bX(f,r,c)-x,bY(r)-y)<B_D*.86){hit=true;break;}
        }
      }
      if(hit){pts.push([x,y]);return {pts,cell:bPlaceSnap(f,x,y)};}
    }
    return {pts,cell:null};
  }
  function bEvaluate(f,cell,v){
    // Trial placement for the computer: how many bubbles would this shot remove?
    const [r,c]=cell;bSet(f,r,c,v);let score=0;
    if(v===B_BOMB){
      const blast=[[r,c],...bNeighbors(f,r,c)].filter(([a,b])=>bGet(f,a,b));score=blast.length*8;
    }else{
      const cl=bCluster(f,r,c);
      if(cl.length>=3){
        const saved=cl.map(([a,b])=>[a,b,bGet(f,a,b)]);cl.forEach(([a,b])=>{f.rows[a][b]=0;});
        const dropped=bFloating(f).length;saved.forEach(([a,b,w])=>{f.rows[a][b]=w;});
        score=cl.length*10+dropped*14;
      }else score=cl.length*3;
    }
    f.rows[r][c]=0;
    return score-(r>=B_DEAD-1?30:0)-r*.4;
  }

  /* ---------- Puzzle Bubble: skills ---------- */
  const B_SKILLS={
    HOJA:{kind:'cannon',name:'사랑의 캐논',short:'명중 지점과 주변 폭발 · 바위 파괴',color:'#e65779'},
    NAHANSANG:{kind:'pocket',name:'급식 주머니',short:'패시브 · 보관 버블 2개',color:'#d4a14d'},
    SUMAKSAE:{kind:'match',name:'기와 맞춤',short:'주변 일반 버블 최대 2개 색 변환',color:'#55ab83'},
    CHILJIDO_ELDER:{kind:'lightning',name:'일곱 갈래 번개',short:'연결 버블 최대 7개 제거 · 바위 제외',color:'#4298e8'},
    MURYEONG_KING:{kind:'shield',name:'왕관 방패',short:'15초간 공격 최대 2줄 방어',color:'#d4a13c'},
    BANGASAYUSANG:{kind:'time',name:'사유의 시간',short:'12초간 천장 정지 · 강화 조준',color:'#52b7d0'},
    GWANGGAETO_KING:{kind:'conquer',name:'정복 작전',short:'10초간 제거 성공 2회 추가 공격',color:'#d46840'}
  };
  // Bubble-only sound layers, routed through the existing mute/volume/compressor.
  const B_SKILL_SOUND={
    cannon:{ready:['charge',.9,1.05],launch:['shot',1.05,.86],hit:['boom',1.18,.85]},
    lightning:{ready:['charge',.8,1.35],launch:['zap',1.05,.9],hit:['zap',1.15,.72]},
    match:{ready:['charge',.8,1.18],launch:['shot',.9,1.3],hit:['glass',1.05,1.12]},
    shield:{ready:['shield',1.0,.9],hit:['shield',1.15,.78]},
    time:{ready:['shield',.9,.7]},
    conquer:{ready:['charge',1.0,.8],hit:['smash',1.12,.8]},
    pocket:{hit:['coin',.85,1.15]}
  };
  let bSkillNoise=null,bSkillNoiseContext=null;
  function bSkillSound(kind,phase){
    const sample=B_SKILL_SOUND[kind]?.[phase];if(!sample)return;
    sfx(...sample);
    if(typeof ac==='undefined'||!ac||!sfxBus||soundMode==='off'||ac.state!=='running')return;
    const t=ac.currentTime;
    // Native audio scheduling, never game timers. Short bounded sounds with headroom.
    const tone=(at,f,to,vol,len,type='triangle')=>{
      const o=ac.createOscillator(),g=ac.createGain(),start=t+at;
      o.type=type;o.frequency.setValueAtTime(f,start);o.frequency.exponentialRampToValueAtTime(to,start+len);
      g.gain.setValueAtTime(.001,start);g.gain.linearRampToValueAtTime(vol,start+.008);g.gain.exponentialRampToValueAtTime(.001,start+len);
      o.connect(g);g.connect(sfxBus);o.start(start);o.stop(start+len+.015);
    };
    const noise=(at,len,vol,freq,type='bandpass')=>{
      if(!bSkillNoise||bSkillNoiseContext!==ac){
        bSkillNoiseContext=ac;bSkillNoise=ac.createBuffer(1,Math.ceil(ac.sampleRate*.55),ac.sampleRate);
        const data=bSkillNoise.getChannelData(0);let n=173;
        for(let i=0;i<data.length;i++){n=(Math.imul(n,1664525)+1013904223)>>>0;data[i]=n/2147483648-1;}
      }
      const o=ac.createBufferSource(),filter=ac.createBiquadFilter(),g=ac.createGain(),start=t+at;
      o.buffer=bSkillNoise;filter.type=type;filter.frequency.value=freq;filter.Q.value=.8;
      g.gain.setValueAtTime(.001,start);g.gain.linearRampToValueAtTime(vol,start+.006);g.gain.exponentialRampToValueAtTime(.001,start+len);
      o.connect(filter);filter.connect(g);g.connect(sfxBus);o.start(start);o.stop(start+len+.01);
    };
    if(kind==='lightning'){
      if(phase==='hit'){
        noise(0,.22,.32,3400,'highpass');noise(.055,.13,.25,1800);noise(.13,.12,.24,4600,'highpass');noise(.21,.14,.19,2800);
        tone(0,160,55,.17,.21,'sawtooth');tone(.035,1550,270,.09,.16,'square');tone(.14,2200,650,.07,.12,'square');
      }else if(phase==='launch'){noise(0,.1,.19,2900,'highpass');tone(0,840,1800,.10,.12,'sawtooth');}
      else{tone(0,220,880,.10,.16,'triangle');noise(.08,.10,.13,2400,'highpass');}
    }else if(kind==='cannon'){
      if(phase==='hit'){noise(0,.32,.29,390,'lowpass');noise(.03,.16,.15,1800);tone(0,115,42,.25,.28,'sine');}
      else if(phase==='launch')tone(0,460,110,.18,.19,'sawtooth');
      else tone(0,160,580,.12,.23);
    }else if(kind==='match'){
      if(phase==='hit'){tone(0,660,880,.14,.13);tone(.055,880,1320,.11,.17);tone(.12,1320,1760,.085,.18);noise(0,.09,.10,4200,'highpass');}
      else tone(0,450,980,.10,.19);
    }else if(kind==='shield'){
      if(phase==='hit'){tone(0,620,290,.17,.24,'triangle');tone(.02,1110,650,.09,.22);noise(0,.13,.15,1700);}
      else{tone(0,260,520,.14,.25);tone(.08,520,780,.09,.22);}
    }else if(kind==='time'){
      tone(0,880,440,.13,.30,'sine');tone(.09,660,330,.10,.34,'sine');noise(.02,.27,.10,900);
    }else if(kind==='conquer'){
      if(phase==='hit'){tone(0,135,62,.20,.24,'triangle');noise(0,.19,.21,700);}
      else{tone(0,175,290,.14,.2,'sawtooth');tone(.1,260,390,.09,.22);}
    }else if(kind==='pocket'){tone(0,680,1020,.10,.1);tone(.07,1020,1360,.07,.12);}
  }
  const bSkillState=id=>({id,kind:B_SKILLS[id].kind,gauge:0,armed:false,left:0,uses:0,cut:0,fx:null});
  const bIsPocket=f=>f.skill?.kind==='pocket';
  const bSkillReady=f=>!!f.skill&&!bIsPocket(f)&&f.skill.gauge>=100&&!f.skill.armed&&f.skill.left<=0&&!f.shot&&!f.lost;
  function bSkillCharge(f,removed,dropped){
    if(!f.skill||bIsPocket(f)||!removed||f.skill.armed||f.skill.left>0)return;
    const was=f.skill.gauge;f.skill.gauge=Math.min(100,was+Math.min(18,6+removed*2)+Math.min(6,dropped));
    if(was<100&&f.skill.gauge===100)sfx('charge',.65);
  }
  function bShieldBlock(f,n){
    const k=f.skill;if(k?.kind!=='shield'||k.left<=0||k.uses<=0||n<=0)return 0;
    const blocked=Math.min(n,k.uses);k.uses-=blocked;if(!k.uses)k.left=0;
    k.fx={kind:'shield',x:B_W/2,y:B_H,ttl:.65,duration:.65,points:[],blocked};bSkillSound('shield','hit');return blocked;
  }
  function bSkillActivate(f){
    if(BB.phase!=='playing'||!bSkillReady(f))return false;
    const k=f.skill;k.gauge=0;k.cut=.8;f.trace=null;f.aiChosen=false;
    if(['cannon','match','lightning'].includes(k.kind))k.armed=true;
    else if(k.kind==='shield'){k.left=15;k.uses=2;const n=bShieldBlock(f,f.pending);f.pending-=n;f.pendingRocks.splice(0,n);if(n)bFxCancel(f,n,[]);bSyncScores();}
    else if(k.kind==='time')k.left=12;
    else if(k.kind==='conquer'){k.left=10;k.uses=2;}
    bSkillSound(k.kind,'ready');return true;
  }
  function bSkillTick(f,dt){
    const k=f.skill;if(!k)return;k.cut=Math.max(0,k.cut-dt);
    if(k.fx){k.fx.ttl-=dt;if(k.fx.ttl<=0)k.fx=null;}
    if(k.left>0){k.left=Math.max(0,k.left-dt);if(!k.left)k.uses=0;}
  }
  function bSkillCells(f,r,c,v,kind){
    if(kind==='cannon')return [[r,c],...bNeighbors(f,r,c)].filter(([a,b])=>bGet(f,a,b));
    if(kind==='lightning'){
      const q=[[r,c]],seen=new Set([r+','+c]),out=[];
      while(q.length&&out.length<7){
        const [a,b]=q.shift();const val=bGet(f,a,b);if(val<1||val>5)continue;out.push([a,b]);
        for(const [x,y] of bNeighbors(f,a,b)){const key=x+','+y,w=bGet(f,x,y);if(!seen.has(key)&&w>=1&&w<=5){seen.add(key);q.push([x,y]);}}
      }return out;
    }
    if(kind==='match'){
      const candidates=bNeighbors(f,r,c).filter(([a,b])=>{const w=bGet(f,a,b);return w>=1&&w<=5&&w!==v;});
      candidates.sort((a,b)=>bNeighbors(f,b[0],b[1]).filter(([x,y])=>bGet(f,x,y)===v).length-bNeighbors(f,a[0],a[1]).filter(([x,y])=>bGet(f,x,y)===v).length);
      for(const [a,b] of candidates.slice(0,2))bSet(f,a,b,v);
      const cl=bCluster(f,r,c);return cl.length>=3?cl:[];
    }return [];
  }
  function bSkillShot(f,r,c,v,kind){
    const before=kind==='match'?bNeighbors(f,r,c).map(([a,b])=>[a,b,bGet(f,a,b)]):[];
    const cells=bSkillCells(f,r,c,v,kind),slide=f.slide||0;
    const xy=([a,b])=>[bX(f,a,b),bY(a)-slide];
    const points=cells.map(xy),changed=before.filter(([a,b,w])=>w!==bGet(f,a,b)).map(([a,b,w])=>({xy:xy([a,b]),from:w,to:v}));
    const edges=[];
    if(kind==='lightning')for(let n=1;n<cells.length;n++){
      const [a,b]=cells[n],adj=bNeighbors(f,a,b),parent=cells.slice(0,n).find(([x,y])=>adj.some(([p,q])=>p===x&&q===y));
      if(parent)edges.push([xy(parent),points[n]]);
    }
    const duration=kind==='cannon'?.8:kind==='lightning'?.78:.68;
    f.skill.fx={kind,x:bX(f,r,c),y:bY(r)-slide,ttl:duration,duration,points,changed,edges};
    bSkillSound(kind,'hit');return cells;
  }

  /* ---------- Puzzle Bubble: match ---------- */
  let bubbleStage='std';
  const BB={on:false,raf:0,phase:'idle',resume:'playing',stage:null,fields:[],countdown:0,cShown:0,token:0,acc:0,lastT:0,sprites:[],dangerSprites:[],faces:[],dangerFaces:[],result:null,time:0,deadline:0,remaining:B_MATCH_MS,clockShown:null,extra:false,verdict:null,pauseAt:0};
  const bCanvases=[$('bField0'),$('bField1')],bCtx=bCanvases.map(c=>c.getContext('2d',{alpha:false}));
  B_FACES.forEach((id,i)=>{for(const [mood,faces] of [['neutral',BB.faces],['surprised',BB.dangerFaces]]){const im=new Image();im.addEventListener('load',bBuildSprites);faces[i]=im;im.src=characterPortrait(id,mood);}});
  const bIsAI=i=>aiLevel>0&&i===1;
  function bRng(seed){let s=seed>>>0;return ()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
  function bMakeField(i,seed,stage){
    const rng=bRng(seed),rows=[];
    for(let r=0;r<stage.rows;r++)rows.push(bRandomRow(stage,rng,stage.rocks?.08:0));
    return {i,rows,shift:0,rng:Math.random,stage,angle:0,pid:null,lastMove:0,shot:null,cur:0,next:0,keep:0,skill:bSkillState(choices[i]),shots:0,pushT:stage.push,slide:0,pending:0,pendingRocks:[],pendingFX:[],score:0,lost:false,
      pops:[],falls:[],floats:[],trace:null,traceAng:null,aiT:1.2+Math.random()*.4,aiTarget:0,shake:0,flash:0,warned:false,combo:0,swapR:0};
  }
  function bDrawColor(f){
    const have=bPresentColors(f);
    return have.length?have[Math.floor(Math.random()*have.length)]:1+Math.floor(Math.random()*f.stage.colors);
  }
  function bNextBall(f){
    f.shots++;
    if(f.stage.bomb&&f.shots%f.stage.bomb===0)return B_BOMB;
    return bDrawColor(f);
  }
  function bFloat(f,x,y,text,color,size=44,ttl=1){f.floats.push({x,y,text,color,size,ttl,life:ttl});}
  function bNote(i,mood,note){
    const field=BB.fields[i];
    if(BB.phase==='playing'&&field&&bLowest(field)>=B_DEAD-2){mood='surprised';note='위험해!';}
    $('bPortrait'+i).src=portraitFor(i,mood);
    if(note!==undefined)$('bNote'+i).textContent=note;
    const t=$('bTeam'+i);t.classList.toggle('react',mood==='happy'||mood==='surprised');t.classList.toggle('sad',mood==='sad'||mood==='angry');
  }
  function bSyncScores(){
    for(let i=0;i<2;i++){
      $('bScore'+i).textContent=BB.fields[i]?BB.fields[i].score:0;
      const p=BB.fields[i]?BB.fields[i].pending:0;
      $('bPending'+i).textContent=p>0?p+'줄 내려와요!':'';
    }
  }
  function bClock(){
    let el=$('bMatchClock');
    if(!el){el=document.createElement('div');el.id='bMatchClock';el.style.cssText='font-size:clamp(18px,2.5vw,42px);font-weight:bold;font-variant-numeric:tabular-nums;line-height:1.1;text-align:center';$('bCaption').after(el);}
    const sec=Math.ceil(Math.max(0,BB.remaining)/1000);
    el.textContent=(BB.extra?'연장 ':'')+Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');
    el.style.color=sec<=10?'#b91c1c':'';
    el.style.opacity=sec>0&&sec<=10&&!reducedMotion&&BB.phase==='playing'&&Math.floor(BB.remaining/250)%2===0?'.55':'1';
    if(BB.phase==='playing'&&sec!==BB.clockShown&&sec>0&&sec<=5)sfx('menu',.8,1.2);
    BB.clockShown=sec;
  }
  function bTimeout(){
    const verdict=bVerdict(BB.fields);
    if(verdict.winner===-1&&TM.running&&!BB.extra){
      BB.extra=true;BB.remaining=B_EXTRA_MS;BB.deadline=performance.now()+B_EXTRA_MS;BB.clockShown=null;bClock();
      BB.fields.forEach(f=>bFloat(f,B_W/2,B_LY*.45,'10초 연장!','#c0532f',64,1.5));return;
    }
    BB.verdict=verdict;BB.remaining=0;bClock();bEnd(verdict.winner);
  }
  // Cosmetic cross-field attacks: never delay gameplay or change pending row counts.
  const B_FX_LIMIT=20,B_FX_TIME=.65;
  const bFX={canvas:null,events:[]};
  function bFxReset(){
    bFX.events.length=0;
    if(bFX.canvas){bFX.canvas.remove();bFX.canvas=null;}
  }
  function bFxAdd(e){
    if(bFX.events.length>=B_FX_LIMIT)bFX.events.shift();
    bFX.events.push(e);return e;
  }
  function bFxQueue(f,rival,rows,rocks,pops,clear=false){
    const source=pops.length?pops:[{x:B_W/2,y:B_LY*.45,v:1}];
    for(let k=0;k<rows;k++){
      const rock=k===0?rocks:0,n=Math.min(7,Math.max(rock+1,clear?7:f.combo>=5?5:f.combo>=3?4:f.combo>=2?3:1));
      const particles=Array.from({length:n},(_,j)=>({...source[(k+j)%source.length],v:j<rock?B_ROCK:source[(k+j)%source.length].v}));
      const e={side:f.i,particles,rock,clear,conquer:f.skill?.fx?.kind==='conquer'&&f.skill.fx.ttl===f.skill.fx.duration&&!clear&&k===rows-1,age:-Math.min(.12,k*.04),hit:false,cancelled:false};
      rival.pendingFX.push(e);bFxAdd(e);
    }
    sfx('zap',.45,clear?1.3:1.05);
  }
  function bFxCancel(f,rows,pops){
    const incoming=f.pendingFX.splice(0,rows);
    for(const e of incoming)if(e)e.cancelled=true;
    if(!rows)return;
    const source=pops.length?pops:[{x:B_W/2,y:B_LY*.45,v:1}];
    bFxAdd({side:f.i,particles:source.slice(0,Math.min(5,Math.max(2,rows+1))),rock:0,clear:false,age:0,hit:false,defence:true});
  }
  function bFxPoint(rect,i,x,y,turned){
    const flip=turned&&i===1;
    return {x:rect.left+(flip?1-x/B_W:x/B_W)*rect.width,y:rect.top+(flip?1-y/B_FH:y/B_FH)*rect.height};
  }
  function bFxCurve(a,b,p){
    const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)||1;
    const bend=Math.min(115,len*.22),sign=dx<0?-1:1;
    return {x:a.x+dx*p+dy/len*sign*bend*Math.sin(Math.PI*p),y:a.y+dy*p-Math.abs(dx)/len*bend*Math.sin(Math.PI*p)};
  }
  function bFxDraw(dt){
    if(!bFX.events.length&&!bFX.canvas)return;
    const screen=$('bubbleScreen'),bounds=screen.getBoundingClientRect();
    if(!bounds.width||!bounds.height)return;
    if(!bFX.canvas){
      const cv=document.createElement('canvas');cv.id='bAttackFX';cv.setAttribute('aria-hidden','true');
      cv.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4;';
      screen.append(cv);bFX.canvas=cv;
    }
    const cv=bFX.canvas,g=cv.getContext('2d'),scale=Math.min(1.5,window.devicePixelRatio||1);
    const w=Math.round(bounds.width*scale),h=Math.round(bounds.height*scale);
    if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h;}
    g.setTransform(scale,0,0,scale,0,0);g.clearRect(0,0,bounds.width,bounds.height);
    const rects=bCanvases.map(c=>{const q=c.getBoundingClientRect();return {left:q.left-bounds.left,top:q.top-bounds.top,width:q.width,height:q.height};});
    for(const e of bFX.events){
      e.age+=dt;if(e.age<0||e.age>B_FX_TIME||e.cancelled)continue;
      const side=e.side,other=1-side,base=bFxPoint(rects[other],other,B_W/2,B_R,TABLET);
      const own=bFxPoint(rects[side],side,B_W/2,B_R,TABLET);
      const target=e.defence?{x:(own.x+base.x)/2,y:(own.y+base.y)/2}:base;
      const color=e.defence?'#8aeaff':e.conquer?'#ff593c':e.clear?'#ffe785':e.rock?'#ff9c54':'#ffd67b';
      const radius=Math.max(5,Math.min(14,rects[side].width*.025));
      const flight=.45;
      for(let j=0;j<e.particles.length;j++){
        const v=e.particles[j],a=bFxPoint(rects[side],side,v.x,v.y,TABLET);
        const p=clamp((e.age-j*.012)/flight,0,1);
        if(e.age<j*.012||p>=1)continue;
        const q=bFxCurve(a,target,p),sz=radius*(.75+p*.35);
        g.save();g.strokeStyle=color;g.lineCap='round';
        if(!reducedMotion){for(let t=4;t>0;t--){const tail=bFxCurve(a,target,Math.max(0,p-t*.045));g.globalAlpha=.10+(4-t)*.10;g.lineWidth=sz*(1-t*.12);g.beginPath();g.moveTo(tail.x,tail.y);g.lineTo(q.x,q.y);g.stroke();}}
        g.globalAlpha=1;g.fillStyle=color;g.beginPath();g.arc(q.x,q.y,sz+3,0,Math.PI*2);g.fill();
        if(e.conquer&&!reducedMotion){g.strokeStyle='#ffd374';g.lineWidth=2;g.beginPath();g.arc(q.x,q.y,sz+5,0,Math.PI*2);g.stroke();}
        const sprite=BB.sprites[v.v];if(sprite)g.drawImage(sprite,q.x-sz,q.y-sz,sz*2,sz*2);
        g.restore();
      }
      if(e.age>=flight){
        if(!e.hit){e.hit=true;sfx(e.defence?'shield':e.rock?'low':'hit',.45);}
        const p=clamp((e.age-flight)/(B_FX_TIME-flight),0,1);
        g.save();g.globalAlpha=1-p;g.strokeStyle=color;g.lineWidth=3;g.beginPath();g.arc(target.x,target.y,radius*(1+p*3),0,Math.PI*2);g.stroke();
        if(!reducedMotion){g.fillStyle=color;for(let j=0;j<8;j++){const a=j*Math.PI/4,d=radius*(1+p*3);g.fillRect(target.x+Math.cos(a)*d-2,target.y+Math.sin(a)*d-2,4,4);}}
        g.restore();
      }
    }
    bFX.events=bFX.events.filter(e=>e.age<B_FX_TIME&&!e.cancelled);
    if(!bFX.events.length)bFxReset();
  }
  function bNewMatch(){
    bFxReset();BB.token++;
    const st=B_STAGES.find(s=>s.id===bubbleStage)||B_STAGES[0],seed=Math.floor(Math.random()*1e9);
    BB.stage=st;BB.fields=[bMakeField(0,seed,st),bMakeField(1,seed,st)];
    BB.fields.forEach(f=>{f.cur=bDrawColor(f);f.next=bDrawColor(f);if(bIsPocket(f))f.keep=bDrawColor(f);});
    BB.result=null;BB.time=0;BB.deadline=0;BB.remaining=B_MATCH_MS;BB.clockShown=null;BB.extra=false;BB.verdict=null;BB.pauseAt=0;BB.phase='countdown';BB.countdown=2.4;BB.cShown=0;BB.acc=0;
    $('bOverlay').hidden=true;
    for(let i=0;i<2;i++){
      $('bName'+i).textContent=gamePlayerName(i);
      $('bLabel'+i).textContent=aiLevel&&i===1?'COMPUTER · '+AI_LEVELS[aiLevel].label:i?'2P':'1P';
      bNote(i,'neutral','');
      const champ=streak.side===i&&streak.id===choices[i]&&streak.count>0;
      $('bStreak'+i).textContent=champ?(streak.count>=2?streak.count+'연승 중':'챔피언'):'';
    }
    $('bCaption').textContent='HOJA 퍼즐버블 · '+st.name;
    bSyncScores();bBuildSprites();bClock();
    setBgmTempo(1);playMood('action');
  }
  function bFire(f){
    if(f.shot||f.lost||BB.phase!=='playing')return;
    const ang=f.angle;
    const kind=f.skill?.armed&&f.cur!==B_BOMB?f.skill.kind:null;if(kind)f.skill.armed=false;
    f.shot={x:B_W/2,y:B_LY,vx:Math.sin(ang)*B_SPEED,vy:-Math.cos(ang)*B_SPEED,v:f.cur,skill:kind};
    f.cur=f.next;if(bIsPocket(f)){f.next=f.keep;f.keep=bNextBall(f);}else f.next=bNextBall(f);f.trace=null;if(kind)bSkillSound(kind,'launch');else sfx('zap',.5,1.25);
  }
  function bSwap(f,slot='next'){
    if(slot!=='next'&&(slot!=='keep'||!bIsPocket(f)))return;
    if(f.shot||f.lost||f.cur===f[slot]||BB.phase!=='playing')return;
    const a=f.cur;f.cur=f[slot];f[slot]=a;f.swapR=1;f.trace=null;if(bIsPocket(f))bSkillSound('pocket','hit');else sfx('menu',.7,1.2);
  }
  function bPopTone(rate){
    // Synthesised: a pop is a very short pitch drop, so no sample file is needed for it.
    if(!ac||soundMode==='off'||ac.state!=='running')return;
    const o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime,f0=480*rate;
    o.type='sine';o.frequency.setValueAtTime(f0*1.8,t);o.frequency.exponentialRampToValueAtTime(f0*.55,t+.09);
    g.gain.setValueAtTime(.34,t);g.gain.exponentialRampToValueAtTime(.001,t+.11);
    o.connect(g);g.connect(sfxBus);o.start(t);o.stop(t+.12);
  }
  function bRemove(f,cells,kind){
    cells.forEach(([r,c],k)=>{
      const v=bGet(f,r,c);if(!v)return;
      const x=bX(f,r,c),y=bY(r);
      f.rows[r][c]=0;
      if(kind==='pop')f.pops.push({x,y,v,t:-k*.035,life:.22});
      else f.falls.push({x,y,v,vx:(Math.random()-.5)*160,vy:-90-Math.random()*120,rot:0});
    });
  }
  function bSettle(f,r,c,v,skill=null){
    bSet(f,r,c,v);sfx('tap',.55);
    let removed=0,dropped=0;const popStart=f.pops.length;
    if(skill){const cells=bSkillShot(f,r,c,v,skill);removed=cells.length;bRemove(f,cells,'pop');if(skill==='cannon')f.shake=Math.max(f.shake,1.0);else if(skill==='lightning')f.shake=Math.max(f.shake,.55);}
    else if(v===B_BOMB){
      const blast=[[r,c],...bNeighbors(f,r,c)].filter(([a,b])=>bGet(f,a,b));
      for(const [a,b] of [...blast])for(const [x,y] of bNeighbors(f,a,b))if(bGet(f,x,y)&&!blast.some(([p,q])=>p===x&&q===y)&&Math.random()<.45)blast.push([x,y]);
      removed=blast.length;bRemove(f,blast,'pop');sfx('boom',.8);f.shake=.7;
    }else{
      const cl=bCluster(f,r,c);
      if(cl.length>=3){removed=cl.length;bRemove(f,cl,'pop');}
    }
    if(removed){
      f.combo++;const attackPops=f.pops.slice(popStart).map(p=>({x:p.x,y:p.y-f.slide,v:p.v}));
      const fl=bFloating(f);dropped=fl.length;bRemove(f,fl,'fall');
      for(let k=0;k<Math.min(5,removed);k++)setTimeout(()=>bPopTone(1+k*.16),k*38);
      const total=removed+dropped;
      f.score+=removed*10+dropped*20;
      if(!skill)bSkillCharge(f,removed,dropped);
      // Big plays push rows onto the opponent; incoming rows get cancelled first, so defence is rewarded too.
      let attack=(total>=7?1+Math.floor((total-7)/6):0)+(dropped>=6?1:0);
      if(f.combo>=2)attack=Math.max(1,attack);
      if(f.skill?.kind==='conquer'&&f.skill.left>0&&f.skill.uses>0){attack++;f.skill.uses--;f.skill.fx={kind:'conquer',x:bX(f,r,c),y:bY(r)-f.slide,ttl:.65,duration:.65,points:[]};bSkillSound('conquer','hit');if(!f.skill.uses)f.skill.left=0;}
      const rocks=Math.min(3,Math.max(0,f.combo-2));
      if(f.combo>=2)bFloat(f,B_W/2,bY(Math.max(0,r-1))+65,f.combo>=5?'SUPER COMBO!':f.combo+' COMBO!'+(rocks?' 바위 공격!':''),'#c0532f',48,1.2);
      if(attack>0){
        const can=Math.min(attack,f.pending);f.pending-=can;f.pendingRocks.splice(0,can);bFxCancel(f,can,attackPops);attack-=can;
        if(attack>0){
          const rival=BB.fields[1-f.i],blocked=bShieldBlock(rival,attack);attack-=blocked;
          const sentRocks=blocked?0:rocks;
          while(rival.pendingRocks.length<rival.pending)rival.pendingRocks.push(0);
          if(attack>0){rival.pending+=attack;for(let k=0;k<attack;k++)rival.pendingRocks.push(k===0?sentRocks:0);bFxQueue(f,rival,attack,sentRocks,attackPops);}
          if(attack>0){bFloat(f,B_W/2,bY(Math.max(0,r-1)),attack+'줄 공격!',SIDE_COLOR[f.i],54,1.1);
          sfx('smash',.8);bNote(f.i,'happy','받아라!');bNote(1-f.i,'surprised','온다!');}else bFloat(f,B_W/2,bY(Math.max(0,r-1)),'방패에 막혔어!',SIDE_COLOR[f.i],42,.8);
        }else bFloat(f,B_W/2,bY(Math.max(0,r-1)),'방어!',SIDE_COLOR[f.i],48,.9);
      }else if(dropped>=2){bFloat(f,bX(f,r,c),bY(r)-50,dropped+'개 떨어짐!',SIDE_COLOR[f.i],42,.9);}
      if(bLowest(f)<0){
        f.score+=300;const rival=BB.fields[1-f.i],sent=2-bShieldBlock(rival,2);while(rival.pendingRocks.length<rival.pending)rival.pendingRocks.push(0);if(sent===2){rival.pending+=2;rival.pendingRocks.push(0,0);bFxQueue(f,rival,2,0,attackPops,true);}else if(sent===1){rival.pending++;rival.pendingRocks.push(0);bFxQueue(f,rival,1,0,attackPops,true);}bFloat(f,B_W/2,B_LY*.45,'올 클리어!','#c0532f',72,1.5);bFloat(f,B_W/2,B_LY*.45+84,'+300점 · '+sent+'줄 공격!','#c0532f',40,1.5);sfx('goal',1);cheer(.8);bNote(f.i,'happy','싹 비웠다!');
        const rng=Math.random;for(let k=0;k<3;k++)f.rows.unshift(bRandomRow(f.stage,rng,0)),f.shift^=1;
      }
    }else f.combo=0;
    bSyncScores();
    // Rows owed from the opponent land between shots, never mid-flight, so a shot's result is always fair.
    if(f.pending>0){f.pending--;f.pendingFX.shift();bPushRow(f,true,f.pendingRocks.shift()||0);bSyncScores();}
    bCheckLoss(f);
    if(f.cur!==B_BOMB&&bPresentColors(f).length&&!bPresentColors(f).includes(f.cur))f.cur=bDrawColor(f);
    if(f.next!==B_BOMB&&bPresentColors(f).length&&!bPresentColors(f).includes(f.next))f.next=bDrawColor(f);
    if(bIsPocket(f)&&f.keep!==B_BOMB&&bPresentColors(f).length&&!bPresentColors(f).includes(f.keep))f.keep=bDrawColor(f);
  }
  function bPushRow(f,hostile,rocks=0){
    const row=bRandomRow(f.stage,Math.random,f.stage.rocks?.08:0);
    const cells=Array.from({length:B_COLS},(_,i)=>i).filter(i=>row[i]!==B_ROCK);
    for(let n=0;n<rocks&&cells.length;n++){const i=cells.splice(Math.floor(Math.random()*cells.length),1)[0];row[i]=B_ROCK;}
    f.rows.unshift(row);f.shift^=1;f.slide=B_H;f.trace=null;
    while(f.rows.length>B_DEAD+3)f.rows.pop();
    if(hostile){f.shake=Math.max(f.shake,.6);sfx('low',.7);}else sfx('soft',.6);
    if(f.shot){bCheckLoss(f);return;}
  }
  function bCheckLoss(f){
    if(f.lost||BB.phase!=='playing')return;
    const low=bLowest(f);
    if(low>=B_DEAD){f.lost=true;bEnd(1-f.i);return;}
    const danger=low>=B_DEAD-2;
    if(danger&&!f.warned){bNote(f.i,'surprised','위험해!');sfx('item',.7,.8);}
    else if(!danger&&f.warned)bNote(f.i,'neutral','');
    f.warned=danger;
  }
  function bEnd(w){
    if(BB.phase!=='playing'||lessonClosed)return;
    if(lessonPhase(lessonStart,Date.now())==='close'){lessonTick();return;}
    bFxReset();BB.phase='over';BB.result=w;
    BB.fields.forEach(f=>{f.shot=null;f.pid=null;f.trace=null;});
    bClock();roundFinish();if(tournamentResult(w))return;
    if(w===-1){
      streak={side:-1,id:null,count:0};bNote(0,'neutral','무승부!');bNote(1,'neutral','무승부!');
      const token=BB.token;setTimeout(()=>{if(BB.on&&BB.phase==='over'&&BB.token===token)bOverlay('무승부!', '두 선수의 점수가 같아요.',[button('다시 겨루기','primary',()=>bNewMatch()),button('← 모음집','',()=>{leaveBubble();$('menuScreen').hidden=false;playBgm('menu',{gain:.8});})]);},1100);return;
    }
    const loser=BB.fields[1-w];
    if(!BB.verdict)loser.rows.forEach((row,r)=>row.forEach((v,c)=>{if(v){loser.falls.push({x:bX(loser,r,c),y:bY(r),v,vx:(Math.random()-.5)*260,vy:-120-Math.random()*220,rot:0});row[c]=0;}}));
    const repeat=streak.side===w&&streak.id===choices[w];
    streak={side:w,id:choices[w],count:repeat?streak.count+1:1};
    hofWin('bubble',w);
    bNote(w,'happy','이겼다!');bNote(1-w,'sad','아쉬워…');
    sfx('goal',1.1);sfx('boom',.9);cheer(1.1);victoryJingle();
    const title=streak.count>=2?`${gamePlayerName(w)} ${streak.count}연승!`:`${gamePlayerName(w)} 승리!`;
    const detail=BB.verdict?`시간 종료 · ${BB.verdict.scores.join(' : ')}점`:`${BB.fields[0].score} : ${BB.fields[1].score}점 · ${Math.ceil(BB.time)}초`;
    const next=button('다음 도전자 ▶','primary',()=>{leaveBubble();enterSelection();});
    const again=button('↻ 바로 재대결','',()=>{bNewMatch();});
    const home=button('← 모음집','',()=>{streak={side:-1,id:null,count:0};leaveBubble();$('menuScreen').hidden=false;playBgm('menu',{gain:.8});});
    // Both children are mid-swing when a match ends; hold the buttons off so a stray lift doesn't skip it.
    [next,again,home].forEach(b=>{b.disabled=true;setTimeout(()=>{b.disabled=false;},1900);});
    const token=BB.token;setTimeout(()=>{if(BB.on&&BB.phase==='over'&&BB.token===token)bOverlay(title,detail,[next,again,home]);},1100);
  }
  function bOverlay(title,detail,actions){
    $('bOverlay').hidden=false;$('bOverlayTitle').textContent=title;$('bOverlayDetail').textContent=detail;
    $('bOverlayActions').replaceChildren(...actions);
  }
  function bOpenMenu(){
    if(BB.phase==='over'||BB.phase==='paused'||!BB.on)return;
    BB.resume=BB.phase;BB.pauseAt=performance.now();BB.phase='paused';bClock();BB.fields.forEach(f=>{f.pid=null;});
    const label=()=>soundMode==='all'?'♪ 소리 전체':soundMode==='sfx'?'♪ 효과음만':'소리 끔';
    const sound=button(label(),'',()=>{cycleSound();sound.textContent=label();});
    bOverlay('잠깐 쉬는 중','',[
      button('▶ 계속','primary',()=>{$('bOverlay').hidden=true;if(BB.resume==='playing')BB.deadline+=performance.now()-BB.pauseAt;BB.phase=BB.resume;bClock();}),
      button('↻ 다시 하기','',()=>{bNewMatch();}),
      button('인물 변경','',()=>{leaveBubble();enterSelection();}),
      button('← 모음집','',()=>{leaveBubble();$('menuScreen').hidden=false;playBgm('menu',{gain:.8});}),
      sound,
    ]);
  }
  function bEvaluateSkill(f,cell,v,kind){
    const trial={...f,rows:f.rows.map(row=>row.slice())},[r,c]=cell;bSet(trial,r,c,v);
    const cells=bSkillCells(trial,r,c,v,kind);for(const [a,b] of cells)trial.rows[a][b]=0;
    return cells.length*10+bFloating(trial).length*14-r*.4;
  }
  /* ---------- Puzzle Bubble: computer ---------- */
  const B_AI=[null,{think:3,jitter:.14,noise:28,turn:1.4},{think:1.9,jitter:.05,noise:8,turn:3},{think:1,jitter:.01,noise:1,turn:6}];
  function bAiStep(f,dt){
    const lv=B_AI[aiLevel];
    f.angle+=clamp(f.aiTarget-f.angle,-lv.turn*dt,lv.turn*dt);
    f.aiT-=dt;
    if(f.aiT>0||f.shot)return;
    if(!f.aiChosen){
      if(bSkillReady(f)){const k=f.skill.kind;if(k!=='shield'||f.pending>0||bLowest(f)>=B_DEAD-3)bSkillActivate(f);}
      let best=-Infinity,pick=0;
      for(const v of new Set(bIsPocket(f)?[f.cur,f.next,f.keep]:[f.cur,f.next])){
        for(let a=-B_MAXANG;a<=B_MAXANG;a+=.035){
          const t=bTrace(f,a);if(!t.cell)continue;
          const kind=f.skill?.armed&&v!==B_BOMB?f.skill.kind:null;
          const s=(kind?bEvaluateSkill(f,t.cell,v,kind):bEvaluate(f,t.cell,v))+Math.random()*lv.noise;
          if(s>best){best=s;pick={a,v};}
        }
      }
      if(pick&&pick.v!==f.cur)bSwap(f,pick.v===f.next?'next':'keep');
      f.aiTarget=clamp((pick?pick.a:0)+(Math.random()*2-1)*lv.jitter,-B_MAXANG,B_MAXANG);
      f.aiChosen=true;f.aiT=Math.min(.55,lv.think*.3);
      return;
    }
    if(Math.abs(f.aiTarget-f.angle)<.012){f.angle=f.aiTarget;bFire(f);f.aiChosen=false;f.aiT=lv.think*(.8+Math.random()*.4);}
  }
  /* ---------- Puzzle Bubble: simulation ---------- */
  function bStepField(f,dt){
    if(f.slide>0)f.slide=Math.max(0,f.slide-dt*B_H*3.2);
    const stopped=f.skill?.kind==='time'&&f.skill.left>0;bSkillTick(f,dt);
    if(!stopped)f.pushT-=dt;
    if(!stopped&&f.pushT<=0&&!f.shot){
      f.pushT=Math.max(f.stage.push*.6,f.stage.push-BB.time*.04);
      bPushRow(f,false);bCheckLoss(f);if(BB.phase!=='playing')return;
    }
    if(bIsAI(f.i))bAiStep(f,dt);
    const s=f.shot;if(!s)return;
    const sub=Math.max(1,Math.ceil(B_SPEED*dt/(B_R*.5))),h=dt/sub;
    for(let k=0;k<sub;k++){
      s.x+=s.vx*h;s.y+=s.vy*h;
      if(s.x<B_R){s.x=2*B_R-s.x;s.vx=Math.abs(s.vx);sfx('rail',.25);}
      if(s.x>B_W-B_R){s.x=2*(B_W-B_R)-s.x;s.vx=-Math.abs(s.vx);sfx('rail',.25);}
      let hit=s.y<=B_R;
      if(!hit){
        const r0=Math.round((s.y-B_R)/B_H);
        for(let r=Math.max(0,r0-1);r<=r0+1&&!hit;r++){
          const row=f.rows[r];if(!row)continue;
          for(let c=0;c<B_COLS;c++)if(row[c]&&Math.hypot(bX(f,r,c)-s.x,bY(r)-s.y)<B_D*.86){hit=true;break;}
        }
      }
      if(hit){
        const cell=bPlaceSnap(f,s.x,s.y);f.shot=null;f.trace=null;
        if(cell)bSettle(f,cell[0],cell[1],s.v,s.skill);
        return;
      }
    }
  }
  function bStep(dt){
    if(BB.phase==='countdown'){
      BB.countdown-=dt;
      const show=Math.ceil(BB.countdown/.8);
      if(show!==BB.cShown&&show>0){BB.cShown=show;sfx('menu',1,1+(3-show)*.16);}
      if(BB.countdown<=0){roundBegin();BB.phase='playing';BB.deadline=performance.now()+B_MATCH_MS;bClock();sfx('goal',.9);}
      return;
    }
    if(BB.phase!=='playing')return;
    if(lessonClosed)return;
    if(lessonPhase(lessonStart,Date.now())==='close'){lessonTick();return;}
    BB.remaining=Math.max(0,BB.deadline-performance.now());bClock();
    if(BB.remaining<=0){bTimeout();return;}
    BB.time+=dt;
    for(const f of BB.fields){bStepField(f,dt);if(BB.phase!=='playing')return;}
  }
  /* ---------- Puzzle Bubble: touch ---------- */
  function bLocal(i,e){
    const r=bCanvases[i].getBoundingClientRect();
    const nx=(e.clientX-r.left)/r.width,ny=(e.clientY-r.top)/r.height,turned=TABLET&&i===1;
    return {x:(turned?1-nx:nx)*B_W,y:(turned?1-ny:ny)*B_FH};
  }
  function bAimAt(f,p){
    const dx=p.x-B_W/2,dy=B_LY-p.y;
    if(Math.hypot(dx,dy)<34)return;
    // Pointing below the launcher still aims upward on that side, so a low reach is never a dead touch.
    f.angle=clamp(Math.atan2(dx,Math.max(dy,6)),-B_MAXANG,B_MAXANG);
    f.lastMove=performance.now();f.trace=null;
  }
  const bInNext=p=>Math.hypot(p.x-(B_W/2+B_D*2.1),p.y-(B_LY+B_D*.08))<B_D*.78;
  const bInSkill=p=>Math.abs(p.x-(B_W/2-B_D*2.1))<B_D*.94&&Math.abs(p.y-(B_LY+B_D*.08))<B_D*.94;
  bCanvases.forEach((cv,i)=>{
    cv.addEventListener('pointerdown',e=>{
      if(!BB.on||(BB.phase!=='playing'&&BB.phase!=='countdown')||bIsAI(i))return;
      if(e.pointerType==='mouse'&&e.button!==0)return;
      e.preventDefault();
      const f=BB.fields[i],p=bLocal(i,e);
      if(bInNext(p)){bSwap(f);return;}
      if(bInSkill(p)){if(bIsPocket(f))bSwap(f,'keep');else bSkillActivate(f);return;}
      if(f.pid!==null&&performance.now()-f.lastMove<160)return;
      f.pid=e.pointerId;bAimAt(f,p);
      try{cv.setPointerCapture(e.pointerId);}catch{}
    },{passive:false});
    cv.addEventListener('pointermove',e=>{
      const f=BB.fields[i];if(!f||e.pointerId!==f.pid)return;
      e.preventDefault();bAimAt(f,bLocal(i,e));
    },{passive:false});
    const up=(e,cancel)=>{
      const f=BB.fields[i];if(!f||e.pointerId!==f.pid)return;
      f.pid=null;
      if(!cancel)bFire(f);
    };
    cv.addEventListener('pointerup',e=>up(e,false));
    cv.addEventListener('pointercancel',e=>up(e,true));
  });
  /* ---------- Puzzle Bubble: drawing ---------- */
  function bBuildSprites(){
    const S=Math.ceil(bCanvases[0].width/B_W*B_D)||80;
    BB.sprites=[];BB.dangerSprites=[];
    for(const [sprites,faces] of [[BB.sprites,BB.faces],[BB.dangerSprites,BB.dangerFaces]])for(let v=1;v<=5;v++){
      const c=document.createElement('canvas');c.width=c.height=S;
      const g=c.getContext('2d'),r=S/2,tint=B_TINT[v-1];
      g.beginPath();g.arc(r,r,r-S*.0225-.5,0,Math.PI*2);g.fillStyle=tint;g.fill();
      g.lineWidth=S*.045;g.strokeStyle='rgba(30,30,40,.55)';g.stroke();
      const candidate=faces[v-1];
      const im=candidate&&candidate.complete&&candidate.naturalWidth?candidate:BB.faces[v-1];
      if(im&&im.complete&&im.naturalWidth){
        const fr=r*.7;g.save();g.beginPath();g.arc(r,r,fr,0,Math.PI*2);g.clip();g.fillStyle='#fff9ee';g.fillRect(0,0,S,S);g.drawImage(im,r-fr*1.15,r-fr*1.15,fr*2.3,fr*2.3);g.restore();
      }
      const shine=g.createRadialGradient(r*.65,r*.5,1,r*.65,r*.5,r*.65);shine.addColorStop(0,'rgba(255,255,255,.55)');shine.addColorStop(1,'rgba(255,255,255,0)');
      g.fillStyle=shine;g.beginPath();g.arc(r,r,r-2,0,Math.PI*2);g.fill();
      sprites[v]=c;
    }
    const rock=document.createElement('canvas');rock.width=rock.height=S;
    {const g=rock.getContext('2d'),r=S/2;const gr=g.createRadialGradient(r*.7,r*.6,2,r,r,r);gr.addColorStop(0,'#a9a59b');gr.addColorStop(1,'#5a564e');
      g.beginPath();g.arc(r,r,r-S*.025-.5,0,Math.PI*2);g.fillStyle=gr;g.fill();g.lineWidth=S*.05;g.strokeStyle='#37332c';g.stroke();
      g.strokeStyle='rgba(40,36,30,.6)';g.lineWidth=S*.03;g.beginPath();g.moveTo(r*.5,r*.7);g.lineTo(r*.95,r*1.05);g.lineTo(r*.8,r*1.5);g.moveTo(r*.95,r*1.05);g.lineTo(r*1.5,r*.95);g.stroke();}
    BB.sprites[B_ROCK]=rock;
    const bomb=document.createElement('canvas');bomb.width=bomb.height=S;
    {const g=bomb.getContext('2d'),r=S/2;const gr=g.createRadialGradient(r*.7,r*.6,2,r,r,r);gr.addColorStop(0,'#62626e');gr.addColorStop(1,'#14141c');
      g.beginPath();g.arc(r,r*1.05,r*.86,0,Math.PI*2);g.fillStyle=gr;g.fill();
      g.strokeStyle='#c98f3b';g.lineWidth=S*.07;g.beginPath();g.moveTo(r*1.2,r*.45);g.quadraticCurveTo(r*1.45,r*.1,r*1.75,r*.3);g.stroke();
      g.fillStyle='#ffd25a';g.beginPath();g.arc(r*1.75,r*.3,S*.07,0,Math.PI*2);g.fill();
      g.fillStyle='#fff';g.font=`${S*.34}px "HojaTitle",sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillText('펑',r,r*1.1);}
    BB.sprites[B_BOMB]=bomb;
  }
  function bDrawBall(g,v,x,y,scale=1,alpha=1,danger=false){
    const s=(danger&&BB.dangerSprites[v])||BB.sprites[v];if(!s)return;
    const S=B_D*scale;g.globalAlpha=alpha;g.drawImage(s,x-S/2,y-S/2,S,S);g.globalAlpha=1;
  }
  function bText(g,str,x,y,size,color){
    g.font=`${size}px "HojaTitle",sans-serif`;g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
    g.lineWidth=size*.22;g.strokeStyle='rgba(255,255,255,.96)';g.strokeText(str,x,y);g.fillStyle=color;g.fillText(str,x,y);
  }
  // VFX are deterministic, bounded and read-only; no random calls or timers affect play.
  function bVfxHeart(g,x,y,r){
    g.beginPath();g.moveTo(x,y+r*.8);g.bezierCurveTo(x-r*1.5,y-r*.2,x-r*.7,y-r*1.2,x,y-r*.35);g.bezierCurveTo(x+r*.7,y-r*1.2,x+r*1.5,y-r*.2,x,y+r*.8);g.closePath();g.fill();
  }
  function bVfxRing(g,x,y,r,color,width,alpha){
    g.globalAlpha=Math.max(0,alpha);g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.arc(x,y,Math.max(1,r),0,Math.PI*2);g.stroke();
  }
  function bVfxBurst(g,e,p,reduce){
    const x=e.x,y=e.y,fade=1-p,exp=1-Math.pow(1-p,3);
    // Local flash: never blanket either playfield.
    const flash=Math.max(0,1-p*5);
    if(flash){g.globalAlpha=flash*.65;g.fillStyle='#fff5d4';g.beginPath();g.arc(x,y,28+82*exp,0,Math.PI*2);g.fill();}
    bVfxRing(g,x,y,28+140*exp,'#ff9e38',18*fade+2,fade*.95);
    bVfxRing(g,x,y,12+105*exp,'#fff3c4',9*fade+2,fade*.95);
    bVfxRing(g,x,y,20+138*exp,'#ff6c85',3,fade*.7);
    for(const [a,b] of e.points)bVfxRing(g,a,b,18+35*exp,'#ffc37e',4,fade*.65);
    if(reduce)return;
    for(let i=0;i<32;i++){
      const a=i*2.399963,d=(45+(i%5)*19)*exp+18,px=x+Math.cos(a)*d,py=y+Math.sin(a)*d;
      g.globalAlpha=fade*.95;g.fillStyle=['#fff1b3','#ffb45b','#ff6585','#ffe1dd'][i%4];
      if(i%5===0)bVfxHeart(g,px,py,11+5*fade);
      else{g.strokeStyle=g.fillStyle;g.lineWidth=3+i%3;g.beginPath();g.moveTo(px,py);g.lineTo(px-Math.cos(a)*26*fade,py-Math.sin(a)*26*fade);g.stroke();}
    }
  }
  function bVfxBolt(g,a,b,p,reduce){
    const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1;
    g.beginPath();g.moveTo(...a);
    for(let n=1;n<5;n++){const t=n/5,off=reduce?0:((n%2?1:-1)*(11+7*Math.sin(p*19+n)));g.lineTo(a[0]+dx*t-dy/len*off,a[1]+dy*t+dx/len*off);}
    g.lineTo(...b);g.strokeStyle='#2465db';g.lineWidth=23;g.stroke();g.strokeStyle='#55dfff';g.lineWidth=13;g.stroke();g.strokeStyle='#f4fdff';g.lineWidth=5;g.stroke();
  }
  function bVfxEffect(g,f,reduce){
    const e=f.skill?.fx;if(!e)return;const p=Math.max(0,Math.min(1,1-e.ttl/(e.duration||.7))),fade=1-p;
    g.save();g.lineCap='round';g.lineJoin='round';
    if(e.kind==='cannon')bVfxBurst(g,e,p,reduce);
    else if(e.kind==='lightning'){
      for(let i=0;i<(e.edges||[]).length;i++){const q=p-i*.055;if(q<0)continue;g.globalAlpha=Math.max(0,1-q)*.95;bVfxBolt(g,...e.edges[i],q,reduce);}
      for(let i=0;i<e.points.length;i++){
        const q=p-i*.055;if(q<0)continue;const [x,y]=e.points[i],a=Math.max(0,1-q);
        bVfxRing(g,x,y,22+38*q,'#c9f5ff',7,a);
        if(!reduce){
          for(let j=0;j<5;j++){
            const ang=j*Math.PI*2/5+i*.91+q*.4,d=14+44*q,ex=x+Math.cos(ang)*d,ey=y+Math.sin(ang)*d;
            g.globalAlpha=a*.88;g.strokeStyle=j%2?'#a4f7ff':'#fff';g.lineWidth=3.5;
            g.beginPath();g.moveTo(x+Math.cos(ang)*12,y+Math.sin(ang)*12);g.lineTo(ex-Math.sin(ang)*8,ey+Math.cos(ang)*8);g.lineTo(ex+Math.cos(ang)*14,ey+Math.sin(ang)*14);g.stroke();
          }
        }
      }
    }else if(e.kind==='match'){
      bVfxRing(g,e.x,e.y,20+115*p,'#b5ffe3',10,fade*.9);bVfxRing(g,e.x,e.y,12+78*p,'#fff6af',5,fade*.8);
      for(const c of e.changed||[]){const [x,y]=c.xy;g.globalAlpha=fade*.8;g.strokeStyle=B_TINT[c.to-1];g.lineWidth=7;g.beginPath();g.arc(x,y,34+6*p,p*5,p*5+Math.PI*1.7);g.stroke();bVfxRing(g,x,y,45+16*p,'#f7ffca',3,fade);}
      for(const pt of e.points)bVfxRing(g,...pt,24+32*p,'#91e9ba',5,fade*.8);
    }else if(e.kind==='shield'){
      g.globalAlpha=fade*.85;g.fillStyle='#ffe7a0';g.fillRect(0,0,B_W,12+30*fade);
      bVfxRing(g,e.x,e.y,25+110*p,'#fff0b4',10,fade);bVfxRing(g,e.x,e.y,22+75*p,'#ffc45e',5,fade);
      if(!reduce)for(let i=0;i<8;i++){const a=i*Math.PI/4;g.fillStyle='#ffe4a0';g.fillRect(e.x+Math.cos(a)*90*p-3,e.y+Math.sin(a)*90*p-3,6,6);}
    }else if(e.kind==='conquer'){
      bVfxRing(g,e.x,e.y,22+120*p,'#ff7847',12,fade);bVfxRing(g,e.x,e.y,18+75*p,'#fff0ae',5,fade);
      if(!reduce){g.globalAlpha=fade;g.fillStyle='#ffba65';for(let i=0;i<10;i++){const a=i*2.399963;g.fillRect(e.x+Math.cos(a)*100*p-3,e.y+Math.sin(a)*100*p-3,6,6);}}
    }g.restore();
  }
  function bVfxSustain(g,f,now){
    const k=f.skill;if(k.left<=0)return;
    const color=B_SKILLS[k.id].color;g.save();
    if(k.kind==='shield'){
      g.strokeStyle='#ffdb78';g.lineWidth=8;g.strokeRect(5,5,B_W-10,B_FH-10);
      g.strokeStyle='#fff2bd';g.lineWidth=2;g.strokeRect(14,14,B_W-28,B_FH-28);
    }else if(k.kind==='time'){
      g.fillStyle='rgba(112,221,249,.48)';g.fillRect(0,0,B_W,20);
      g.strokeStyle='#e0fcff';g.lineWidth=6;g.beginPath();g.moveTo(0,16);g.lineTo(B_W,16);g.stroke();
      g.globalAlpha=.75;for(let i=0;i<8;i++){const x=(i+.5)*B_W/8;g.beginPath();g.moveTo(x,2);g.lineTo(x,28);g.moveTo(x-10,15);g.lineTo(x+10,15);g.stroke();}
    }else if(k.kind==='conquer'){
      g.strokeStyle=color;g.lineWidth=8;g.strokeRect(5,5,B_W-10,B_FH-10);
      g.strokeStyle='#ffd17c';g.lineWidth=3;g.strokeRect(13,13,B_W-26,B_FH-26);
    }g.restore();
  }
  function bSkillMark(g,f,x,y){
    const sp=B_SKILLS[f.skill.id];g.save();
    if(f.skill.kind==='cannon'){g.fillStyle='#ff688c';g.beginPath();g.arc(x,y,B_R*.68,0,Math.PI*2);g.fill();g.fillStyle='#fff0d4';bVfxHeart(g,x,y,22);}
    if(f.shot?.skill&&!reducedMotion){const n=Math.hypot(f.shot.vx,f.shot.vy)||1;for(let i=1;i<=5;i++){g.globalAlpha=.35*(1-i/6);g.fillStyle=sp.color;g.beginPath();g.arc(x-f.shot.vx/n*i*14,y-f.shot.vy/n*i*14,Math.max(4,24-i*4),0,Math.PI*2);g.fill();}g.globalAlpha=1;}
    g.strokeStyle=sp.color;g.lineWidth=8;g.beginPath();g.arc(x,y,B_R+5,0,Math.PI*2);g.stroke();
    g.fillStyle='#fff';g.font='bold 36px HojaTitle,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(f.skill.kind==='cannon'?'♥':f.skill.kind==='lightning'?'ϟ':'✦',x,y);g.restore();
  }
  function bDrawSkill(g,f,now,danger){
    const k=f.skill;if(!k)return;const sp=B_SKILLS[k.id],x=B_W/2-B_D*2.1,y=B_LY+B_D*.08;
    g.save();
    if(bIsPocket(f)){
      g.fillStyle='rgba(255,255,255,.72)';g.beginPath();g.arc(x,y,B_D*.66,0,Math.PI*2);g.fill();g.strokeStyle='#4b3e35';g.lineWidth=4;g.stroke();
      bDrawBall(g,f.keep,x,y,.78+f.swapR*.14,1,danger);
      if(f.swapR>0)bVfxRing(g,x,y,B_D*.68+12*(1-f.swapR),'#fff1b3',4,f.swapR);g.globalAlpha=1;
      g.fillStyle='#3b3229';g.font='22px HojaBody,sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText('급식 주머니',x,y+B_D*.82);g.restore();return;
    }
    const ready=bSkillReady(f);
    bVfxSustain(g,f,now);
    bVfxEffect(g,f,reducedMotion);
    g.fillStyle=ready?sp.color:'rgba(255,255,255,.78)';g.strokeStyle=sp.color;g.lineWidth=5;
    g.beginPath();g.roundRect(x-72,y-36,144,70,12);g.fill();g.stroke();
    g.fillStyle=ready?'#fff':'#3b3229';g.textAlign='center';g.textBaseline='middle';g.font='bold 28px HojaTitle,sans-serif';
    const status=k.armed?'장전!':k.left>0?Math.ceil(k.left)+'초'+(k.uses?' · '+k.uses+'회':''):ready?'필살기!':'기세 '+k.gauge+'%';
    g.fillText(status,x,y,135);
    g.fillStyle='rgba(59,50,41,.22)';g.fillRect(x-70,y+42,140,10);g.fillStyle=sp.color;g.fillRect(x-70,y+42,140*k.gauge/100,10);
    if(k.cut>0){
      // 1.44x wider than the former 146-unit strip; 68px portrait vs 46.
      // The left HUD is bounded away from the launcher and the loss line.
      const im=$('bPortrait'+f.i),cx=x-12,cy=y-53,w=210,h=76;
      g.globalAlpha=Math.min(1,k.cut*8);
      g.fillStyle='rgba(27,32,46,.92)';g.strokeStyle=sp.color;g.lineWidth=5;
      g.beginPath();g.roundRect(cx-w/2,cy-h/2,w,h,12);g.fill();g.stroke();
      g.fillStyle=sp.color;g.fillRect(cx-w/2+4,cy-h/2+4,6,h-8);
      if(im&&im.complete&&im.naturalWidth)g.drawImage(im,cx-w/2+10,cy-34,68,68);
      g.textAlign='center';g.textBaseline='middle';g.font='bold 25px HojaTitle,sans-serif';g.lineWidth=5;g.strokeStyle='#25232c';g.strokeText(sp.name,cx+34,cy-9,122);
      g.fillStyle='#fff4d3';g.fillText(sp.name,cx+34,cy-9,122);
      g.font='bold 18px HojaTitle,sans-serif';g.fillStyle=sp.color;g.fillText('SPECIAL!',cx+34,cy+20,122);g.globalAlpha=1;
    }g.restore();
  }
  function bDrawField(f,now,dt){
    const g=bCtx[f.i],cv=bCanvases[f.i],k=cv.width/B_W;
    const sh=f.shake>.01&&!reducedMotion?(Math.random()-.5)*f.shake*16:0;
    f.shake=Math.max(0,f.shake-dt*1.6);
    g.setTransform(k,0,0,k,0,0);
    const bg=g.createLinearGradient(0,0,0,B_FH);
    if(f.i===0){bg.addColorStop(0,'#2d6f78');bg.addColorStop(.62,'#7fc3b8');bg.addColorStop(1,'#d8efe6');}
    else{bg.addColorStop(0,'#8a4f55');bg.addColorStop(.62,'#e3a792');bg.addColorStop(1,'#fbe6dc');}
    g.fillStyle=bg;g.fillRect(0,0,B_W,B_FH);
    g.translate(sh,0);
    // Deadline
    const low=bLowest(f),deadY=bY(B_DEAD)-B_R,danger=low>=B_DEAD-2;
    g.save();g.strokeStyle=danger?(Math.floor(now/180)%2?'#ff3b2f':'#ffffff'):'rgba(255,255,255,.75)';g.lineWidth=danger?8:4;g.setLineDash([22,16]);
    g.beginPath();g.moveTo(0,deadY);g.lineTo(B_W,deadY);g.stroke();g.restore();
    // Stack
    const slide=f.slide;
    for(let r=0;r<f.rows.length;r++){
      const row=f.rows[r];
      for(let c=0;c<B_COLS;c++)if(row[c])bDrawBall(g,row[c],bX(f,r,c),bY(r)-slide,1,1,danger);
    }
    // Pops and falls
    for(let q=f.pops.length-1;q>=0;q--){
      const p=f.pops[q];p.t+=dt;if(p.t>=p.life){f.pops.splice(q,1);continue;}
      if(p.t<0){bDrawBall(g,p.v,p.x,p.y);continue;}
      const t=p.t/p.life;bDrawBall(g,p.v,p.x,p.y,1+.5*t,1-t);
      g.strokeStyle=p.v<=5?B_TINT[p.v-1]:'#ffd25a';g.lineWidth=7*(1-t)+1;g.globalAlpha=1-t;g.beginPath();g.arc(p.x,p.y,B_R*(1+t*1.3),0,Math.PI*2);g.stroke();g.globalAlpha=1;
    }
    for(let q=f.falls.length-1;q>=0;q--){
      const p=f.falls[q];p.vy+=1900*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
      if(p.y>B_FH+B_D){f.falls.splice(q,1);continue;}
      bDrawBall(g,p.v,p.x,p.y);
    }
    // Aim guide and landing spot
    if(!f.lost&&BB.phase!=='over'&&!f.shot&&(f.pid!==null||BB.phase==='countdown'||!bIsAI(f.i))&&!bIsAI(f.i)){
      if(f.traceAng!==f.angle||!f.trace){f.trace=bTrace(f,f.angle);f.traceAng=f.angle;}
      const t=f.trace,precise=f.skill?.kind==='time'&&f.skill.left>0,alpha=f.pid!==null||precise?1:.4;
      g.save();g.globalAlpha=alpha;g.fillStyle=precise?'#dbfbff':f.i===0?'#0f4b45':'#a84e36';
      let carry=(now/28)%44;
      for(let n=1;n<t.pts.length;n++){
        const [ax,ay]=t.pts[n-1],[bx,by]=t.pts[n],L=Math.hypot(bx-ax,by-ay);
        let d=carry;while(d<L){const q=d/L;g.beginPath();g.arc(ax+(bx-ax)*q,ay+(by-ay)*q,7,0,Math.PI*2);g.fill();d+=44;}
        carry=d-L;
      }
      if(t.cell&&(f.pid!==null||precise)){
        const x=bX(f,t.cell[0],t.cell[1]),y=bY(t.cell[0]);
        g.lineWidth=precise?9:6;g.strokeStyle=precise?'#dcffff':f.cur<=5?B_TINT[f.cur-1]:'#ffd25a';g.setLineDash([12,9]);g.beginPath();g.arc(x,y,B_R-4,0,Math.PI*2);g.stroke();
      }
      g.restore();
    }
    if(f.shot){bDrawBall(g,f.shot.v,f.shot.x,f.shot.y,1,1,danger);if(f.shot.skill)bSkillMark(g,f,f.shot.x,f.shot.y);}
    // Launcher
    g.save();g.translate(B_W/2,B_LY);
    const base=g.createRadialGradient(0,0,10,0,0,B_D*.95);base.addColorStop(0,f.i===0?'#2f9c8c':'#e0694f');base.addColorStop(1,f.i===0?'#14574f':'#94402d');
    g.fillStyle=base;g.beginPath();g.arc(0,0,B_D*.82,0,Math.PI*2);g.fill();g.lineWidth=6;g.strokeStyle='rgba(255,255,255,.7)';g.stroke();
    g.rotate(f.angle);g.fillStyle='#f3e5c0';g.strokeStyle='#4b3e35';g.lineWidth=5;g.beginPath();g.moveTo(-20,-B_D*.72);g.lineTo(0,-B_D*1.08);g.lineTo(20,-B_D*.72);g.closePath();g.fill();g.stroke();
    g.restore();
    if(!f.shot&&!f.lost){bDrawBall(g,f.cur,B_W/2,B_LY,1,1,danger);if(f.skill?.armed&&f.cur!==B_BOMB)bSkillMark(g,f,B_W/2,B_LY);}
    // Next bubble: also the swap button
    const nx=B_W/2+B_D*2.1,ny=B_LY+B_D*.08;
    g.fillStyle='rgba(255,255,255,.72)';g.beginPath();g.arc(nx,ny,B_D*.66,0,Math.PI*2);g.fill();g.lineWidth=4;g.strokeStyle='#4b3e35';g.stroke();
    if(f.swapR>0)f.swapR=Math.max(0,f.swapR-dt*5);
    bDrawBall(g,f.next,nx,ny,.78+f.swapR*.2,1,danger);
    if(!bIsAI(f.i)){
      g.font='22px "HojaBody",sans-serif';g.fillStyle='#3b3229';g.textAlign='center';g.textBaseline='middle';
      g.fillText('눌러서 바꾸기',nx,ny+B_D*.82);
      // The skill or second reserve occupies the existing left control zone.
    }
    bDrawSkill(g,f,now,danger);
    if(f.pending>0){
      g.fillStyle='#c0392b';g.font='30px "HojaTitle",sans-serif';g.textAlign='center';
      g.fillText('▼'.repeat(Math.min(6,f.pending)),B_W/2,deadY+34);
    }
    for(let q=f.floats.length-1;q>=0;q--){
      const p=f.floats[q];p.ttl-=dt;if(p.ttl<=0){f.floats.splice(q,1);continue;}
      g.globalAlpha=Math.min(1,p.ttl*3);bText(g,p.text,clamp(p.x,160,B_W-160),clamp(p.y-(p.life-p.ttl)*40,50,B_FH-50),p.size,p.color);g.globalAlpha=1;
    }
    if(BB.phase==='countdown'){
      const n=Math.max(1,Math.ceil(BB.countdown/.8)),frac=(BB.countdown%.8)/.8;
      g.globalAlpha=.5+.5*frac;bText(g,String(n),B_W/2,B_LY*.62,190+70*frac,f.i===0?SIDE_COLOR[0]:SIDE_COLOR[1]);g.globalAlpha=1;
    }
    if(BB.phase==='over'&&BB.result!==null){
      bText(g,BB.result===-1?'무승부!':BB.result===f.i?'승리!':'아쉬워!',B_W/2,B_LY*.3,110,BB.result===f.i?'#c0532f':'#5c5243');
    }
    g.setTransform(1,0,0,1,0,0);
  }
  function bFrame(now){
    if(!BB.on)return;
    const dt=clamp((now-(BB.lastT||now))/1000,0,.05);BB.lastT=now;
    if(BB.phase!=='paused'){
      BB.acc=Math.min(.06,BB.acc+dt);
      while(BB.acc>=1/120){bStep(1/120);BB.acc-=1/120;}
    }
    BB.fields.forEach(f=>bDrawField(f,now,BB.phase==='paused'?0:dt));
    if(BB.phase==='playing')bFxDraw(dt);
    BB.raf=requestAnimationFrame(bFrame);
  }
  function bResize(){
    if(!BB.on)return;
    const r=$('bPlay').getBoundingClientRect();if(!r.height)return;
    const aspect=B_W/B_FH,portrait=r.height>r.width;
    const h=Math.floor(!TABLET?Math.min(r.height-6,(r.width*.36)/aspect):portrait?Math.min((r.height-24)/2,(r.width-190)/aspect):Math.min(r.height-12,(r.width-124)/2/aspect)),w=Math.floor(h*aspect);
    for(const cv of bCanvases){
      cv.style.width=w+'px';cv.style.height=h+'px';
      const px=Math.round(w*Math.min(window.devicePixelRatio||1,1.5,900/Math.max(1,w)));
      if(cv.width!==px){cv.width=px;cv.height=Math.round(px*B_FH/B_W);}
    }
    bBuildSprites();
    if(BB.fields.length)BB.fields.forEach(f=>bDrawField(f,performance.now(),0));
  }
  let bObserver=null;
  function enterBubble(){
    $('menuScreen').hidden=true;$('gameScreen').hidden=true;$('bubbleScreen').hidden=false;
    BB.on=true;BB.lastT=0;
    bObserver=new ResizeObserver(bResize);bObserver.observe($('bPlay'));
    bNewMatch();bResize();
    BB.raf=requestAnimationFrame(bFrame);
  }
  function leaveBubble(){roundClose();
    BB.on=false;BB.token++;cancelAnimationFrame(BB.raf);bFxReset();
    if(bObserver){bObserver.disconnect();bObserver=null;}
    $('bubbleScreen').hidden=true;$('bOverlay').hidden=true;BB.phase='idle';
  }
  $('bMenu').addEventListener('click',()=>{sfx('menu',.7);bOpenMenu();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&BB.on&&location.hash!=='#debug')bOpenMenu();});


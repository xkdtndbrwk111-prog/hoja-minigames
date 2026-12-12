// Canonical Puzzle Bubble rules, extracted from src/js/bubble.js. No DOM, audio or transport.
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
    const r0=Math.max(0,Math.min(B_DEAD+2,Math.round((y-B_R)/B_H)));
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
  const B_SKILLS={
    HOJA:{kind:'cannon',name:'사랑의 캐논',short:'명중 지점과 주변 폭발 · 바위 파괴',color:'#e65779'},
    NAHANSANG:{kind:'pocket',name:'급식 주머니',short:'패시브 · 보관 버블 2개',color:'#d4a14d'},
    SUMAKSAE:{kind:'match',name:'기와 맞춤',short:'주변 일반 버블 최대 2개 색 변환',color:'#55ab83'},
    CHILJIDO_ELDER:{kind:'lightning',name:'일곱 갈래 번개',short:'연결 버블 최대 7개 제거 · 바위 제외',color:'#4298e8'},
    MURYEONG_KING:{kind:'shield',name:'왕관 방패',short:'15초간 공격 최대 2줄 방어',color:'#d4a13c'},
    BANGASAYUSANG:{kind:'time',name:'사유의 시간',short:'12초간 천장 정지 · 강화 조준',color:'#52b7d0'},
    GWANGGAETO_KING:{kind:'conquer',name:'정복 작전',short:'10초간 제거 성공 2회 추가 공격',color:'#d46840'}
  };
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
  function bRng(seed){let s=seed>>>0;return ()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
  function bDrawColor(f,random=Math.random){
    const have=bPresentColors(f);
    return have.length?have[Math.floor(random()*have.length)]:1+Math.floor(random()*f.stage.colors);
  }
  function bNextBall(f,random=Math.random){
    f.shots++;
    if(f.stage.bomb&&f.shots%f.stage.bomb===0)return B_BOMB;
    return bDrawColor(f,random);
  }

  function bAdvanceFlight(f,s,dt,onBounce=()=>{}){
    const sub=Math.max(1,Math.ceil(B_SPEED*dt/(B_R*.5))),h=dt/sub;
    for(let k=0;k<sub;k++){
      s.x+=s.vx*h;s.y+=s.vy*h;
      if(s.x<B_R){s.x=2*B_R-s.x;s.vx=Math.abs(s.vx);onBounce();}
      if(s.x>B_W-B_R){s.x=2*(B_W-B_R)-s.x;s.vx=-Math.abs(s.vx);onBounce();}
      let hit=s.y<=B_R;
      if(!hit){
        const r0=Math.round((s.y-B_R)/B_H);
        for(let r=Math.max(0,r0-1);r<=r0+1&&!hit;r++){
          const row=f.rows[r];if(!row)continue;
          for(let c=0;c<B_COLS;c++)if(row[c]&&Math.hypot(bX(f,r,c)-s.x,bY(r)-s.y)<B_D*.86){hit=true;break;}
        }
      }
      if(hit){
        return {cell:bPlaceSnap(f,s.x,s.y)};
      }
    }
    return null;
  }

  function bBombCells(f,r,c,random=Math.random){
      const blast=[[r,c],...bNeighbors(f,r,c)].filter(([a,b])=>bGet(f,a,b));
      for(const [a,b] of [...blast])for(const [x,y] of bNeighbors(f,a,b))if(bGet(f,x,y)&&!blast.some(([p,q])=>p===x&&q===y)&&random()<.45)blast.push([x,y]);
    return blast;
  }

  function bInsertRow(f,rocks=0,random=Math.random){
    const row=bRandomRow(f.stage,random,f.stage.rocks?.08:0);
    const cells=Array.from({length:B_COLS},(_,i)=>i).filter(i=>row[i]!==B_ROCK);
    for(let n=0;n<rocks&&cells.length;n++){const i=cells.splice(Math.floor(random()*cells.length),1)[0];row[i]=B_ROCK;}
    f.rows.unshift(row);f.shift^=1;
    while(f.rows.length>B_DEAD+3)f.rows.pop();
  }

  function bRemovalScore(removed,dropped){return removed*10+dropped*20;}
  function bAttackRows(removed,dropped,combo){const total=removed+dropped;const rows=(total>=7?1+Math.floor((total-7)/6):0)+(dropped>=6?1:0);return combo>=2?Math.max(1,rows):rows;}
  function bRockCount(combo){return Math.min(3,Math.max(0,combo-2));}
  function bChargeGain(removed,dropped){return Math.min(18,6+removed*2)+Math.min(6,dropped);}
  function bPushInterval(stage,time){return Math.max(stage.push*.6,stage.push-time*.04);}

export {B_STAGES,B_R,B_D,B_H,B_COLS,B_DEAD,B_W,B_LY,B_FH,B_ROCK,B_BOMB,B_SPEED,B_MAXANG,B_FACES,B_TINT,B_MATCH_MS,B_EXTRA_MS,B_SKILLS,bOdd,bX,bY,bNeighbors,bGet,bSet,bCluster,bFloating,bLowest,bVerdict,bPresentColors,bRandomRow,bPlaceSnap,bTrace,bSkillCells,bRng,bDrawColor,bNextBall,bAdvanceFlight,bBombCells,bInsertRow,bRemovalScore,bAttackRows,bRockCount,bChargeGain,bPushInterval};

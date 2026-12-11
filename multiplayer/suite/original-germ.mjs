// Exact original rule helpers extracted from d928aa6912f5eb1947d110e33732741577008d2f src/js/germ.js; presentation and AI omitted.
const X_STAGES=[
    {id:'mini',name:'작은 판 5×5',desc:'빨리 끝나요 · 저학년에게 좋아요',n:5},
    {id:'std',name:'정식 7×7',desc:'한 칸 가면 복제, 두 칸 가면 점프! 닿은 상대를 감염시켜요',n:7},
    {id:'holes',name:'구멍 판',desc:'구멍 칸에는 들어갈 수 없어요 · 점프로 넘어가요',n:7,walls:[[2,2],[4,2],[2,4],[4,4]]},
    {id:'cross',name:'십자 벽',desc:'가운데 벽을 넘어 점프해야 해요',n:7,walls:[[3,1],[3,2],[3,3],[3,4],[3,5],[1,3],[2,3],[4,3],[5,3]]},
    {id:'clock',name:'15초 승부',desc:'한 수에 15초 · 넘기면 자동으로 움직여요',n:7,clock:15},
  ];
  const X_WALL=-1;
  function xStart(stage){
    const n=stage.n,b=new Int8Array(n*n),last=n-1;
    b[0]=1;b[last*n+last]=1;b[last]=2;b[last*n]=2;
    for(const [x,y] of stage.walls||[])b[y*n+x]=X_WALL;
    return b;
  }
  function xGeo(n){
    // Clones and jumps per cell, computed once: move generation runs thousands of times per computer turn.
    const near=[],far=[];
    for(let c=0;c<n*n;c++){
      const x=c%n,y=Math.floor(c/n),a=[],d=[];
      for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){
        if(!dx&&!dy)continue;
        const i=x+dx,j=y+dy;if(i<0||j<0||i>=n||j>=n)continue;
        (Math.max(Math.abs(dx),Math.abs(dy))===1?a:d).push(j*n+i);
      }
      near.push(a);far.push(d);
    }
    return {n,near,far};
  }
  function xMoves(b,geo,p){
    // A clone is the same move from any neighbour, so it appears once with from=-1.
    const out=[];
    for(let t=0;t<b.length;t++){
      if(b[t]!==0)continue;
      if(geo.near[t].some(i=>b[i]===p))out.push({from:-1,to:t});
      for(const f of geo.far[t])if(b[f]===p)out.push({from:f,to:t});
    }
    return out;
  }
  function xHasMove(b,geo,p){
    for(let t=0;t<b.length;t++){
      if(b[t]!==0)continue;
      if(geo.near[t].some(i=>b[i]===p)||geo.far[t].some(i=>b[i]===p))return true;
    }
    return false;
  }
  function xApply(b,geo,m,p){
    const opp=3-p,flips=[];
    if(m.from>=0)b[m.from]=0;
    b[m.to]=p;
    for(const i of geo.near[m.to])if(b[i]===opp){b[i]=p;flips.push(i);}
    return flips;
  }
  function xRevert(b,m,p,flips){
    const opp=3-p;
    for(const i of flips)b[i]=opp;
    b[m.to]=0;if(m.from>=0)b[m.from]=p;
  }
  function xCount(b){let a=0,d=0;for(let i=0;i<b.length;i++){if(b[i]===1)a++;else if(b[i]===2)d++;}return [a,d];}
  
export {X_STAGES,xStart,xGeo,xMoves,xHasMove,xApply,xCount};

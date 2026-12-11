// Exact original rule helpers extracted from d928aa6912f5eb1947d110e33732741577008d2f src/js/othello.js; presentation and AI omitted.
const O_STAGES=[
    {id:'mini',name:'미니 6×6',desc:'빨리 끝나는 작은 판',n:6},
    {id:'std',name:'정식 8×8',desc:'기본 오셀로',n:8},
    {id:'holes',name:'구멍 판',desc:'구멍에는 둘 수 없고 줄도 거기서 끊겨요',n:8,holes:true},
    {id:'clock',name:'20초 승부',desc:'한 수에 20초 · 넘기면 자동으로 둬요',n:8,clock:20},
    {id:'misere',name:'거꾸로',desc:'돌이 더 적은 사람이 이겨요',n:8,misere:true},
  ];
  const HOLE=-1,DIRS=[[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]];
  function oGeometry(n,holes=[]){
    const isHole=new Set(holes),rays=[];
    for(let c=0;c<n*n;c++){
      const x=c%n,y=Math.floor(c/n),list=[];
      for(const [dx,dy] of DIRS){
        const ray=[];let i=x+dx,j=y+dy;
        // A hole ends the line: discs on the far side of it cannot be captured through it.
        while(i>=0&&j>=0&&i<n&&j<n&&!isHole.has(j*n+i)){ray.push(j*n+i);i+=dx;j+=dy;}
        if(ray.length>=2)list.push(ray);
      }
      rays.push(list);
    }
    return {n,rays,holes:isHole};
  }
  function oStart(geo){
    const n=geo.n,b=new Int8Array(n*n),m=n/2;
    for(const h of geo.holes)b[h]=HOLE;
    b[(m-1)*n+m-1]=2;b[m*n+m]=2;b[(m-1)*n+m]=1;b[m*n+m-1]=1;
    return b;
  }
  function oFlips(b,geo,c,me){
    const out=[],opp=3-me;
    for(const ray of geo.rays[c]){
      let i=0;while(i<ray.length&&b[ray[i]]===opp)i++;
      if(i>0&&i<ray.length&&b[ray[i]]===me)for(let k=0;k<i;k++)out.push(ray[k]);
    }
    return out;
  }
  function oCanMove(b,geo,c,me){
    const opp=3-me;
    for(const ray of geo.rays[c]){
      if(b[ray[0]]!==opp)continue;
      let i=1;while(i<ray.length&&b[ray[i]]===opp)i++;
      if(i<ray.length&&b[ray[i]]===me)return true;
    }
    return false;
  }
  function oMoves(b,geo,me){
    const out=[];
    for(let c=0;c<b.length;c++)if(b[c]===0&&oCanMove(b,geo,c,me))out.push(c);
    return out;
  }
  function oCount(b){let a=0,d=0;for(let i=0;i<b.length;i++){if(b[i]===1)a++;else if(b[i]===2)d++;}return [a,d];}
  
export {O_STAGES,oGeometry,oStart,oFlips,oMoves,oCount};

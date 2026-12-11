// Exact original rule helpers extracted from d928aa6912f5eb1947d110e33732741577008d2f src/js/gomoku.js; presentation and AI omitted.
const G_STAGES=[
    {id:'mini',name:'작은 판 11×11',desc:'칸이 커서 저학년에게 좋아요',n:11},
    {id:'std',name:'정식 15×15',desc:'다섯 개 이상 이으면 승리',n:15},
    {id:'no33',name:'쌍삼 금지',desc:'열린 3을 두 줄 동시에 만드는 수는 둘 수 없어요',n:15,no33:true},
    {id:'clock',name:'20초 승부',desc:'한 수에 20초 · 넘기면 자동으로 둬요',n:15,clock:20},
    {id:'fade',name:'사라지는 돌',desc:'각자 돌은 10개까지 · 오래된 돌부터 사라져요',n:11,fade:10},
  ];
  const G_DIRS=[[1,0],[0,1],[1,1],[1,-1]];
  function gRun(b,n,c,p,dx,dy){
    // Assumes c holds (or will hold) p; walks both ways and reports the run and whether each end is free.
    const x=c%n,y=Math.floor(c/n),cells=[c];
    let i=x+dx,j=y+dy;
    while(i>=0&&j>=0&&i<n&&j<n&&b[j*n+i]===p){cells.push(j*n+i);i+=dx;j+=dy;}
    const openA=i>=0&&j>=0&&i<n&&j<n&&b[j*n+i]===0;
    i=x-dx;j=y-dy;
    while(i>=0&&j>=0&&i<n&&j<n&&b[j*n+i]===p){cells.push(j*n+i);i-=dx;j-=dy;}
    const openB=i>=0&&j>=0&&i<n&&j<n&&b[j*n+i]===0;
    return {count:cells.length,cells,open:(openA?1:0)+(openB?1:0)};
  }
  function gWinLine(b,n,c,p){
    for(const [dx,dy] of G_DIRS){const r=gRun(b,n,c,p,dx,dy);if(r.count>=5)return r.cells;}
    return null;
  }
  function gOpenThreeDir(b,n,c,p,dx,dy){
    // An open three is exactly a line that one more stone turns into an open four.
    const x=c%n,y=Math.floor(c/n);
    for(let k=-4;k<=4;k++){
      if(k===0)continue;
      const i=x+dx*k,j=y+dy*k;
      if(i<0||j<0||i>=n||j>=n)continue;
      const e=j*n+i;if(b[e]!==0)continue;
      b[e]=p;
      const r=gRun(b,n,c,p,dx,dy),hit=r.count===4&&r.open===2&&r.cells.includes(e);
      b[e]=0;
      if(hit)return true;
    }
    return false;
  }
  function gIsDoubleThree(b,n,c,p){
    if(b[c]!==0)return false;
    b[c]=p;
    let threes=0,wins=false;
    for(const [dx,dy] of G_DIRS){
      if(gRun(b,n,c,p,dx,dy).count>=5)wins=true;
      if(gOpenThreeDir(b,n,c,p,dx,dy))threes++;
    }
    b[c]=0;
    return !wins&&threes>=2;
  }
  
export {G_STAGES,gWinLine,gIsDoubleThree};

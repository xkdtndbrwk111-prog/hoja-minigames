// Exact original rule helpers extracted from d928aa6912f5eb1947d110e33732741577008d2f src/js/tictactoe.js; presentation and AI omitted.
const T_STAGES=[
    {id:'std',name:'기본 3×3',desc:'세 줄을 잇고 3점 먼저 · 5판째부터는 2점이면 승리',n:3,k:3},
    {id:'fade',name:'사라지는 말',desc:'말은 3개까지 · 새로 두면 가장 오래된 말이 사라져요',n:3,k:3,fade:3},
    {id:'b4',name:'4×4',desc:'네 줄을 이어요 · 3점 먼저',n:4,k:4},
    {id:'b5',name:'5×5',desc:'네 줄을 이어요 · 3점 먼저',n:5,k:4},
    {id:'mis',name:'거꾸로',desc:'세 줄을 만들면 지는 판이에요',n:3,k:3,misere:true},
  ];
  function tLines(n,k){
    const out=[];
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]){
      const ex=x+dx*(k-1),ey=y+dy*(k-1);
      if(ex<0||ey<0||ex>=n||ey>=n)continue;
      const line=[];for(let i=0;i<k;i++)line.push((y+dy*i)*n+x+dx*i);
      out.push(line);
    }
    return out;
  }
  function tGeo(n,k){
    const lines=tLines(n,k),byCell=[];
    for(let c=0;c<n*n;c++)byCell.push(lines.filter(l=>l.includes(c)));
    return {n,k,lines,byCell};
  }
  function tLineAt(b,geo,c,p){return geo.byCell[c].find(l=>l.every(i=>b[i]===p))||null;}
  /* Moves mutate b and queues in place and return an undo record, so the search needs no copying. */
  function tDo(b,qs,c,p,fade){
    let gone=-1;
    if(fade&&qs[p-1].length>=fade){gone=qs[p-1].shift();b[gone]=0;}
    b[c]=p;if(fade)qs[p-1].push(c);
    return gone;
  }
  function tUndo(b,qs,c,p,fade,gone){
    b[c]=0;if(fade)qs[p-1].pop();
    if(gone>=0){b[gone]=p;qs[p-1].unshift(gone);}
  }
  
export {T_STAGES,tGeo,tLineAt,tDo};

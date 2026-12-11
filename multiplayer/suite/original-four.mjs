// Exact original rule helpers extracted from d928aa6912f5eb1947d110e33732741577008d2f src/js/party/page1.js; presentation and AI omitted.
const FOUR_W=7,FOUR_H=6;
  function fourDrop(b,c,p){for(let r=FOUR_H-1;r>=0;r--)if(!b[r*FOUR_W+c]){b[r*FOUR_W+c]=p;return r;}return -1;}
  function fourLine(b,r,c,p){
    for(const [dr,dc] of [[0,1],[1,0],[1,1],[1,-1]]){
      const line=[r*FOUR_W+c];
      for(const s of [1,-1]){let y=r+dr*s,x=c+dc*s;while(y>=0&&y<FOUR_H&&x>=0&&x<FOUR_W&&b[y*FOUR_W+x]===p){line.push(y*FOUR_W+x);y+=dr*s;x+=dc*s;}}
      if(line.length>=4)return line;
    }
    return null;
  }
  
export {FOUR_W,FOUR_H,fourDrop,fourLine};

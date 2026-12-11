// Original hex-grid, aiming trace, floating and row rules from d928aa69; no skills or flight timing yet.
import {rng} from '../physics.mjs';const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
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
  
export {B_STAGES,B_R,B_D,B_H,B_COLS,B_DEAD,B_W,B_LY,bNeighbors,bGet,bSet,bCluster,bFloating,bLowest,bTrace,bRandomRow,bPresentColors};
export function createBubbleBoard(stageId,seed){const stage=B_STAGES.find(s=>s.id===stageId);if(!stage)throw Error('stage');const random=rng(seed),rows=Array.from({length:stage.rows},()=>bRandomRow(stage,random,stage.rocks?.08:0));return {stage,rows,shift:0,random,score:0,combo:0,pending:0,pendingRocks:[],lost:false};}
export function pushRow(f,rocks=0){const row=bRandomRow(f.stage,f.random,f.stage.rocks?.08:0),cells=Array.from({length:B_COLS},(_,i)=>i).filter(i=>row[i]!==B_ROCK);for(let n=0;n<rocks&&cells.length;n++){const i=cells.splice(Math.floor(f.random()*cells.length),1)[0];row[i]=B_ROCK;}f.rows.unshift(row);f.shift^=1;while(f.rows.length>B_DEAD+3)f.rows.pop();f.lost=bLowest(f)>=B_DEAD;}
export function settleBubble(f,rival,r,c,v){if(f.lost||!Number.isInteger(r)||r<0||r>B_DEAD+2||!Number.isInteger(c)||c<0||c>=B_COLS||![1,2,3,4,5,B_BOMB].includes(v)||bGet(f,r,c)||r>0&&!bNeighbors(f,r,c).some(([a,b])=>bGet(f,a,b)))throw Error('invalid impact');bSet(f,r,c,v);let pop=[];
 if(v===B_BOMB){pop=[[r,c],...bNeighbors(f,r,c)].filter(([a,b])=>bGet(f,a,b));for(const [a,b] of [...pop])for(const [x,y] of bNeighbors(f,a,b))if(bGet(f,x,y)&&!pop.some(([p,q])=>p===x&&q===y)&&f.random()<.45)pop.push([x,y]);}
 else{const cl=bCluster(f,r,c);if(cl.length>=3)pop=cl;}
 let dropped=0,attack=0,clear=false;if(pop.length){f.combo++;for(const [a,b] of pop)bSet(f,a,b,0);const fl=bFloating(f);dropped=fl.length;for(const [a,b] of fl)bSet(f,a,b,0);f.score+=pop.length*10+dropped*20;const total=pop.length+dropped;attack=(total>=7?1+Math.floor((total-7)/6):0)+(dropped>=6?1:0);if(f.combo>=2)attack=Math.max(1,attack);const canceled=Math.min(attack,f.pending);f.pending-=canceled;f.pendingRocks.splice(0,canceled);attack-=canceled;
  if(attack){rival.pending+=attack;for(let k=0;k<attack;k++)rival.pendingRocks.push(k===0?Math.min(3,Math.max(0,f.combo-2)):0);}
  if(bLowest(f)<0){clear=true;f.score+=300;rival.pending+=2;rival.pendingRocks.push(0,0);for(let k=0;k<3;k++){f.rows.unshift(bRandomRow(f.stage,f.random,0));f.shift^=1;}}
 }else f.combo=0;if(f.pending>0){f.pending--;pushRow(f,f.pendingRocks.shift()||0);}f.lost=bLowest(f)>=B_DEAD;return {removed:pop.length,dropped,attack,clear,score:f.score};}

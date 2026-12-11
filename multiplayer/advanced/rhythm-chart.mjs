// Original compositions and chart generators, local timestamp scoring candidate.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const RH_SONGS=[
    {id:'march',name:'호자 행진곡',bpm:108,root:60,seed:11,prog:[0,3,4,0],cells:['x...x...x.x.x...','x.x.x...x...x...'],lead:'square',desc:'씩씩하게'},
    {id:'break',name:'쉬는 시간',bpm:96,root:62,seed:27,prog:[0,4,2,3],cells:['x..x..x.x.......','..x.x.x...x.x...'],lead:'triangle',desc:'느긋하게'},
    {id:'run',name:'달려라 호자',bpm:126,root:64,seed:41,prog:[0,2,3,4],cells:['x.x.x.x.x.x.x...','x...x.x.x...x.x.'],lead:'square',desc:'신나게'},
    {id:'fish',name:'붕어빵 스윙',bpm:114,root:65,seed:53,prog:[0,0,3,4],cells:['x..x..x.x..x..x.','x...x..x..x.x...'],lead:'sawtooth',desc:'통통 튀게'},
    {id:'star',name:'칠판 위의 별',bpm:84,root:67,seed:68,prog:[0,3,1,4],cells:['x...x...x...x.x.','x.....x.x.......'],lead:'sine',desc:'차분하게'},
    {id:'king',name:'광개토 전진',bpm:138,root:57,seed:79,prog:[0,4,3,4],cells:['x.xxx.x.x.xxx...','x.x.xxx.x...x.x.'],lead:'square',desc:'아주 빠르게'},
    {id:'rain',name:'비 오는 창가',bpm:78,root:62,seed:91,prog:[0,5,3,4],cells:['x.....x.x...x...','x...x.....x.x...'],lead:'sine',desc:'아주 천천히'},
    {id:'lunch',name:'급식 종이 울려요',bpm:120,root:60,seed:103,prog:[0,3,0,4],cells:['x.x.x...x.x.x.x.','x...x.x.x.x.....'],lead:'triangle',desc:'배고프게'},
    {id:'jump',name:'줄넘기 한판',bpm:132,root:62,seed:117,prog:[0,4,5,3],cells:['x..x..x.x..x..x.','x.x..x..x.x..x..'],lead:'square',desc:'통통 빠르게'},
    {id:'clean',name:'청소 시간 폴카',bpm:144,root:65,seed:129,prog:[0,4,0,4],cells:['x.x.x.x.x...x...','x...x.x.x.x.x...'],lead:'triangle',desc:'후다닥'},
    {id:'moon',name:'달빛 자장가',bpm:72,root:60,seed:137,prog:[0,5,1,4],cells:['x.....x.x.....x.','x.......x...x...'],lead:'sine',desc:'살금살금'},
    {id:'cheer',name:'우리 반 응원가',bpm:116,root:67,seed:149,prog:[0,3,4,4],cells:['x.x.x.x.x...x...','x..x..x.x.x.x...'],lead:'sawtooth',desc:'다 같이'}
  ];
  const RH_PENTA=[0,2,4,7,9,12,14,16,19,21];
  const RH_DEGREE=[0,2,4,5,7,9,11];
  function rhSeed(seed){let a=seed>>>0;return ()=>{a=(a+0x6D2B79F5)>>>0;let t=Math.imul(a^(a>>>15),1|a);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};}
  // Intro, then a four-bar tune that returns, a contrasting middle, and the tune again: easy to learn by ear.
  function rhCompose(song){
    const rnd=rhSeed(song.seed),phrase=(cells,start)=>{
      const out=[];let i=start;
      for(let bar=0;bar<4;bar++){
        const cell=cells[bar%2===1&&rnd()<.5?1:bar%2];
        for(let s=0;s<16;s++){
          if(cell[s]!=='x')continue;
          i=clamp(i+[-2,-1,-1,1,1,2][Math.floor(rnd()*6)],0,RH_PENTA.length-1);
          let len=1;while(s+len<16&&cell[s+len]==='.'&&len<6)len++;
          out.push({step:bar*16+s,pitch:RH_PENTA[i],len});
        }
      }
      return out;
    };
    const A=phrase(song.cells,3),B=phrase([song.cells[1],song.cells[0]],5);
    const form=[null,A,A,B,B,A,A];   // Each entry is four bars. The first is the intro.
    const notes=[];
    form.forEach((ph,k)=>{if(ph)for(const n of ph)notes.push({step:k*64+n.step,midi:song.root+12+n.pitch,len:n.len});});
    const totalSteps=form.length*64+16,bass=[],drums=[];
    for(let bar=0;bar<totalSteps/16-1;bar++){
      const deg=RH_DEGREE[song.prog[bar%4]],base=song.root-12+deg;
      for(const s of [0,6,8,14])bass.push({step:bar*16+s,midi:base+(s===6?7:0),len:s%8===0?3:2});
      for(let s=0;s<16;s+=2)drums.push({step:bar*16+s,kind:s%8===0?'kick':s%8===4?'snare':'hat'});
    }
    return {song,notes,bass,drums,totalSteps,stepLen:60/song.bpm/4,chords:song.prog};
  }
  // Which tune notes must be played, by difficulty. Gaps keep hard charts possible for a child's hands.
  function rhChart(music,level,lanes){
    const need=level==='easy'?4:level==='normal'?2:1,gapMin=level==='hard'?(music.song.bpm>120?2:1):need;
    const out=[];let last=-99,lastLane=-1;
    for(const n of music.notes){
      if(n.step%need!==0||n.step-last<gapMin)continue;
      let lane=lanes?((n.midi%lanes)+lanes)%lanes:0;
      if(lanes>1&&lane===lastLane&&n.step-last<=2)lane=(lane+1)%lanes;
      out.push({step:n.step,t:n.step*music.stepLen,lane,len:n.len,midi:n.midi});
      last=n.step;lastLane=lane;
    }
    return out;
  }
  
const DA_LEAD=1.8,DA_PERFECT=.075,DA_GOOD=.15,DA_TAU=Math.PI*2;
  // Target length in real musical seconds, not a fixed number of notes: a slow
  // tune should not force an unusually long game, or a fast tune a short one.
  const DA_STAGES=[
    {id:'s-easy',name:'1인 · 쉬움',people:1,difficulty:'easy',targetSeconds:60,desc:'약 60초 · 혼자 두 캐릭터를 조작'},
    {id:'s-normal',name:'1인 · 보통',people:1,difficulty:'normal',targetSeconds:80,desc:'약 80초 · 꺾이는 발판을 통과'},
    {id:'s-hard',name:'1인 · 어려움',people:1,difficulty:'hard',targetSeconds:100,desc:'약 100초 · 복잡한 회전에 도전'},
    {id:'d-easy',name:'2인 협동 · 쉬움',people:2,difficulty:'easy',targetSeconds:60,desc:'약 60초 · 두 학생이 번갈아 터치'},
    {id:'d-normal',name:'2인 협동 · 보통',people:2,difficulty:'normal',targetSeconds:80,desc:'약 80초 · 호흡을 맞춰 회전'},
    {id:'d-hard',name:'2인 협동 · 어려움',people:2,difficulty:'hard',targetSeconds:100,desc:'약 100초 · 복잡한 회전을 함께 도전'}
  ];
  // Pure chart generator. One fixed orb is at path[j], the other rotates from
  // path[j-1] to path[j+1]; alternating the fixed orb on each target.
  function daChart(song,stage){
    const rand=rhSeed(song.seed+(stage.difficulty==='hard'?307:stage.difficulty==='normal'?101:17));
    const p=[{x:-1,y:0},{x:0,y:0}],ev=[],visited=new Set(['-1,0','0,0']);
    let heading=0,time=DA_LEAD;
    // Motion and generated audio must share the exact song tempo.
    const stepLen=60/song.bpm;
    for(let j=1;j<=400&&time-DA_LEAD<stage.targetSeconds;j++){
      // Keep the board readable: progress mostly rightward, allow quarter-turns.
      const candidates=stage.difficulty==='easy'?[0,0,0,0,1,-1]:
        stage.difficulty==='normal'?[0,0,1,-1,1,-1]:[0,1,1,-1,-1,0];
      let next=heading,dest=null;
      for(let tries=0;tries<12;tries++){
        const delta=candidates[Math.floor(rand()*candidates.length)];
        const h=Math.max(-2,Math.min(2,heading+delta));
        const pt={x:p[j].x+Math.cos(h*Math.PI/4),y:p[j].y+Math.sin(h*Math.PI/4)};
        const key=Math.round(pt.x*100)+','+Math.round(pt.y*100);
        if(!visited.has(key)||tries===11){next=h;dest=pt;visited.add(key);break;}
      }
      if(!dest)dest={x:p[j].x+1,y:p[j].y};
      heading=next;p.push(dest);
      const from=Math.atan2(p[j-1].y-p[j].y,p[j-1].x-p[j].x);
      const to=Math.atan2(dest.y-p[j].y,dest.x-p[j].x);
      let arc=((to-from)%DA_TAU+DA_TAU)%DA_TAU;
      if(arc<.00001)arc=DA_TAU;
      // A half revolution is one beat; turns change the time naturally.
      const duration=stepLen*arc/Math.PI;
      time+=duration;
      ev.push({j,at:time,from,arc,duration,owner:(j-1)%2});
    }
    return {path:p,events:ev,beat:stepLen,end:time,duration:time-DA_LEAD};
  }
  
export {RH_SONGS,RH_PENTA,rhSeed,rhCompose,rhChart,DA_STAGES,daChart};
export class LocalRhythm{
 constructor(songId,level='normal',lanes=4){const song=RH_SONGS.find(s=>s.id===songId);if(!song||!['easy','normal','hard'].includes(level)||!Number.isInteger(lanes)||lanes<1||lanes>8)throw Error('chart');this.music=rhCompose(song);this.notes=rhChart(this.music,level,lanes).map((n,id)=>({...n,id,done:false}));this.lanes=lanes;this.score=0;this.combo=0;this.best=0;this.perfect=0;this.good=0;this.miss=0;this.last=0;}
 advance(t){if(!Number.isFinite(t)||t<this.last)throw Error('clock');this.last=t;for(const n of this.notes)if(!n.done&&t-n.t>.2){n.done=true;this.combo=0;this.miss++;}}
 hit(lane,t){if(!Number.isInteger(lane)||lane<0||lane>=this.lanes)throw Error('lane');this.advance(t);const n=this.notes.filter(n=>!n.done&&n.lane===lane&&Math.abs(n.t-t)<=.2).sort((a,b)=>Math.abs(a.t-t)-Math.abs(b.t-t))[0];if(!n)return 'none';n.done=true;const err=Math.abs(n.t-t);if(err>.15){this.combo=0;this.miss++;return 'miss';}const kind=err<=.075?'perfect':'good';this[kind]++;this.combo++;this.best=Math.max(this.best,this.combo);this.score+=(kind==='perfect'?3:1)+(this.combo>=20?1:0);return kind;}
}
export class LocalDance{
 constructor(songId,stageId='d-easy'){const song=RH_SONGS.find(s=>s.id===songId),stage=DA_STAGES.find(s=>s.id===stageId);if(!song||!stage)throw Error('chart');this.chart=daChart(song,stage);this.next=0;this.raw=0;this.hits=[0,0];this.combo=0;this.best=0;this.miss=0;this.last=0;}
 advance(t){if(!Number.isFinite(t)||t<this.last)throw Error('clock');this.last=t;while(this.next<this.chart.events.length&&t-this.chart.events[this.next].at>.15){this.next++;this.miss++;this.combo=0;}}
 hit(side,t){this.advance(t);const e=this.chart.events[this.next];if(!e||side!==e.owner||Math.abs(e.at-t)>.15)return false;const points=Math.abs(e.at-t)<=.075?3:1;this.next++;this.raw+=points;this.hits[side]+=points;this.combo++;this.best=Math.max(this.best,this.combo);return true;}
 get score(){return Math.round(this.raw*100/this.chart.events.length);}
}

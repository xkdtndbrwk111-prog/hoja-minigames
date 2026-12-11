// Render only: 200 ms behind the local 60 Hz timeline. Never changes local physics.
export const GHOST_DELAY_TICKS=12;
export class GhostBuffer {
 constructor({delayTicks=GHOST_DELAY_TICKS,holdMs=600,fadeMs=600,limit=15}={}){this.delay=delayTicks;this.hold=holdMs;this.fade=fadeMs;this.limit=limit;this.tracks=new Map();}
 ingest(rows,receivedAt){
  const ids=new Set();
  for(const p of rows.slice(0,this.limit)){
   if(p.dead||p.stale||!Number.isInteger(p.tick)||!Number.isFinite(p.y)||!Number.isFinite(p.vy))continue;
   ids.add(p.id);
   let t=this.tracks.get(p.id);
   if(!t){t={samples:[],at:receivedAt};this.tracks.set(p.id,t);}
   const last=t.samples.at(-1);
   if(!last||p.tick>last.tick){t.samples.push({tick:p.tick,y:p.y,vy:p.vy});if(t.samples.length>8)t.samples.shift();t.at=receivedAt;}
  }
  for(const id of this.tracks.keys())if(!ids.has(id))this.tracks.delete(id);
 }
 sample(localTick,now){
  const target=localTick-this.delay,out=[];
  for(const [id,t] of this.tracks){
   const age=Math.max(0,now-t.at),alpha=.35*Math.max(0,1-Math.max(0,age-this.hold)/this.fade);
   if(alpha<=0||!t.samples.length)continue;
   let a=t.samples[0],b=a;
   for(const s of t.samples){b=s;if(s.tick>=target)break;a=s;}
   const f=a.tick===b.tick?0:Math.max(0,Math.min(1,(target-a.tick)/(b.tick-a.tick)));
   out.push({id,y:a.y+(b.y-a.y)*f,vy:a.vy+(b.vy-a.vy)*f,alpha});
  }
  return out;
 }
}

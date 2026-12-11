import {createVolley,VB_STAGES} from '../advanced/volley.mjs';
import {TickMatch} from '../advanced/realtime-core.mjs';
import {randomBytes} from 'node:crypto';
const token=()=>randomBytes(24).toString('hex');
export class ProbeRoom {
 constructor({id,stage='std',seed=1,rate=30,clock=()=>performance.now()}){
 if(!VB_STAGES.some(s=>s.id===stage)||![10,20,30].includes(rate))throw Error('configuration');
 Object.assign(this,{id,stage,seed,rate,clock});this.seats=[];this.match=null;this.startAt=null;this.ended=false;this.steps=[];this.last=null;this.frames=0;this.bytes=0;this.skipped=0;
 }
 join(){if(this.match||this.seats.length>=2)throw Error('full or started');const s={side:this.seats.length,key:token(),ready:false,socket:null};this.seats.push(s);return s;}
 ready(s){if(this.match||!this.seats.includes(s))throw Error('not ready');s.ready=true;}
 canStart(){return !this.match&&this.seats.length===2&&this.seats.every(s=>s.ready&&s.socket?.readyState===1);}
 start(at){if(!this.canStart())throw Error('not ready');this.startAt=at;this.match=new TickMatch(createVolley(this.stage,this.seed),{startAt:at});}
 input(s,m,now){if(!this.seats.includes(s)||!this.match||this.ended||now<this.startAt)return false;return this.match.input(s.side,m,now);}
 tick(now){if(!this.match||this.ended||now<this.startAt)return;if(this.last!==null&&this.steps.length<40000)this.steps.push(now-this.last);this.last=now;this.match.advance(now);const snap=this.match.snapshot();if(snap.failed||snap.state.winner>=0||now-this.startAt>=300000)this.ended=true;}
 view(now){return {type:'state',room:this.id,stage:this.stage,rate:this.rate,now,startAt:this.startAt,ready:this.seats.filter(s=>s.ready&&s.socket?.readyState===1).length,total:this.seats.length,ended:this.ended,match:this.match?.snapshot()||null};}
 metrics(){const a=[...this.steps].sort((a,b)=>a-b);return {room:this.id,frames:this.frames,bytes:this.bytes,skipped:this.skipped,timerSamples:a.length,timerP95:a.length?a[Math.ceil(a.length*.95)-1]:null,timerMax:a.at(-1)??null};}
}

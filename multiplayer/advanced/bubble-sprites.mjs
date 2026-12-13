// Original sprite drawing extracted verbatim except fixed sprite resolution and local state.
// The singleton single-player build remains unchanged.
import {B_FACES,B_TINT,B_ROCK,B_BOMB,B_D} from '../../src/shared/bubble-rules.mjs';
export function makeBubbleSprites(onChange=()=>{}){
 const BB={sprites:[],dangerSprites:[],faces:[],dangerFaces:[]};let disposed=false;
  function bBuildSprites(){
    const S=192;
    BB.sprites=[];BB.dangerSprites=[];
    for(const [sprites,faces] of [[BB.sprites,BB.faces],[BB.dangerSprites,BB.dangerFaces]])for(let v=1;v<=5;v++){
      const c=document.createElement('canvas');c.width=c.height=S;
      const g=c.getContext('2d'),r=S/2,tint=B_TINT[v-1];
      g.beginPath();g.arc(r,r,r-S*.0225-.5,0,Math.PI*2);g.fillStyle=tint;g.fill();
      g.lineWidth=S*.045;g.strokeStyle='rgba(30,30,40,.55)';g.stroke();
      const candidate=faces[v-1];
      const im=candidate&&candidate.complete&&candidate.naturalWidth?candidate:BB.faces[v-1];
      if(im&&im.complete&&im.naturalWidth){
        const fr=r*.7;g.save();g.beginPath();g.arc(r,r,fr,0,Math.PI*2);g.clip();g.fillStyle='#fff9ee';g.fillRect(0,0,S,S);g.drawImage(im,r-fr*1.15,r-fr*1.15,fr*2.3,fr*2.3);g.restore();
      }
      const shine=g.createRadialGradient(r*.65,r*.5,1,r*.65,r*.5,r*.65);shine.addColorStop(0,'rgba(255,255,255,.55)');shine.addColorStop(1,'rgba(255,255,255,0)');
      g.fillStyle=shine;g.beginPath();g.arc(r,r,r-2,0,Math.PI*2);g.fill();
      sprites[v]=c;
    }
    const rock=document.createElement('canvas');rock.width=rock.height=S;
    {const g=rock.getContext('2d'),r=S/2;const gr=g.createRadialGradient(r*.7,r*.6,2,r,r,r);gr.addColorStop(0,'#a9a59b');gr.addColorStop(1,'#5a564e');
      g.beginPath();g.arc(r,r,r-S*.025-.5,0,Math.PI*2);g.fillStyle=gr;g.fill();g.lineWidth=S*.05;g.strokeStyle='#37332c';g.stroke();
      g.strokeStyle='rgba(40,36,30,.6)';g.lineWidth=S*.03;g.beginPath();g.moveTo(r*.5,r*.7);g.lineTo(r*.95,r*1.05);g.lineTo(r*.8,r*1.5);g.moveTo(r*.95,r*1.05);g.lineTo(r*1.5,r*.95);g.stroke();}
    BB.sprites[B_ROCK]=rock;
    const bomb=document.createElement('canvas');bomb.width=bomb.height=S;
    {const g=bomb.getContext('2d'),r=S/2;const gr=g.createRadialGradient(r*.7,r*.6,2,r,r,r);gr.addColorStop(0,'#62626e');gr.addColorStop(1,'#14141c');
      g.beginPath();g.arc(r,r*1.05,r*.86,0,Math.PI*2);g.fillStyle=gr;g.fill();
      g.strokeStyle='#c98f3b';g.lineWidth=S*.07;g.beginPath();g.moveTo(r*1.2,r*.45);g.quadraticCurveTo(r*1.45,r*.1,r*1.75,r*.3);g.stroke();
      g.fillStyle='#ffd25a';g.beginPath();g.arc(r*1.75,r*.3,S*.07,0,Math.PI*2);g.fill();
      g.fillStyle='#fff';g.font=`${S*.34}px "HojaTitle",sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillText('펑',r,r*1.1);}
    BB.sprites[B_BOMB]=bomb;
  }
  function bDrawBall(g,v,x,y,scale=1,alpha=1,danger=false){
    const s=(danger&&BB.dangerSprites[v])||BB.sprites[v];if(!s)return;
    const S=B_D*scale;g.globalAlpha=alpha;g.drawImage(s,x-S/2,y-S/2,S,S);g.globalAlpha=1;
  }

 for(const [mood,faces] of [['01_neutral',BB.faces],['02_surprised',BB.dangerFaces]])B_FACES.forEach((id,i)=>{const im=new Image();faces[i]=im;im.onload=()=>{if(!disposed){bBuildSprites();onChange();}};im.src='/art/images/core/portraits/'+id.toLowerCase()+'_'+mood+'.webp';});
 bBuildSprites();return {draw:bDrawBall,drawIcon(canvas,v){const g=canvas.getContext('2d');g.clearRect(0,0,canvas.width,canvas.height);const sprite=BB.sprites[v];if(sprite)g.drawImage(sprite,0,0,canvas.width,canvas.height);},destroy(){disposed=true;for(const im of [...BB.faces,...BB.dangerFaces])im.onload=null;}};
}

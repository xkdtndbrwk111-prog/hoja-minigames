import {audioOutput,stopMusic} from '../advanced/art-client.mjs';
export function hockeyCue(kind,power=1){const {context:ac,bus:sfxBus}=audioOutput();const soundMode='all',stopBgm=stopMusic;
  function cheer(power=1){
    // A crowd swell shaped from noise: no CC0 crowd sample small enough was found, and this one is 0 bytes.
    if(!ac||soundMode==='off'||ac.state!=='running')return;
    const len=1.5,buf=ac.createBuffer(1,ac.sampleRate*len,ac.sampleRate),d=buf.getChannelData(0);
    let v=0;for(let i=0;i<d.length;i++){v=v*.72+(Math.random()*2-1)*.28;d[i]=v*(.72+.28*Math.sin(i/ac.sampleRate*31));}
    const s=ac.createBufferSource(),bp=ac.createBiquadFilter(),g=ac.createGain(),t=ac.currentTime;
    s.buffer=buf;bp.type='bandpass';bp.frequency.value=1500;bp.Q.value=.6;
    g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(.55*power,t+.16);g.gain.exponentialRampToValueAtTime(.001,t+len);
    s.connect(bp);bp.connect(g);g.connect(sfxBus);s.start(t);
  }
  function victoryJingle(){
    stopBgm(.25);
    if(!ac||soundMode==='off'||ac.state!=='running')return;
    const t0=ac.currentTime+.08;
    [[523.25,0,.16],[659.25,.15,.16],[783.99,.3,.16],[1046.5,.45,.5],[783.99,.75,.14],[1046.5,.9,.7]].forEach(([f,at,len])=>{
      for(const [type,vol,mul] of [['triangle',.3,1],['sine',.14,2]]){
        const o=ac.createOscillator(),g=ac.createGain(),t=t0+at;
        o.type=type;o.frequency.value=f*mul;
        g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(vol,t+.015);g.gain.exponentialRampToValueAtTime(.001,t+len);
        o.connect(g);g.connect(sfxBus);o.start(t);o.stop(t+len+.02);
      }
    });
  }
if(kind==='c')cheer(power);else if(kind==='j')victoryJingle();}

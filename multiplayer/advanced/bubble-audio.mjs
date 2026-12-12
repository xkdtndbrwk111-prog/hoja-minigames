// Original character-specific sampled and synthesized sound layers.
import {sound,audioOutput} from './art-client.mjs';
  const B_SKILL_SOUND={
    cannon:{ready:['charge',.9,1.05],launch:['shot',1.05,.86],hit:['boom',1.18,.85]},
    lightning:{ready:['charge',.8,1.35],launch:['zap',1.05,.9],hit:['zap',1.15,.72]},
    match:{ready:['charge',.8,1.18],launch:['shot',.9,1.3],hit:['glass',1.05,1.12]},
    shield:{ready:['shield',1.0,.9],hit:['shield',1.15,.78]},
    time:{ready:['shield',.9,.7]},
    conquer:{ready:['charge',1.0,.8],hit:['smash',1.12,.8]},
    pocket:{hit:['coin',.85,1.15]}
  };
  let bSkillNoise=null,bSkillNoiseContext=null;
  export function bubbleSkillSound(kind,phase){
    const sample=B_SKILL_SOUND[kind]?.[phase];if(!sample)return;
    sound(...sample);
    const {context:ac,bus:sfxBus}=audioOutput();
    if(typeof ac==='undefined'||!ac||!sfxBus||ac.state!=='running')return;
    const t=ac.currentTime;
    // Native audio scheduling, never game timers. Short bounded sounds with headroom.
    const tone=(at,f,to,vol,len,type='triangle')=>{
      const o=ac.createOscillator(),g=ac.createGain(),start=t+at;
      o.type=type;o.frequency.setValueAtTime(f,start);o.frequency.exponentialRampToValueAtTime(to,start+len);
      g.gain.setValueAtTime(.001,start);g.gain.linearRampToValueAtTime(vol,start+.008);g.gain.exponentialRampToValueAtTime(.001,start+len);
      o.connect(g);g.connect(sfxBus);o.start(start);o.stop(start+len+.015);
    };
    const noise=(at,len,vol,freq,type='bandpass')=>{
      if(!bSkillNoise||bSkillNoiseContext!==ac){
        bSkillNoiseContext=ac;bSkillNoise=ac.createBuffer(1,Math.ceil(ac.sampleRate*.55),ac.sampleRate);
        const data=bSkillNoise.getChannelData(0);let n=173;
        for(let i=0;i<data.length;i++){n=(Math.imul(n,1664525)+1013904223)>>>0;data[i]=n/2147483648-1;}
      }
      const o=ac.createBufferSource(),filter=ac.createBiquadFilter(),g=ac.createGain(),start=t+at;
      o.buffer=bSkillNoise;filter.type=type;filter.frequency.value=freq;filter.Q.value=.8;
      g.gain.setValueAtTime(.001,start);g.gain.linearRampToValueAtTime(vol,start+.006);g.gain.exponentialRampToValueAtTime(.001,start+len);
      o.connect(filter);filter.connect(g);g.connect(sfxBus);o.start(start);o.stop(start+len+.01);
    };
    if(kind==='lightning'){
      if(phase==='hit'){
        noise(0,.22,.32,3400,'highpass');noise(.055,.13,.25,1800);noise(.13,.12,.24,4600,'highpass');noise(.21,.14,.19,2800);
        tone(0,160,55,.17,.21,'sawtooth');tone(.035,1550,270,.09,.16,'square');tone(.14,2200,650,.07,.12,'square');
      }else if(phase==='launch'){noise(0,.1,.19,2900,'highpass');tone(0,840,1800,.10,.12,'sawtooth');}
      else{tone(0,220,880,.10,.16,'triangle');noise(.08,.10,.13,2400,'highpass');}
    }else if(kind==='cannon'){
      if(phase==='hit'){noise(0,.32,.29,390,'lowpass');noise(.03,.16,.15,1800);tone(0,115,42,.25,.28,'sine');}
      else if(phase==='launch')tone(0,460,110,.18,.19,'sawtooth');
      else tone(0,160,580,.12,.23);
    }else if(kind==='match'){
      if(phase==='hit'){tone(0,660,880,.14,.13);tone(.055,880,1320,.11,.17);tone(.12,1320,1760,.085,.18);noise(0,.09,.10,4200,'highpass');}
      else tone(0,450,980,.10,.19);
    }else if(kind==='shield'){
      if(phase==='hit'){tone(0,620,290,.17,.24,'triangle');tone(.02,1110,650,.09,.22);noise(0,.13,.15,1700);}
      else{tone(0,260,520,.14,.25);tone(.08,520,780,.09,.22);}
    }else if(kind==='time'){
      tone(0,880,440,.13,.30,'sine');tone(.09,660,330,.10,.34,'sine');noise(.02,.27,.10,900);
    }else if(kind==='conquer'){
      if(phase==='hit'){tone(0,135,62,.20,.24,'triangle');noise(0,.19,.21,700);}
      else{tone(0,175,290,.14,.2,'sawtooth');tone(.1,260,390,.09,.22);}
    }else if(kind==='pocket'){tone(0,680,1020,.10,.1);tone(.07,1020,1360,.07,.12);}
  }

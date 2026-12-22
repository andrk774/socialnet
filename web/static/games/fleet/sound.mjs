// Original synthesised cues. No sound samples, network requests or autoplay.
let context,output,noise;
export function enableSound(on) {
  if(!on && !context)return;
  try {
    if(!context) {
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio)return;
      context=new Audio();
      const limiter=context.createDynamicsCompressor();
      output=context.createGain();
      output.connect(limiter).connect(context.destination);
      noise=context.createBuffer(1,context.sampleRate,context.sampleRate);
      const samples=noise.getChannelData(0);
      for(let j=0;j<samples.length;j++)samples[j]=Math.random()*2-1;
    }
    output.gain.value=on ? .48 : 0;
    if(on && context.state==='suspended')context.resume().catch(()=>{});
  }catch{output=null}
}
function envelope(node,t,d,volume){
  const g=context.createGain();
  g.gain.setValueAtTime(.0001,t);
  g.gain.linearRampToValueAtTime(volume,t+.009);
  g.gain.exponentialRampToValueAtTime(.0001,t+d);
  node.connect(g).connect(output);
}
function tone(t,hz,end,d,vol,type='sine'){
  const osc=context.createOscillator();
  osc.type=type;
  osc.frequency.setValueAtTime(hz,t);
  osc.frequency.exponentialRampToValueAtTime(end,t+d);
  envelope(osc,t,d,vol);
  osc.start(t);osc.stop(t+d);
}
function hiss(t,hz,end,d,vol){
  const src=context.createBufferSource(), filter=context.createBiquadFilter();
  src.buffer=noise;
  filter.type='bandpass';filter.Q.value=.7;
  filter.frequency.setValueAtTime(hz,t);
  filter.frequency.exponentialRampToValueAtTime(end,t+d);
  src.connect(filter);
  envelope(filter,t,d,vol);
  src.start(t);src.stop(t+d);
}
export function play(cue) {
  if (!output || !output.gain.value || context.state==='closed')return;
  const t=context.currentTime+.005;
  if(cue==='ready')tone(t,540,860,.16,.18);
  if(cue==='shuffle')hiss(t,600,3600,.21,.23);
  if(cue==='mark')tone(t,800,480,.1,.12);
  if(cue==='sonar'){
    for(const delay of [0,.24,.48])tone(t+delay,1190,1170,.52,.17/(1+delay*6));
    tone(t,592,590,.68,.1);
  }
  if(cue==='fire'||cue==='salvo'){
    const shots=cue==='salvo'?3:1;
    for(let j=0;j<shots;j++){
      const time=t+j*.102;
      hiss(time,2400,90,.42,.48);
      tone(time,155,36,.38,.48,'triangle');
    }
  }
  if(cue==='splash'){
    hiss(t,560,4300,.42,.42);
    hiss(t+.1,4200,420,.6,.25);
    for(let i=0;i<5;i++)tone(t+.055*i,310+i*40,690+i*90,.09,.05);
  }
  if(cue==='hit'||cue==='sunk'){
    hiss(t,3200,130,.63,.66);
    tone(t,126,40,.54,.42);
    tone(t+.04,760,410,.26,.11,'triangle');
    if(cue==='sunk'){
      hiss(t+.17,560,80,.78,.8);
      tone(t+.22,180,62,.82,.28,'triangle');
      tone(t+.22,238,86,.78,.18);
    }
  }
  if(cue==='won'||cue==='lost'){
    const notes=cue==='won'?[330,415,494,659]:[330,294,247,165];
    notes.forEach((n,i)=>tone(t+i*.15,n,n,.48,.18,'triangle'));
  }
}
let impact,end;
export function silence(){
  clearTimeout(impact);clearTimeout(end);
  enableSound(false);
}
export function combatSound(move,result) {
  play(move.kind);
  if(move.kind!=='sonar'){
    impact=setTimeout(()=>play(move.kills?'sunk':move.hits.length?'hit':'splash'),move.kind==='salvo'?320:185);
  }
  if(result)end=setTimeout(()=>play(result),880);
}

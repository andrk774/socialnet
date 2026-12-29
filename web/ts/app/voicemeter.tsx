import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { useLocale } from "./i18n.js";

export function VoiceMeter({stream,started,stop,cancel}:{
  stream:MediaStream;started:number;stop:()=>void;cancel:()=>void;
}) {
  const en=useLocale()==="en";
  const [seconds,setSeconds]=useState(0);
  const wave=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const timer=setInterval(()=>setSeconds(Math.floor((performance.now()-started)/1000)),250);
    const bars=Array.from(wave.current!.children) as HTMLElement[];
    const reduce=matchMedia("(prefers-reduced-motion: reduce)");
    let ctx:AudioContext|undefined,source:MediaStreamAudioSourceNode|undefined;
    let analyser:AnalyserNode|undefined;
    let tick:number|undefined;
    function release(){
      window.clearInterval(tick);
      source?.disconnect();
      analyser?.disconnect();
      if(ctx)void ctx.close().catch(()=>{});
      ctx=undefined;
    }
    try {
      // Only analyse the existing microphone stream. Never connect it to the speakers.
      ctx=new AudioContext();
      source=ctx.createMediaStreamSource(stream);
      analyser=ctx.createAnalyser();
      analyser.fftSize=2048;
      source.connect(analyser);
      const samples=new Float32Array(analyser.fftSize);
      const history=bars.map(()=>0);
      let peak=0;
      tick=window.setInterval(()=>{
        if(document.hidden||reduce.matches||wave.current?.closest('[data-motion="off"]'))return;
        analyser!.getFloatTimeDomainData(samples);
        let energy=0;
        for(const x of samples)energy+=x*x;
        const rms=Math.sqrt(energy/samples.length);
        peak=Math.max(peak*.70,Math.min(1,Math.sqrt(Math.max(0,rms-.002)*5)));
        history.shift();history.push(peak);
        bars.forEach((bar,i)=>bar.style.transform="scaleY("+(0.12+.88*history[i])+")");
      },65);
      if(ctx.state==="suspended")void ctx.resume().catch(()=>{});
    }catch{release();} // Recording and the timer work without Web Audio.
    return ()=>{clearInterval(timer);release();};
  },[stream,started]);
  return <div class="sn-rec" role="group" aria-label={en?"Voice message":"Голосовое сообщение"}>
    <span class="sn-rec-light" aria-hidden="true"/>
    <div class="sn-rec-info">
      <strong role="status">{en?"Recording":"Идёт запись"}</strong>
      <span role="timer">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")}</span>
    </div>
    <div class="sn-rec-wave" ref={wave} aria-hidden="true">
      {Array.from({length:48},(_,i)=><i key={i}/>)}
    </div>
    <button type="button" onClick={cancel} aria-label={en?"Discard recording":"Отменить запись"}>
      <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
        <path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>
      </svg>
    </button>
    <button type="button" class="sn-rec-stop" onClick={stop} aria-label={en?"Stop recording":"Закончить запись"}><span/></button>
  </div>;
}

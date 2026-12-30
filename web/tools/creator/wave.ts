import WaveSurfer from "wavesurfer.js";
import Regions from "wavesurfer.js/dist/plugins/regions.esm.js";
import Timeline from "wavesurfer.js/dist/plugins/timeline.esm.js";

// Only fetch on request. Bound compressed bytes as well as track duration
// because Web Audio decodes the full track, including on mobile.
async function trackBlob(url:string,signal:AbortSignal):Promise<Blob>{
  const response=await fetch(url,{signal});
  if(!response.ok||!response.body)throw Error();
  const cap=24*1024*1024;
  const reader=response.body.getReader(),chunks:Uint8Array<ArrayBuffer>[]=[];
  let bytes=0;
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      if((bytes+=value.byteLength)>cap){await reader.cancel();throw Error()}
      chunks.push(value);
    }
  } finally {reader.releaseLock()}
  return new Blob(chunks,{type:response.headers.get("Content-Type")||"audio/mpeg"});
}
export interface WaveControl {sync:(offset:number,length:number,limit:number)=>void}

export async function waveform(host:HTMLElement,url:string,signal:AbortSignal,
  onChange:(offset:number,length:number)=>void):Promise<WaveControl>{
  const file=await trackBlob(url,signal);
  signal.throwIfAborted();
  const regions=Regions.create();
  const wave=WaveSurfer.create({container:host,height:68,sampleRate:4000,normalize:true,
    waveColor:"#7395b6",progressColor:"#7395b6",cursorWidth:0,barWidth:2,barGap:2,barRadius:2,
    minPxPerSec:8,interact:false,plugins:[regions, Timeline.create({height:20})]});
  signal.addEventListener("abort",()=>wave.destroy(),{once:true});
  try {
    await wave.loadBlob(file);
    signal.throwIfAborted();
    const duration=wave.getDuration();
    if(!(duration>=.1))throw Error();
    const region=regions.addRegion({start:0,end:Math.min(duration,10),minLength:.1,maxLength:180,
      color:"rgba(13, 164, 150, .24)",drag:true,resize:true});
    let limit=180;
    function sync(offset:number,length:number,max:number){
      limit=Math.min(180,Math.max(.1,max));
      const start=Math.min(Math.max(0,offset),duration-.1);
      const end=Math.min(duration,start+Math.min(limit,Math.max(.1,length)));
      region.maxLength=limit;
      region.setOptions({start,end});
      const x=start/duration*wave.getWrapper().scrollWidth;
      if(x<wave.getScroll()||x>wave.getScroll()+host.clientWidth-16)wave.setScroll(Math.max(0,x-28));
    }
    regions.on("region-updated",r=>{
      const offset=Math.round(r.start*10)/10,length=Math.round((r.end-r.start)*10)/10;
      sync(offset,length,limit);onChange(offset,length);
    });
    return {sync};
  } catch(e) {
    if(!signal.aborted)wave.destroy();
    throw e;
  }
}

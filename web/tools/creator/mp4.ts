import {MP4,Input,UrlSource,Output,BufferTarget,Mp4OutputFormat,
  EncodedPacketSink,EncodedAudioPacketSource,EncodedVideoPacketSource,
  VideoSampleSink,VideoSampleSource,canEncodeVideo} from "mediabunny";

// The library transcodes uploaded video to H.264/AAC. Reuse its AAC packets:
// many browsers can play AAC but cannot encode it using WebCodecs.
export async function remixMP4(picture:string,sound:string,start:number,end:number,signal:AbortSignal,
  progress:(percent:number)=>void):Promise<Blob> {
  const duration=end-start;
  if(!(start>=0&&duration>0&&duration<=180))throw Error();
  signal.throwIfAborted();
  const open=(url:string)=>new Input({formats:[MP4],source:new UrlSource(url,{
    getRetryDelay:()=>null,maxCacheSize:8*1024*1024,parallelism:1
  })});
  const pictureFile=open(picture),soundFile=open(sound);
  const output=new Output({format:new Mp4OutputFormat({fastStart:false}),target:new BufferTarget()});
  const cancel=()=>{pictureFile.dispose();soundFile.dispose();void output.cancel().catch(()=>{})};
  signal.addEventListener("abort",cancel,{once:true});
  try {
    const [video,audio]=await Promise.all([pictureFile.getPrimaryVideoTrack(),soundFile.getPrimaryAudioTrack()]);
    if(!video||!audio||await audio.getCodec()!=="aac"||await video.getCodec()!=="avc")throw Error();
    const videoConfig=await video.getDecoderConfig(),audioConfig=await audio.getDecoderConfig();
    if(!videoConfig||!audioConfig)throw Error();
    const packets=new EncodedPacketSink(video);
    const from=Math.max(0,await video.getFirstTimestamp())+start,to=from+duration;
    const first=await packets.getKeyPacket(from+.0001);
    const copy=first&&Math.abs(first.timestamp-from)<.0002;
    const rotation=await video.getRotation();
    const encoded=copy?new EncodedVideoPacketSource("avc"):null;
    const options={width:await video.getCodedWidth(),height:await video.getCodedHeight(),bitrate:3500000};
    if(!copy&&(!await video.canDecode()||!await canEncodeVideo("avc",options)))throw Error();
    const frames=copy?null:new VideoSampleSource({codec:"avc",bitrate:options.bitrate});
    const music=new EncodedAudioPacketSource("aac");
    output.addVideoTrack(encoded??frames!,{rotation});
    output.addAudioTrack(music);
    await output.start();
    let bytes=0;
    function check(size:number){
      signal.throwIfAborted();
      if((bytes+=size)>112*1024*1024)throw Error();
    }
    async function writeAudio(){
      const sink=new EncodedPacketSink(audio!);
      let base:number|undefined,last=0;
      for await(const packet of sink.packets()){
        if(packet.timestamp<0)continue; // AAC priming
        base??=packet.timestamp;
        const timestamp=packet.timestamp-base;
        if(timestamp>=duration)break;
        check(packet.byteLength);
        last=Math.min(timestamp+packet.duration,duration);
        await music.add(packet.clone({timestamp,duration:last-timestamp}),{decoderConfig:audioConfig!});
      }
      if(!last||last<duration-.12)throw Error();
      music.close();
    }
    async function writeVideo(){
      let last=0,previous=-1;
      const update=(ts:number)=>{
        last=Math.max(last,ts);
        const pct=Math.min(99,Math.floor(last/duration*100));
        if(previous<pct){previous=pct;progress(pct)}
      };
      if(encoded&&first){
        for await(const packet of packets.packets(first)){
          if(packet.timestamp>=to)break;
          const timestamp=Math.max(0,packet.timestamp-from);
          const span=Math.min(duration-timestamp,packet.duration);
          check(packet.byteLength);
          await encoded.add(packet.clone({timestamp,duration:span}),{decoderConfig:videoConfig!});
          update(timestamp+span);
        }
        encoded.close();
      }else if(frames){
        for await(const sample of new VideoSampleSink(video!).samples(from,to)){
          try{
            check(0);
            const timestamp=Math.max(0,sample.timestamp-from);
            if(timestamp>=duration)break;
            sample.setTimestamp(timestamp);
            sample.setDuration(Math.min(duration-timestamp,sample.duration));
            await frames.add(sample);
            update(timestamp+sample.duration);
          } finally {sample.close()}
        }
        frames.close();
      }
      if(!last||last<duration-.2)throw Error();
    }
    await Promise.all([writeAudio(),writeVideo()]);
    signal.throwIfAborted();
    await output.finalize();
    return new Blob([output.target.buffer!],{type:"video/mp4"});
  } catch(e){cancel();throw e}
  finally{
    signal.removeEventListener("abort",cancel);
    pictureFile.dispose();soundFile.dispose();
  }
}

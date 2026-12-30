import {h} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import type {WaveControl} from "../vendor/creator/wave.js";
import {waveModule} from "./creator-modules.js";

type Props={url:string;duration:number;offset:number;length:number;limit:number;change:(offset:number,length:number)=>void};
export function ClipWave(props:Props) {
  const root=useRef<HTMLDivElement>(null),current=useRef(props);
  current.current=props;
  const [enabled,enable]=useState(false),[failed,fail]=useState(false);
  const [wave,setWave]=useState<WaveControl|null>(null);
  useEffect(()=>{
    const host=root.current;
    if(!enabled||!host)return;
    const controller=new AbortController(),{signal}=controller;
    const choose=(offset:number,length:number)=>{
      const p=current.current;
      const from=Math.max(0,Math.min(offset,p.duration-.1));
      const span=Math.min(p.limit,length,p.duration-from);
      if(!signal.aborted&&span>=.099)p.change(Math.round(from*10)/10,Math.floor((span+.0001)*10)/10);
    };
    waveModule().then(mod=>mod.waveform(host,props.url,signal,choose))
      .then(next=>{if(!signal.aborted)setWave(next)})
      .catch(()=>{if(!signal.aborted)fail(true)});
    return ()=>controller.abort();
  },[enabled,props.url]);
  useEffect(()=>{wave?.sync(props.offset,props.length,props.limit)},[wave,props.offset,props.length,props.limit]);
  if(props.duration>600)return <small class="muted">Для трека длиннее 10 минут укажите время в секундах.</small>;
  if(failed)return <small role="status">Волну не удалось загрузить. Выберите фрагмент в полях времени.</small>;
  if(!enabled)return <button type="button" class="ghost" onClick={()=>enable(true)}>Выбрать фрагмент на волне трека</button>;
  return <div class="clip-wave" role="group" aria-label="Фрагмент трека">
    <div ref={root} class="clip-wave-track" />
    <small role="status">{wave?
      `Трек с ${props.offset.toFixed(1)} с · ${Math.max(0,props.length).toFixed(1)} с. Перетащите выделение или потяните за края.`
      :"Загружаем волну трека…"}</small>
  </div>;
}

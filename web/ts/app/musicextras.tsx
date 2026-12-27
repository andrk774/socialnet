import {h,ComponentChildren} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {duration} from "./ui.js";
import type {Track} from "./music.js";

export function FragmentLink({track,elapsed}:{track:Track;elapsed:number}){
 const length=Math.floor(track.duration_sec);
 const [enabled,setEnabled]=useState(false);
 const [start,setStart]=useState(()=>Math.min(length-1,Math.floor(elapsed)));
 const [seconds,setSeconds]=useState(30);
 const end=Math.min(length,start+seconds);
 const url=new URL("/music",location.origin);
 url.searchParams.set("track",track.id);
 if(enabled){url.searchParams.set("start",String(start));url.searchParams.set("end",String(end))}
 return <div class="deck-share">
  <p>{track.artist} — {track.title}</p>
  {length>1&&<label><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.currentTarget.checked)}/> Поделиться фрагментом</label>}
  {enabled&&<fieldset>
   <legend>{duration(start)} — {duration(end)}</legend>
   <label>Начало<input type="range" min={0} max={length-1} step={1} value={start} onInput={e=>setStart(+e.currentTarget.value)}/></label>
   <label>Длительность<select value={seconds} onChange={e=>setSeconds(+e.currentTarget.value)}>
     {[10,15,30,60,90].map(n=><option key={n} value={n}>{n} с</option>)}
   </select></label>
  </fieldset>}
  <label>Ссылка на трек<input readOnly value={url.href} onFocus={e=>e.currentTarget.select()}/></label>
  <p class="muted">Скопируйте ссылку. Получателю нужен доступ к треку в SocialNet.</p>
 </div>
}

export const presets:Record<string,number[]>={
 "Ровный":[0,0,0],"Больше баса":[4,0,-1],"Вокал":[-2,3,-1],"Рок":[3,-1,3],"Лаунж":[2,0,-2],"Электроника":[4,-1,3],"Джаз":[2,1,2]
};

// A local cover never leaves this browser or replaces the uploader's artwork.
export function MotionCover({user,track,playing,poster,children,frame=art=>art}:{children:ComponentChildren;frame?:(art:ComponentChildren)=>ComponentChildren;user:number;track:string;playing:boolean;poster?:string}){
 const key="/offline/motion/"+encodeURIComponent(track),name="sn-motion-"+user;
 const [clip,setClip]=useState({key,src:""}),[message,setMessage]=useState(""),[version,reload]=useState(0);
 const url=clip.key===key?clip.src:"";
 const [motion,setMotion]=useState(()=>!matchMedia("(prefers-reduced-motion: reduce)").matches);
 const video=useRef<HTMLVideoElement>(null);
 useEffect(()=>{
  let active=true,src="";
  setClip({key,src:""});setMessage("");
  if(typeof caches!=="undefined")void caches.open(name).then(c=>c.match(key)).then(r=>r?.blob()).then(blob=>{
   if(blob&&active){src=URL.createObjectURL(blob);setClip({key,src})}
  }).catch(()=>{});
  return()=>{active=false;if(src)URL.revokeObjectURL(src)};
 },[version,key,name]);
 useEffect(()=>{
  const el=video.current;
  if(!el||!url)return;
  if(playing&&motion){el.muted=true;void el.play().catch(()=>{})}else el.pause();
 },[url,playing,motion]);
 async function change(file:File|null){
  setMessage("");
  if(file&&(!["video/mp4","video/webm"].includes(file.type)||file.size>15*1024*1024)){
   setMessage("Выберите MP4 или WebM до 15 МБ.");return;
  }
  try{
   const cache=await caches.open(name);
   if(file)await cache.put(key,new Response(file,{headers:{"Content-Type":file.type}}));
   else await cache.delete(key);
   reload(n=>n+1);
  }catch{setMessage("Не удалось сохранить обложку в этом браузере.")}
 }
 return <div style="display:contents">
  {frame(url?<div class="deck-large-cover">
   <video ref={video} src={url} poster={poster} loop muted playsInline aria-label="Видеообложка" style="width:100%;height:100%;object-fit:cover" onError={()=>setMessage("Не удалось воспроизвести видеообложку.")}/>
  </div>:children)}
  <details>
   <summary>Видеообложка на этом устройстве</summary>
   <label>MP4 или WebM до 15 МБ · только для этого аккаунта в браузере
    <input type="file" accept="video/mp4,video/webm" onChange={e=>{const f=e.currentTarget.files?.[0];if(f)void change(f)}}/>
   </label>
   {url&&<button class="ghost" onClick={()=>setMotion(!motion)}>{motion?"Остановить анимацию":"Включить анимацию"}</button>}
   {url&&<button class="ghost" onClick={()=>void change(null)}>Удалить видеообложку</button>}
   {message&&<p role="status">{message}</p>}
  </details>
 </div>
}

import {h} from "../vendor/preact/index.js";
import {useState,useEffect} from "../vendor/preact/hooks.js";
import {get,del,PostVideo} from "./api.js";
import {ErrorLine,useLoad} from "./ui.js";
import {Video} from "./posts.js";
export function VideoHistory({open,onQueue}:{open?:(v:PostVideo,t:number)=>void;onQueue?:(q:{items:PostVideo[];busy:boolean;retry?:()=>void})=>void}={}){
 const list=useLoad(()=>get<{items:{video:PostVideo;position:number}[]}>("/video-history"),[]);
 useEffect(()=>{
  onQueue?.({items:list.data?.items.map(row=>row.video).filter(v=>v.mp4_url||v.hls_url)??[],busy:!list.data&&!list.error,retry:list.error?list.reload:undefined});
 },[list.data,list.error]);
 const [error,setError]=useState<unknown>(null);
 return <section><h2>История просмотра</h2><p>Здесь показаны последние 100 видео. При очистке удалятся история, сохранённые позиции и данные о просмотре клипов. Они перестанут влиять на рекомендации.</p><button onClick={()=>{if(confirm("Удалить историю видео, позиции и данные о просмотре клипов?"))void del("/video-history").then(list.reload,setError)}}>Очистить историю</button><ErrorLine error={error??list.error}/>{list.data?.items.length===0&&<p>Вы ещё не смотрели видео.</p>}{list.data?.items.map(({video:v,position})=><article class="post" key={v.id}><h3>{v.title}</h3><p>Остановились на {Math.floor(position/60)}:{String(Math.floor(position%60)).padStart(2,"0")}</p>{open?<button type="button" class="video-thumbnail" onClick={()=>open(v,position)} aria-label={`Смотреть: ${v.title}`}>{v.poster_url&&<img src={v.poster_url} loading="lazy" alt=""/>}<span class="video-play" aria-hidden="true">▶</span></button>:<Video src={v.hls_url} mp4={v.mp4_url} poster={v.poster_url} title={v.title}/>}</article>)}</section>
}

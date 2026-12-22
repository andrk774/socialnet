import {h} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {get,del} from "./api.js";
import {ErrorLine,useLoad} from "./ui.js";
import {Video} from "./posts.js";
export function VideoHistory(){
 const list=useLoad(()=>get<{items:{video:{id:string;title:string;hls_url:string;mp4_url:string;poster_url:string};position:number}[]}>("/video-history"),[]);
 const [error,setError]=useState<unknown>(null);
 return <section><h2>История просмотра</h2><p>Здесь показаны последние 100 видео. При очистке удалятся история, сохранённые позиции и данные о просмотре клипов. Они перестанут влиять на рекомендации.</p><button onClick={()=>{if(confirm("Удалить историю видео, позиции и данные о просмотре клипов?"))void del("/video-history").then(list.reload,setError)}}>Очистить историю</button><ErrorLine error={error??list.error}/>{list.data?.items.length===0&&<p>Вы ещё не смотрели видео.</p>}{list.data?.items.map(({video:v,position})=><article class="post" key={v.id}><h3>{v.title}</h3><p>Остановились на {Math.floor(position/60)}:{String(Math.floor(position%60)).padStart(2,"0")}</p><Video src={v.hls_url} mp4={v.mp4_url} poster={v.poster_url} title={v.title}/></article>)}</section>
}

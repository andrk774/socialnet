import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get,saveFile } from "./api.js";
import { useMe } from "./session.js";
import { ErrorLine,useLoad } from "./ui.js";
import { StudioVideo } from "./studiovideo.js";
import { Composer } from "./posts.js";
import { ScheduledPage } from "./library.js";
import { VideosPage } from "./uploads.js";
import { VideoHistory } from "./videohistory.js";
interface Studio {followers:number;posts:{id:number;video_ids?:string[];text:string;created_at:string;views:number;reactions:number;comments:number;saves:number}[];videos:{id:string;title:string;status:string;views:number;watched_seconds:number;reached_25:number;reached_50:number;reached_90:number}[]}
function PublicationStats({studio,id,refresh,close}: {studio:Studio;id:number;refresh:()=>void;close:()=>void}){
 const post=studio.posts.find(p=>p.id===id);
 return <section class="studio-result" aria-label="Статистика публикации">
   <div class="row"><a href={`/p/${id}`}>Запись № {id} ↗</a>
     <button class="ghost" onClick={refresh}>Обновить статистику</button>
     <button class="ghost" onClick={close}>Свернуть</button>
   </div>
   {post&&<div>
     <p class="studio-copy">{post.text}</p>
     <dl>{[["Просмотры",post.views],["Реакции",post.reactions],["Комментарии",post.comments],["Сохранения",post.saves]].map(([label,value])=><div><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
     {post.video_ids?.map(vid=>{
       const video=studio.videos.find(v=>v.id===vid);
       return <details key={vid}>
         <summary>{video?.title || "Видео"} · статистика и субтитры</summary>
         {video&&<p>По всему видео · просмотров {video.views}, минут просмотра {Math.round(video.watched_seconds/60)}. Отметки 25%, 50% и 90% достигли {video.reached_25}, {video.reached_50} и {video.reached_90} зрителей. Перемотка учитывается.</p>}
         <StudioVideo id={vid}/>
       </details>
     })}
   </div>}
 </section>;
}
export function AuthorStudio(){
 const me=useMe();const [community,setCommunity]=useState(0);const [tab,setTab]=useState("posts");const [error,setError]=useState<unknown>(null);
 const [selected,setSelected]=useState(0);
 const path=`/author-studio${community?`?community_id=${community}`:""}`;const data=useLoad(()=>get<Studio>(path),[path]);
 const groups=useLoad(()=>get<{items:{id:number;name:string;my_role:string}[]}>("/communities?limit=100"),[]);
 return <section class="author-studio"><h1>Кабинет автора</h1><nav class="row"><a href="/studio/insights">Аудитория, соавторы и товары</a><a href="/collections">Коллекции</a><a href="/live">Эфиры</a><a href="/photos">Фотографии</a></nav>
 <label>Публикации<select value={community} onChange={e=>{setSelected(0);setCommunity(+e.currentTarget.value)}}><option value={0}>Личная страница</option>{groups.data?.items.filter(c=>["owner","admin","moderator","editor"].includes(c.my_role)).map(c=><option value={c.id}>{c.name}</option>)}</select></label>
 <ErrorLine error={error??data.error}/><p>Подписчиков / участников: {data.data?.followers??"…"}</p>
 <div class="row">{[["posts","Публикации"],["calendar","Календарь"],["media","Медиатека"],["history","История просмотра"],["analytics","Видеоаналитика"]].map(([key,title])=><button class={tab===key?"chip active":"chip"} onClick={()=>setTab(key)}>{title}</button>)}</div>
 {tab==="history"&&<VideoHistory/>}
 {tab==="posts"&&<div><Composer studio key={community} communityId={community||undefined} onPosted={p=>{setSelected(p.id);data.reload()}}/>
 {selected>0 && data.data && <PublicationStats key={selected} studio={data.data} id={selected} refresh={data.reload} close={()=>setSelected(0)}/>}<button onClick={()=>saveFile(`${path}${community?"&":"?"}format=csv`,"author-posts.csv").catch(setError)}>Экспорт CSV</button>
 <p class="hint">Последние 500 публикаций. Просмотры — уникальные зарегистрированные читатели с момента включения учёта; собственные просмотры исключены.</p>
 <div style={{overflowX:"auto"}}><table><thead><tr><th>Запись</th><th>Просмотры</th><th>Реакции</th><th>Комментарии</th><th>Сохранения</th></tr></thead><tbody>{data.data?.posts.map(p=><tr><td><a href={`/p/${p.id}`}>{p.text.slice(0,100)||`Запись ${p.id}`}</a><br/>{new Date(p.created_at).toLocaleString()}<br/><button class="link" onClick={()=>{setSelected(p.id);requestAnimationFrame(()=>document.querySelector(".studio-result")?.scrollIntoView({block:"nearest"}))}}>Открыть статистику</button></td><td>{p.views}</td><td>{p.reactions}</td><td>{p.comments}</td><td>{p.saves}</td></tr>)}</tbody></table></div></div>}
 {tab==="calendar"&&<ScheduledPage key={community} communityId={community||undefined}/>}
 {tab==="media"&&me&&<VideosPage userId={me.id}/>}
 {tab==="analytics"&&<div><p>Видео личной медиатеки. Время просмотра приблизительное. Пороги показывают достижение позиции, включая перемотку, а не непрерывный просмотр.</p><div style={{overflowX:"auto"}}><table><thead><tr><th>Видео</th><th>Статус</th><th>Просмотры</th><th>Минуты</th><th>25%</th><th>50%</th><th>90%</th></tr></thead><tbody>{data.data?.videos.map(v=><tr><td>{v.title}</td><td>{v.status}</td><td>{v.views}</td><td>{Math.round(v.watched_seconds/60)}</td><td>{v.reached_25}</td><td>{v.reached_50}</td><td>{v.reached_90}</td></tr>)}</tbody></table></div></div>}
 </section>
}

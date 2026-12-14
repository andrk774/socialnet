import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get,saveFile } from "./api.js";
import { useMe } from "./session.js";
import { ErrorLine,useLoad } from "./ui.js";
import { Composer } from "./posts.js";
import { ScheduledPage } from "./library.js";
import { VideosPage } from "./uploads.js";
import { VideoHistory } from "./videohistory.js";
interface Studio {followers:number;posts:{id:number;text:string;created_at:string;views:number;reactions:number;comments:number;saves:number}[];videos:{id:string;title:string;status:string;views:number;watched_seconds:number;reached_25:number;reached_50:number;reached_90:number}[]}
export function AuthorStudio(){
 const me=useMe();const [community,setCommunity]=useState(0);const [tab,setTab]=useState("posts");const [error,setError]=useState<unknown>(null);
 const path=`/author-studio${community?`?community_id=${community}`:""}`;const data=useLoad(()=>get<Studio>(path),[path]);
 const groups=useLoad(()=>get<{items:{id:number;name:string;my_role:string}[]}>("/communities?limit=100"),[]);
 return <section><h1>Кабинет автора</h1><nav class="row"><a href="/studio/insights">Аудитория, соавторы и товары</a><a href="/collections">Коллекции</a><a href="/live">Эфиры</a><a href="/photos">Фотографии</a></nav>
 <label>Публикации<select value={community} onChange={e=>setCommunity(+e.currentTarget.value)}><option value={0}>Личная страница</option>{groups.data?.items.filter(c=>["owner","admin","moderator","editor"].includes(c.my_role)).map(c=><option value={c.id}>{c.name}</option>)}</select></label>
 <ErrorLine error={error??data.error}/><p>Подписчиков / участников: {data.data?.followers??"…"}</p>
 <div class="row">{[["posts","Публикации"],["calendar","Календарь"],["media","Медиатека"],["history","История просмотра"],["analytics","Видеоаналитика"]].map(([key,title])=><button class={tab===key?"chip active":"chip"} onClick={()=>setTab(key)}>{title}</button>)}</div>
 {tab==="history"&&<VideoHistory/>}
 {tab==="posts"&&<div><Composer key={community} communityId={community||undefined} onPosted={()=>data.reload()}/><button onClick={()=>saveFile(`${path}${community?"&":"?"}format=csv`,"author-posts.csv").catch(setError)}>Экспорт CSV</button>
 <p class="hint">Последние 500 публикаций. Просмотры — уникальные зарегистрированные читатели с момента включения учёта; собственные просмотры исключены.</p>
 <div style={{overflowX:"auto"}}><table><thead><tr><th>Запись</th><th>Просмотры</th><th>Реакции</th><th>Комментарии</th><th>Сохранения</th></tr></thead><tbody>{data.data?.posts.map(p=><tr><td><a href={`/p/${p.id}`}>{p.text.slice(0,100)||`Запись ${p.id}`}</a><br/>{new Date(p.created_at).toLocaleString()}</td><td>{p.views}</td><td>{p.reactions}</td><td>{p.comments}</td><td>{p.saves}</td></tr>)}</tbody></table></div></div>}
 {tab==="calendar"&&<ScheduledPage key={community} communityId={community||undefined}/>}
 {tab==="media"&&me&&<VideosPage userId={me.id}/>}
 {tab==="analytics"&&<div><p>Видео личной медиатеки. Время просмотра приблизительное. Пороги показывают достижение позиции, включая перемотку, а не непрерывный просмотр.</p><div style={{overflowX:"auto"}}><table><thead><tr><th>Видео</th><th>Статус</th><th>Просмотры</th><th>Минуты</th><th>25%</th><th>50%</th><th>90%</th></tr></thead><tbody>{data.data?.videos.map(v=><tr><td>{v.title}</td><td>{v.status}</td><td>{v.views}</td><td>{Math.round(v.watched_seconds/60)}</td><td>{v.reached_25}</td><td>{v.reached_50}</td><td>{v.reached_90}</td></tr>)}</tbody></table></div></div>}
 </section>
}

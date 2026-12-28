import {h,Fragment} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {get,post,put,del,Page,Post,PostVideo} from "./api.js";
import {Avatar,Empty,ErrorLine,Loading,duration} from "./ui.js";
import {JourneyPlayer} from "./videojourney.js";
import {ClipEditor} from "./clipeditor.js";
import {VideoDetails} from "./videodetails.js";
import {VideosPage} from "./uploads.js";
import {FeedPreferences,reasonText} from "./feedprefs.js";
import {VideoHistory} from "./videohistory.js";
import {Icon} from "./shellparts.js";
import {navigate,usePath} from "./router.js";
import {useLocale} from "./i18n.js";
import {Cinema} from "./cinema.js";

export function VideoHub({userId}:{userId:number}) {
 const path=usePath(),params=new URLSearchParams(path.split("?")[1]??""),requested=params.get("tab")??"all";
 const english=useLocale()==="en";
 const tab=params.get("cinema")==="1"?"cinema":["all","recommended","subscriptions","saved","history","mine"].includes(requested)?requested:"all";
 const [q,setQ]=useState(""),[search,setSearch]=useState(""),[topic,setTopic]=useState("");
 const [selected,setSelected]=useState<PostVideo|null>(null),[error,setError]=useState<unknown>(null),[saved,setSaved]=useState<Record<string,boolean>>({}),[saving,setSaving]=useState(false),[revision,setRevision]=useState(0);
 const dialog=useRef<HTMLDialogElement>(null);const direct=params.get("video");
 useEffect(()=>{let alive=true;setSelected(null);setError(null);if(!direct){dialog.current?.close();return}
 if(!/^[0-9a-f-]{36}$/i.test(direct)){setError(new Error("Некорректная ссылка на видео"));return}
 void get<PostVideo&{status?:string}>(`/videos/${direct}`).then(v=>{if(!alive)return;if(v.status&&v.status!=="ready"){setError(new Error("Видео ещё не готово к просмотру"));return}setSelected(v)},e=>{if(alive)setError(e)});return()=>{alive=false}},[direct]);
 function open(v:PostVideo){const next=new URLSearchParams(params);next.delete("t");next.set("video",v.id);navigate(`/videos?${next}`)}
 function closed(){setSelected(null);if(direct){const next=new URLSearchParams(params);next.delete("video");next.delete("t");navigate(`/videos${next.size?"?"+next:""}`)}}
 useEffect(()=>{if(!selected)return;let alive=true;dialog.current?.showModal();dialog.current?.scrollTo(0,0);void get<{saved:boolean}>(`/videos/${selected.id}/saved`).then(data=>{if(alive)setSaved(old=>({...old,[selected.id]:data.saved}))},e=>{if(alive)setError(e)});return()=>{alive=false}},[selected]);
 async function save(v:PostVideo){if(saving)return;setSaving(true);setError(null);try{const remove=saved[v.id];if(remove===undefined)return;if(remove)await del(`/videos/${v.id}/saved`);else await put(`/videos/${v.id}/saved`,{});setSaved(old=>({...old,[v.id]:!remove}));setRevision(old=>old+1)}catch(e){setError(e)}finally{setSaving(false)}}
 return <section class="video-hub"><header class="hub-heading"><div><span class="eyebrow">СМОТРИТЕ И ОТКРЫВАЙТЕ</span><h1>Видео</h1><p class="muted">Публикации авторов, ваши подписки и любимые видео</p></div><a class="primary" href="/videos?tab=mine"><Icon name="upload"/>Мои видео</a></header>
 <nav class="hub-tabs" aria-label="Разделы видео">{[["all","Главная"],["recommended","Для вас"],["cinema",english?"Cinema":"Кино"],["subscriptions","Подписки"],["saved","Смотреть позже"],["history","История"],["mine","Мои видео"]].map(([id,label])=><button class={tab===id?"active":""} aria-pressed={tab===id} onClick={()=>navigate(id==="cinema"?"/videos?cinema=1":`/videos?tab=${id}`)}>{label}</button>)}</nav>
 <ErrorLine error={error}/>{tab==="cinema"?<Cinema country={params.get("country")} english={english}/>:tab==="mine"?<><ClipEditor userId={userId}/><VideosPage userId={userId}/></>:tab==="history"?<VideoHistory/>:<>
 <form class="hub-search" onSubmit={e=>{e.preventDefault();setSearch(q.trim())}}><Icon name="search"/><input aria-label="Поиск видео" maxLength={64} placeholder="Название видео или текст публикации" value={q} onInput={e=>setQ(e.currentTarget.value)}/><button class="ghost">Найти</button></form>
 <nav class="hub-topics" aria-label="Темы видео">{["","музыка","путешествия","технологии","спорт","игры"].map(t=><button aria-pressed={topic===t} onClick={()=>setTopic(t)}>{t||"Все темы"}</button>)}</nav>
 {tab==="recommended"&&<details class="video-recommendation-settings">
  <summary>Как подобраны видео и как изменить рекомендации</summary>
  <p>Учитываем ваши интересы, подписки, историю просмотра и «Смотреть позже». В каждой группе свежих публикаций чередуем авторов. Темы и скрытые публикации общие с рекомендациями в ленте.</p>
  <FeedPreferences onSaved={()=>setRevision(n=>n+1)}/>
 </details>}
 <VideoFeed key={`${revision}:${tab}:${search}:${topic}:${params.get("author")??""}`} mode={tab} search={search} topic={topic} author={params.get("author")??""} open={open}/>
 </>}
 <dialog class="video-viewer hub-viewer" ref={dialog} aria-label="Просмотр видео" onClose={closed} onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close()}}><button class="music-dialog-close" aria-label="Закрыть видео" onClick={()=>dialog.current?.close()}>×</button>{selected&&<><JourneyPlayer key={selected.id} selected={selected} start={Number(params.get("t"))} open={open} onView={()=>{void post(`/videos/${selected.id}/view`).catch(setError)}}/><VideoDetails key={selected.id} player={()=>dialog.current?.querySelector<HTMLVideoElement>(".video-journey .video-stage video")??null} length={selected.duration_sec} id={selected.id} saved={saved[selected.id]} saving={saving} onSave={()=>void save(selected)}/><ErrorLine error={error}/></>}</dialog>
 </section>;
}
function VideoFeed({mode,search,topic,author,open}:{mode:string;search:string;topic:string;author:string;open:(v:PostVideo)=>void}){
 const [items,setItems]=useState<Post[]>([]),[next,setNext]=useState<number|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState<unknown>(null);
 const alive=useRef(true),pending=useRef(false);
 async function load(before?:number){if(pending.current)return;pending.current=true;setLoading(true);setError(null);try{const data=await get<Page<Post>>(`/video-feed?mode=${mode}&q=${encodeURIComponent(search)}&topic=${encodeURIComponent(topic)}${author?`&author=${encodeURIComponent(author)}`:""}${before?`&before=${before}`:""}&limit=24`);if(alive.current){setItems(old=>before?[...old,...data.items]:data.items);setNext(data.next_cursor)}}catch(e){if(alive.current)setError(e)}finally{pending.current=false;if(alive.current)setLoading(false)}}
 useEffect(()=>{void load();return()=>{alive.current=false}},[]);
 const [hidden,setHidden]=useState<number[]>([]);
 const [updating,setUpdating]=useState(false),[feedbackError,setFeedbackError]=useState<unknown>(null);
 async function hide(id:number,exclude:boolean){
  if(updating)return;
  setFeedbackError(null);setUpdating(true);
  try{
   const url=`/posts/${id}/recommendation-hide`;
   if(exclude)await put(url,{});else await del(url);
   if(alive.current)setHidden(ids=>exclude?[...ids,id]:ids.filter(x=>x!==id));
  }catch(e){if(alive.current)setFeedbackError(e)}
  finally{if(alive.current)setUpdating(false)}
 }
 const [filter,setFilter]=useState("");
 const source=(p:Post)=>p.community?"c"+p.community.id:"u"+p.author.id;
 const authors=new Map(items.map(p=>[source(p),p.community?.name??[p.author.first_name,p.author.last_name].join(" ")]));
 const seen=new Set<string>();
 return <><ErrorLine page={!items.length && error?"video":undefined} error={error||feedbackError}/>
 {mode==="subscriptions"&&authors.size>0&&<nav aria-label="Видео по подпискам" class="video-creators">
  <button class="chip" aria-pressed={!filter} onClick={()=>setFilter("")}>Все подписки</button>
  {Array.from(authors,([id,name])=><button key={id} class="chip" aria-pressed={filter===id} onClick={()=>setFilter(id)}>{name}</button>)}
 </nav>}
 <div class="video-grid hub-video-grid">{items.filter(p=>!filter||source(p)===filter).flatMap(p=>hidden.includes(p.id)?
  [<article key={p.id} class="video-card video-recommendation-undo" role="status">
   <p>Публикация скрыта из рекомендаций ленты и видео.</p>
   <button class="link" disabled={updating} onClick={()=>void hide(p.id,false)}>Отменить</button>
  </article>]:p.videos.filter(v=>{if(seen.has(v.id))return false;seen.add(v.id);return true}).map(v=><article class="video-card" key={v.id}><button class="video-thumbnail" onClick={()=>open(v)} aria-label={`Смотреть: ${v.title}`}><img src={v.poster_url} loading="lazy" alt=""/><span class="video-play" aria-hidden="true">▶</span><span class="video-duration">{duration(v.duration_sec)}</span></button><div class="hub-video-caption"><a href={`/videos?author=${p.author.id}`} aria-label="Видео автора"><Avatar user={p.author} size={36}/></a><div><button class="link hub-video-title" onClick={()=>open(v)}>{v.title}</button><a class="muted" href={p.community?`/c/${p.community.slug}`:`/u/${p.author.username}`}>{p.community?.name??`${p.author.first_name} ${p.author.last_name}`}</a><a class="muted" href={`/p/${p.id}`}>Открыть публикацию</a>
 {mode==="recommended"&&<>
  {p.recommendation_reason&&<small>{reasonText(p.recommendation_reason)}</small>}
  <button class="link" disabled={updating} onClick={()=>void hide(p.id,true)}>Скрыть публикацию из рекомендаций</button>
 </>}
 </div></div></article>))}</div>{loading&&<Loading/>}{!loading&&!error&&!items.length&&<Empty>{mode==="saved"?"Сохраните видео кнопкой «Смотреть позже» в плеере.":mode==="subscriptions"?"У ваших подписок пока нет видео. Откройте главную или найдите сообщество по интересам.":"По этим условиям пока нет опубликованных видео. Попробуйте другую тему или поиск."}</Empty>}{!loading&&(next!==null||error)&&<button class="ghost" onClick={()=>void load(next??undefined)}>{error?"Повторить":"Показать ещё"}</button>}</>;
}

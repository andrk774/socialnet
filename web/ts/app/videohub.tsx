import {h,Fragment} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {ApiError,get,post,put,del,Page,Post,PostVideo} from "./api.js";
import {Avatar,Empty,ErrorLine,Loading,duration,useLoad} from "./ui.js";
import {JourneyPlayer,VideoSwitcher} from "./videojourney.js";
import {ClipEditor} from "./clipeditor.js";
import {VideoDetails} from "./videodetails.js";
import {VideosPage} from "./uploads.js";
import {FeedPreferences,reasonText} from "./feedprefs.js";
import {VideoHistory} from "./videohistory.js";
import {Icon} from "./shellparts.js";
import {useLocale} from "./i18n.js";
import {navigate,usePath} from "./router.js";

type Queue={items:PostVideo[];busy:boolean;retry?:()=>void;more?:()=>void};
const playable=(v:PostVideo&{status?:string})=>(!v.status||v.status==="ready")&&!!(v.mp4_url||v.hls_url);
const validId=(value:string)=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);

export function VideoHub({userId}:{userId:number}) {
 const path=usePath(),params=new URLSearchParams(path.split("?")[1]??""),requested=params.get("tab")??"all";
 const tab=["all","recommended","subscriptions","saved","history","mine"].includes(requested)?requested:"all";
 const [q,setQ]=useState(""),[search,setSearch]=useState(""),[topic,setTopic]=useState("");
 const [selected,setSelected]=useState<PostVideo|null>(null),[error,setError]=useState<unknown>(null),[saved,setSaved]=useState<Record<string,boolean>>({}),[saving,setSaving]=useState(false),[revision,setRevision]=useState(0);
 const en=useLocale()==="en";
 const dialog=useRef<HTMLDialogElement>(null);
 const direct=params.get("video")?.toLowerCase()||"";
 const [reload,retry]=useState(0),[loadError,setLoadError]=useState<unknown>(null);
 const [queue,setQueue]=useState<Queue>({items:[],busy:true});
 const [savedError,setSavedError]=useState<unknown>(null),[savedAttempt,retrySaved]=useState(0);
 const [first,setFirst]=useState<PostVideo|null>(null);
 const current=selected?.id===direct?selected:null;
 // Only fall back to recommendations for an unfiltered direct link. Never
 // mix the user's saved list, history or search results with another feed.
 const suggest=!!direct&&tab==="all"&&!search&&!topic&&!params.get("author")&&
   !queue.busy&&!queue.more&&!queue.retry&&queue.items.length<2&&
   (!queue.items.length||queue.items[0].id===(first?.id??direct));
 const extra=useLoad(()=>suggest?get<Page<Post>>("/video-feed?mode=recommended&limit=12"):Promise.resolve(null),[suggest]);
 const combined=new Map<string,PostVideo>();
 if(first&&!queue.items.some(v=>v.id===first.id))combined.set(first.id,first);
 queue.items.forEach(v=>combined.set(v.id,v));
 if(suggest)extra.data?.items.forEach(p=>p.videos.filter(playable).forEach(v=>combined.set(v.id,v)));
 const items=Array.from(combined.values());
 useEffect(()=>{
   let alive=true;
   setSelected(null);setError(null);setLoadError(null);
   if(!direct){setFirst(null);dialog.current?.close();return}
   if(!dialog.current?.open)dialog.current?.showModal();
   dialog.current?.scrollTo(0,0);
   if(!validId(direct)){setLoadError(new ApiError(422,"invalid_video_link",en?"Invalid video link":"Некорректная ссылка на видео"));return}
   void get<PostVideo&{status?:string}>(`/videos/${direct}`).then(v=>{
     if(!alive)return;
     if(v.id!==direct||!playable(v)){setLoadError(new ApiError(409,"video_unavailable",en?"Video is unavailable":"Видео пока недоступно для просмотра"));return}
     setFirst(old=>old??v);setSelected(v);
   },e=>{if(alive)setLoadError(e)});
   return()=>{alive=false}
 },[direct,reload]);
 function open(v:PostVideo,start=0){
   const next=new URLSearchParams(params);next.delete("t");if(start>0)next.set("t",String(start));
   next.set("video",v.id);navigate(`/videos?${next}`);
 }
 function closed(){
   if(dialog.current?.open||!direct)return;
   const next=new URLSearchParams(params);next.delete("video");next.delete("t");
   navigate(`/videos${next.size?"?"+next:""}`);
 }
 useEffect(()=>{
   setSavedError(null);
   if(!current)return;
   let alive=true;
   void get<{saved:boolean}>(`/videos/${current.id}/saved`).then(data=>{
     if(alive)setSaved(old=>({...old,[current.id]:data.saved}))
   },e=>{if(alive)setSavedError(e)});
   return()=>{alive=false}
 },[current,savedAttempt]);
 async function save(v:PostVideo){if(saving)return;setSaving(true);setError(null);try{const remove=saved[v.id];if(remove===undefined)return;if(remove)await del(`/videos/${v.id}/saved`);else await put(`/videos/${v.id}/saved`,{});setSaved(old=>({...old,[v.id]:!remove}));if(tab==="saved")setRevision(old=>old+1)}catch(e){if(new URLSearchParams(location.search).get("video")===v.id)setError(e)}finally{setSaving(false)}}
 return <section class="video-hub"><header class="hub-heading"><div><span class="eyebrow">СМОТРИТЕ И ОТКРЫВАЙТЕ</span><h1>Видео</h1><p class="muted">Публикации авторов, ваши подписки и любимые видео</p></div><a class="primary" href="/videos?tab=mine"><Icon name="upload"/>Мои видео</a></header>
 <nav class="hub-tabs" aria-label="Разделы видео">{[["all","Главная"],["recommended","Для вас"],["subscriptions","Подписки"],["saved","Смотреть позже"],["history","История"],["mine","Мои видео"]].map(([id,label])=><button class={tab===id?"active":""} aria-pressed={tab===id} onClick={()=>navigate(`/videos?tab=${id}`)}>{label}</button>)}</nav>
 {!direct&&<ErrorLine error={error}/>}{tab==="mine"?<><ClipEditor userId={userId}/><VideosPage userId={userId} open={open} onQueue={setQueue}/></>:tab==="history"?<VideoHistory open={open} onQueue={setQueue}/>:<>
 <form class="hub-search" onSubmit={e=>{e.preventDefault();setSearch(q.trim())}}><Icon name="search"/><input aria-label="Поиск видео" maxLength={64} placeholder="Название видео или текст публикации" value={q} onInput={e=>setQ(e.currentTarget.value)}/><button class="ghost">Найти</button></form>
 <nav class="hub-topics" aria-label="Темы видео">{["","музыка","путешествия","технологии","спорт","игры"].map(t=><button aria-pressed={topic===t} onClick={()=>setTopic(t)}>{t||"Все темы"}</button>)}</nav>
 {tab==="recommended"&&<details class="video-recommendation-settings">
  <summary>Как подобраны видео и как изменить рекомендации</summary>
  <p>Учитываем ваши интересы, подписки, историю просмотра и «Смотреть позже». В каждой группе свежих публикаций чередуем авторов. Темы и скрытые публикации общие с рекомендациями в ленте.</p>
  <FeedPreferences onSaved={()=>setRevision(n=>n+1)}/>
 </details>}
 <VideoFeed key={`${revision}:${tab}:${search}:${topic}:${params.get("author")??""}`} mode={tab} search={search} topic={topic} author={params.get("author")??""} open={open} onQueue={setQueue}/>
 </>}
 <dialog class="video-viewer hub-viewer" ref={dialog} aria-label={en?"Watch video":"Просмотр видео"} onClose={closed}
  onClick={e=>{if(e.target===e.currentTarget&&e.target instanceof HTMLDialogElement){
    const box=e.target.getBoundingClientRect();
    if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)e.target.close();
  }}}>
  <header class="watch-header">
   <span>{en?"Video":"Видео"}</span>
   {current&&items.length>1&&items.some(v=>v.id===direct)&&<small>{items.findIndex(v=>v.id===direct)+1} / {items.length}</small>}
   <button class="music-dialog-close" aria-label={en?"Close video":"Закрыть видео"} onClick={()=>dialog.current?.close()}>×</button>
  </header>
  {direct&&<>
   {current?<JourneyPlayer key={direct} selected={current} start={Number(params.get("t"))} onView={()=>{void post(`/videos/${direct}/view`).catch(e=>{if(new URLSearchParams(location.search).get("video")===direct)setError(e)})}}/>:
    <div class="watch-loading">{loadError?<div role="alert"><ErrorLine error={loadError}/>{validId(direct)&&<button class="ghost" onClick={()=>retry(n=>n+1)}>{en?"Try again":"Повторить загрузку"}</button>}</div>:<Loading/>}</div>}
   <VideoSwitcher items={items} id={direct} open={open} more={queue.more}
    busy={queue.busy||(suggest&&!extra.data&&!extra.error)} retry={suggest&&extra.error?extra.reload:queue.retry}/>
   {current&&!!savedError&&<button class="ghost" onClick={()=>retrySaved(n=>n+1)}>
    {en?"Retry loading Watch later":"Повторить загрузку «Смотреть позже»"}
   </button>}
   {current&&<VideoDetails key={direct} player={()=>dialog.current?.querySelector<HTMLVideoElement>(".video-journey .video-stage video")??null} length={current.duration_sec} id={direct} saved={saved[direct]} saving={saving} onSave={()=>void save(current)}/>}
   <ErrorLine error={error}/>
  </>}
 </dialog>
 </section>;
}
function VideoFeed({mode,search,topic,author,open,onQueue}:{onQueue:(q:Queue)=>void;mode:string;search:string;topic:string;author:string;open:(v:PostVideo)=>void}){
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
 const seen=new Set(items.filter(p=>hidden.includes(p.id)).flatMap(p=>p.videos.map(v=>v.id)));
 const visible=items.filter(p=>!filter||source(p)===filter);
 const entries=visible.map(p=>({p,videos:hidden.includes(p.id)?[]:p.videos.filter(v=>{
   if(!playable(v)||seen.has(v.id))return false;
   seen.add(v.id);return true;
 })}));
 useEffect(()=>{
   const more=next!=null?()=>void load(next):undefined;
   onQueue({items:entries.flatMap(row=>row.videos),busy:loading,more,retry:error?()=>void load(next??undefined):undefined});
 },[items,hidden,filter,next,loading,error]);

 return <><ErrorLine page={!items.length && error?"video":undefined} error={error||feedbackError}/>
 {mode==="subscriptions"&&authors.size>0&&<nav aria-label="Видео по подпискам" class="video-creators">
  <button class="chip" aria-pressed={!filter} onClick={()=>setFilter("")}>Все подписки</button>
  {Array.from(authors,([id,name])=><button key={id} class="chip" aria-pressed={filter===id} onClick={()=>setFilter(id)}>{name}</button>)}
 </nav>}
 <div class="video-grid hub-video-grid">{entries.flatMap(({p,videos})=>hidden.includes(p.id)?
  [<article key={p.id} class="video-card video-recommendation-undo" role="status">
   <p>Публикация скрыта из рекомендаций ленты и видео.</p>
   <button class="link" disabled={updating} onClick={()=>void hide(p.id,false)}>Отменить</button>
  </article>]:videos.map(v=><article class="video-card" key={v.id}><button class="video-thumbnail" onClick={()=>open(v)} aria-label={`Смотреть: ${v.title}`}>{v.poster_url&&<img src={v.poster_url} loading="lazy" alt="" onError={e=>e.currentTarget.hidden=true}/>}<span class="video-play" aria-hidden="true">▶</span><span class="video-duration">{duration(v.duration_sec)}</span></button><div class="hub-video-caption"><a href={`/videos?author=${p.author.id}`} aria-label="Видео автора"><Avatar user={p.author} size={36}/></a><div><button class="link hub-video-title" onClick={()=>open(v)}>{v.title}</button><a class="muted" href={p.community?`/c/${p.community.slug}`:`/u/${p.author.username}`}>{p.community?.name??`${p.author.first_name} ${p.author.last_name}`}</a><a class="muted" href={`/p/${p.id}`}>Открыть публикацию</a>
 {mode==="recommended"&&<>
  {p.recommendation_reason&&<small>{reasonText(p.recommendation_reason)}</small>}
  <button class="link" disabled={updating} onClick={()=>void hide(p.id,true)}>Скрыть публикацию из рекомендаций</button>
 </>}
 </div></div></article>))}</div>{loading&&<Loading/>}{!loading&&!error&&!seen.size&&!hidden.length&&<Empty>{mode==="saved"?"Сохраните видео кнопкой «Смотреть позже» в плеере.":mode==="subscriptions"?"У ваших подписок пока нет видео. Откройте главную или найдите сообщество по интересам.":"По этим условиям пока нет опубликованных видео. Попробуйте другую тему или поиск."}</Empty>}{!loading&&(next!=null||error)&&<button class="ghost" onClick={()=>void load(next??undefined)}>{error?"Повторить":"Показать ещё"}</button>}</>;
}

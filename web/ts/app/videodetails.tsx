import {h,Fragment} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {Post,get,post,del} from "./api.js";
import {ActionMark,Comments,ReactionUsers} from "./posts.js";
import {Avatar,ErrorLine,Time,UserLink,useLoad} from "./ui.js";
import {ReportButton} from "./report.js";
import {ChapterList,FollowSource} from "./videojourney.js";
import {VideoText} from "./videodiscussion.js";
import {Icon} from "./shellparts.js";
import {useLocale} from "./i18n.js";

const plurals=new Intl.PluralRules("ru");
function numberLabel(n:number,forms:string[],en:boolean,english:string){
 const type=plurals.select(n);
 return n.toLocaleString(en?"en":"ru")+" "+(en?english+(n===1?"":"s"):forms[type==="one"?0:type==="few"?1:2]);
}

export function VideoDetails({id,saved,saving,onSave,player,length}:{player?:()=>HTMLVideoElement|null;length?:number;id:string;saved:boolean|undefined;saving:boolean;onSave:()=>void}){
 const en=useLocale()==="en";
 const data=useLoad(()=>get<{captions?:string;publication:Post|null;video:{title:string;description:string;views:number;created_at:string}}>(`/videos/${id}/experience`),[id]);
 const [expanded,setExpanded]=useState(false),[menu,setMenu]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[note,setNote]=useState("");const root=useRef<HTMLDivElement>(null);
 useEffect(()=>{const close=(e:PointerEvent)=>{if(!root.current?.contains(e.target as Node))setMenu(false)};document.addEventListener("pointerdown",close);return()=>document.removeEventListener("pointerdown",close)},[]);
 if(!data.data)return <ErrorLine page="video" error={data.error} retry={data.reload}/>;
 const {video,publication:p}=data.data;
 const discussion=player&&length?{length,seek:(time:number)=>{
   const el=player();if(!el)return;
   el.currentTime=time;el.scrollIntoView({block:"nearest"});
   void el.play().catch(()=>setNote("Нажмите воспроизведение для просмотра с выбранной позиции."));
 }}:undefined;
 const description=video.description||p?.text||"";
 async function like(){if(!p||busy)return;setBusy(true);setError(null);try{const result=p.my_reaction?await del<{likes_count:number}>(`/posts/${p.id}/reactions`):await post<{likes_count:number}>(`/posts/${p.id}/reactions`,{reaction:"like"});data.set({...data.data!,publication:{...p,likes_count:result.likes_count,my_reaction:p.my_reaction?null:"like"}})}catch(e){setError(e)}finally{setBusy(false)}}
 async function share(at?:number){const url=new URL(`/videos?video=${id}${at===undefined?"":"&t="+Math.floor(at)}`,location.origin).href;try{await navigator.clipboard.writeText(url);setNote("Ссылка скопирована");setMenu(false)}catch{setNote("Не удалось скопировать ссылку. Её можно скопировать из адресной строки.")}}
 return <section class="video-watch-details"><h2>{video.title}</h2><p class="muted video-watch-meta">{numberLabel(video.views??0,["просмотр","просмотра","просмотров"],en,"view")} · <Time iso={video.created_at}/></p><div class="video-watch-author-actions">
 {p&&<div class="video-watch-author"><Avatar user={p.author} size={48}/><div>{p.community?<a href={`/c/${p.community.slug}`}><strong>{p.community.name}</strong></a>:<UserLink user={p.author}/>}<a class="muted" href={p.community?`/c/${p.community.slug}`:`/u/${p.author.username}`}>{en?"Author profile":"Страница автора"}</a></div><FollowSource key={p.id} item={p}/></div>}
 <div class="video-watch-actions">{p&&<><button aria-label={en?"Like video":"Нравится видео"} aria-pressed={!!p.my_reaction} disabled={busy} onClick={()=>void like()}><ActionMark kind="heart" item={p.id} active={!!p.my_reaction}/></button><ReactionUsers postId={p.id} count={p.likes_count}/></>}<button onClick={()=>void share()}><Icon name="share"/>{en?"Share":"Поделиться"}</button><button disabled={saving||saved===undefined} aria-pressed={saved} onClick={onSave}><ActionMark kind="bookmark" item={id} active={!!saved}/>{en?(saved?"Saved":"Save"):(saved?"Добавлено":"Добавить")}</button><div class="video-watch-more" ref={root} onKeyDown={e=>{if(e.key==="Escape"){setMenu(false);e.stopPropagation()}}}><button aria-expanded={menu} onClick={()=>setMenu(!menu)}>••• {en?"More":"Ещё"}</button>{menu&&<div class="video-watch-popover"><button disabled={saving||saved===undefined} onClick={()=>{onSave();setMenu(false)}}>{en?(saved?"Remove from Watch later":"Watch later"):(saved?"Убрать из «Смотреть позже»":"Смотреть позже")}</button><button onClick={()=>void share()}>{en?"Copy link":"Скопировать ссылку"}</button>{player&&<button onClick={()=>void share(player()?.currentTime)}>Ссылка с текущего момента</button>}{p&&<ReportButton target={{type:"post",id:p.id}}/>}</div>}</div></div></div>
 {discussion&&player&&<ChapterList captions={data.data.captions} text={description+"\n"+(p?.text??"")} video={discussion} player={player}/>}
 {(video.description||p?.text)&&<div class="video-watch-description"><div class={expanded?"":"video-description-collapsed"}><VideoText text={description} video={discussion}/></div><button class="link" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?"Свернуть":"Развернуть"}</button></div>}
 <ErrorLine error={error}/><p role="status">{note}</p>{p&&<div class="video-watch-comments"><h3>{numberLabel(p.comments_count??0,["комментарий","комментария","комментариев"],en,"comment")}</h3><Comments post={{...p,discussion}} onCount={n=>data.set({...data.data!,publication:{...p,comments_count:n}})}/></div>}</section>;
}

import { transcript } from "./videopanel.js";
import {TvOutput} from "./tvoutput.js";
import { Credit } from "./studio.js";
import {similarClips} from "./clipranking.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useLayoutEffect, useRef, useState, useMemo } from "../vendor/preact/hooks.js";
import { Comment, del, fullName, get, Page, Post, PostVideo, post, put } from "./api.js";
import { Avatar, ErrorLine, RichText, Time, UserLink, duration } from "./ui.js";
import { Icon } from "./shellparts.js";
import { ActionMark, Comments } from "./posts.js";
import {FollowSource} from "./videojourney.js";
import {FeedPreferences,reasonText} from "./feedprefs.js";
import { navigate, usePath } from "./router.js";

const modes = [["all", "Для вас"], ["subscriptions", "Подписки"], ["friends", "Друзья"], ["mine", "Мои клипы"], ["search", "Поиск клипов"]];
const count = (n: number) => new Intl.NumberFormat("ru", {notation:"compact",maximumFractionDigits:1}).format(n);
type Report = {type:"post"|"comment";id:number;text:string;author:Post["author"]};

export function ClipsPage() {
  const path=usePath(), params=new URLSearchParams(path.split("?")[1]??"");
  const requested=params.get("mode")??"all", mode=modes.some(([id])=>id===requested)?requested:"all";
  const search=params.get("q")??"", [draft,setDraft]=useState(search);
  useEffect(()=>setDraft(search),[search]);
  const [revision,refresh]=useState(0);
  const navigation=<nav class="clips-tabs" aria-label="Разделы клипов">{modes.map(([id,label])=><a href={`/clips?mode=${id}`} aria-current={mode===id?"page":undefined}>{label}</a>)}</nav>;
  return <section class="clips-page" aria-label="Клипы">
    <header class="clips-header"><a class="clips-home" href="/" aria-label="Назад в ленту"><Icon name="chevron"/></a><div><span class="clips-eyebrow">КОРОТКО О ГЛАВНОМ</span><h1>Клипы</h1></div><a class="clips-publish" href="/videos?tab=mine&create=clip" aria-label="Опубликовать клип"><Icon name="plus"/><span>Опубликовать</span></a></header>
    <nav class="clips-mobile-nav" aria-label="Разделы клипов">
      {modes.map(([id,label],i)=><a key={id} href={`/clips?mode=${id}`} aria-label={label} title={label} aria-current={mode===id?"page":undefined}>
        {i===0?"Клипы":i===1?<><span>Подписки</span><Icon name="people"/></>:<Icon name={id==="friends"?"heart":id==="mine"?"profile":"search"}/>}
      </a>)}
    </nav>
    {mode==="search"&&<form class="clips-search" onSubmit={e=>{e.preventDefault();navigate(`/clips?mode=search&q=${encodeURIComponent(draft.trim())}`)}}><Icon name="search"/><input type="search" aria-label="Поиск клипов" placeholder="Название клипа или текст публикации" maxLength={64} value={draft} onInput={e=>setDraft(e.currentTarget.value)}/><button type="submit">Найти</button></form>}
    <ClipsFeed key={`${mode}:${search}:${revision}`} refresh={()=>refresh(v=>v+1)} mode={mode} search={search} navigation={navigation}/>
  </section>;
}

// The server ranks only the visible short videos, preserving the chronological cursor.
async function clipPage(mode:string,search:string,cursor:number|undefined){
  const before=cursor===undefined?"":`&before=${cursor}`;
  const rank=mode==="all"&&!search?"&rank=watch":"";
  return get<Page<Post>>(`/clips?limit=10&mode=${mode==="search"?"all":mode}&q=${encodeURIComponent(search)}${rank}${before}`);
}

type Network = EventTarget & {saveData?:boolean; effectiveType?:string; type?:string};
function useNextClipMetadata(){
  const net=(navigator as Navigator & {connection?:Network}).connection;
  const eligible=()=>!document.hidden&&navigator.onLine&&!net?.saveData&&net?.type!=="cellular"
       &&!["slow-2g","2g","3g"].includes(net?.effectiveType??"");
  const [enabled,setEnabled]=useState(eligible);
  useEffect(()=>{
    const update=()=>setEnabled(eligible());
    document.addEventListener("visibilitychange",update);
    net?.addEventListener("change",update);
    window.addEventListener("offline",update);
    window.addEventListener("online",update);
    return ()=>{
      document.removeEventListener("visibilitychange",update);
      net?.removeEventListener("change",update);
      window.removeEventListener("offline",update);
      window.removeEventListener("online",update);
    };
  },[net]);
  return enabled;
}

function ClipsFeed({mode,search,navigation,refresh}:{refresh:()=>void;mode:string;search:string;navigation:h.JSX.Element}) {
  const [items,setItems]=useState<Post[]>([]),[cursor,setCursor]=useState<number|null|undefined>(undefined);
  const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[muted,setMuted]=useState(true),[active,setActive]=useState("");
  const [report,setReport]=useState<Report|null>(null),[discussion,setDiscussion]=useState(false),[menu,setMenu]=useState(false);
  const [actionBusy,setActionBusy]=useState(false),[notice,setNotice]=useState(""),[skipped,setSkipped]=useState<number[]>([]);
  const [narrow,setNarrow]=useState(()=>matchMedia("(max-width:980px)").matches);
  const settings=useRef<HTMLDialogElement>(null),drag=useRef<number|null>(null);
  const [tuning,setTuning]=useState(false);
  useEffect(()=>{if(tuning)settings.current?.showModal()},[tuning]);
  const root=useRef<HTMLDivElement>(null), loading=useRef(false), alive=useRef(true), commentsDialog=useRef<HTMLDialogElement>(null), menuRef=useRef<HTMLDivElement>(null);
  const clips=useMemo(()=>{
    const hidden=new Set(skipped);
    return items.filter(p=>!hidden.has(p.id)).flatMap(p=>p.videos.map(v=>({p,v,key:p.id+":"+v.id})));
  },[items,skipped]);
  // Removing the final visible post can otherwise keep the end card snapped in place.
  const afterSkip=useRef<number|null>(null);
  useLayoutEffect(()=>{
    if(afterSkip.current===null)return;
    const pane=root.current;
    const next=pane?.querySelectorAll<HTMLElement>("[data-clip]")[Math.min(afterSkip.current,clips.length-1)];
    if(pane&&next)pane.scrollTop=next.offsetTop;
    afterSkip.current=null;
  },[skipped]);
  const prefetch=useNextClipMetadata();
  const index=clips.findIndex(c=>c.key===active), current=clips[index];
  const info=useClipInfo(current?.v.id);
  const [cc,setCC]=useState(false);
  const owned=!!current&&!!info?.editable&&!!current.v.mp4_url;
  const remix=current && remixURL(current.p,current.v,owned);
  const viewer=useRef<HTMLDivElement>(null);
  const [expanded,expand]=useState(false);
  const compact=narrow||expanded;
  useEffect(()=>{
    if(!notice||skipped.length)return;
    const timer=setTimeout(()=>setNotice(""),2800);
    return()=>clearTimeout(timer);
  },[notice,skipped.length]);
  const ranked=useMemo(()=>{
    if(!menu)return [];
    const entries=clips.map(({p,v})=>({
      key:p.id+":"+v.id,author:p.author.id,description:v.title+" "+p.text
    }));
    const selected=entries.find(e=>e.key===active)??entries[0];
    return selected?similarClips(selected,entries):[];
  },[menu,active,clips]);
  useEffect(()=>{
    const update=()=>expand(!!viewer.current&&document.fullscreenElement===viewer.current);
    document.addEventListener("fullscreenchange",update);
    return()=>document.removeEventListener("fullscreenchange",update);
  },[]);
  async function fullscreen(){
    setMenu(false);
    try{
      if(document.fullscreenElement===viewer.current)await document.exitFullscreen();
      else await viewer.current?.requestFullscreen();
    }catch{setNotice("Полноэкранный режим недоступен в этом браузере")}
  }
  function jump(key:string){
    const n=clips.findIndex(item=>item.key===key);
    setMenu(false);
    root.current?.querySelectorAll<HTMLElement>("[data-clip]")[n]?.scrollIntoView({
     block:"nearest",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"
    });
  }
  async function more() {
    if(loading.current||cursor===null)return;
    loading.current=true;setBusy(true);setError(null);
    try {
      const page=await clipPage(mode,search,cursor);
      if(!alive.current)return;
      setItems(old=>{
        const seen=new Set(old.map(p=>p.id));
        return [...old,...page.items.filter(p=>{if(seen.has(p.id))return false;seen.add(p.id);return true})];
      });setCursor(page.next_cursor);
    }catch(e){if(alive.current)setError(e);}finally{loading.current=false;if(alive.current)setBusy(false);}
  }
  useEffect(()=>{alive.current=true;void more();return()=>{alive.current=false;};},[]);
  useEffect(()=>{const mq=matchMedia("(max-width:980px)"),change=()=>setNarrow(mq.matches);mq.addEventListener("change",change);return()=>mq.removeEventListener("change",change);},[]);
  useEffect(()=>{
    const container=root.current;if(!container)return;
    const visible=new Map<string,number>();
    const observer=new IntersectionObserver(entries=>{
      for(const e of entries)visible.set((e.target as HTMLElement).dataset.clip!,e.isIntersecting?e.intersectionRatio:0);
      setActive([...visible].filter(([,ratio])=>ratio>=.6).sort((a,b)=>b[1]-a[1])[0]?.[0]??"");
    },{root:container,threshold:[0,.6,1]});
    container.querySelectorAll("[data-clip]").forEach(el=>observer.observe(el));return()=>observer.disconnect();
  },[clips.map(c=>c.key).join(",")]);
  useEffect(()=>{if((!clips.length||index>=clips.length-2)&&cursor!==null&&!busy&&!error)void more();},[active,cursor,busy,error,skipped.length]);
  useEffect(()=>{setMenu(false);},[active]);
  useEffect(()=>{if(discussion&&compact)commentsDialog.current?.showModal();else commentsDialog.current?.close();},[discussion,compact]);
  useEffect(()=>{
    const close=(e:PointerEvent)=>{if(menuRef.current&&!menuRef.current.contains(e.target as Node))setMenu(false);};
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape")setMenu(false);};
    document.addEventListener("pointerdown",close);document.addEventListener("keydown",escape);
    return()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("keydown",escape);};
  },[]);
  function step(n:number){const nodes=root.current?.querySelectorAll<HTMLElement>("[data-clip]");const target=nodes?.[Math.max(0,Math.min(clips.length-1,Math.max(0,index)+n))];if(target&&root.current)root.current.scrollTo({top:target.offsetTop,behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});}
  function update(id:number,patch:Partial<Post>){setItems(old=>old.map(x=>x.id===id?{...x,...patch}:x));}
  async function like(){
    if(!current||actionBusy)return;const p=current.p;setActionBusy(true);setError(null);
    try{const removing=p.my_reaction==="like";const result=removing?await del<{likes_count:number}>(`/posts/${p.id}/reactions`):await post<{likes_count:number}>(`/posts/${p.id}/reactions`,{reaction:"like"});update(p.id,{likes_count:result.likes_count,my_reaction:removing?null:"like"});}catch(e){setError(e);}finally{setActionBusy(false);}
  }
  async function bookmark(){
    if(!current||actionBusy)return;const p=current.p;setActionBusy(true);setError(null);
    try{if(p.bookmarked)await del(`/bookmarks/post/${p.id}`);else await put(`/bookmarks/post/${p.id}`,{});update(p.id,{bookmarked:!p.bookmarked});setNotice(p.bookmarked?"Убрано из закладок":"Клип сохранён в закладки");setMenu(false);}catch(e){setError(e);}finally{setActionBusy(false);}
  }
  async function share(){if(!current)return;try{const url=`${location.origin}/p/${current.p.id}`;if(navigator.share)await navigator.share({title:current.v.title||"Клип",url});else{await navigator.clipboard.writeText(url);setNotice("Ссылка скопирована");}}catch(e){if(!(e instanceof DOMException&&e.name==="AbortError"))setError(e);}}
  function seek(t:number){
    const v=root.current?.querySelectorAll<HTMLVideoElement>("[data-clip] video")[Math.max(0,index)];
    if(!v)return;
    v.currentTime=t;setDiscussion(false);
  }
  function showComments(){
    if(compact){setDiscussion(true);return}
    const input=document.querySelector<HTMLInputElement>(".clips-discussion .comment-form input");
    input?.focus({preventScroll:true});input?.scrollIntoView({block:"nearest"});
  }
  const discussionBody=current&&<Comments key={current.p.id} post={{...current.p,discussion:{length:current.v.duration_sec,seek}}} onCount={n=>update(current.p.id,{comments_count:n})} onReport={c=>setReport({type:"comment",id:c.id,text:c.text,author:c.author})}/>;
  return <>
    <div class="clips-workspace" ref={viewer}><div class="clips-viewer">
      <div class="clips-feed" ref={root} tabIndex={0} aria-label="Вертикальная лента клипов" onKeyDown={e=>{if(e.target!==e.currentTarget)return;if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();step(e.key==="ArrowDown"?1:-1);}}}>
        {clips.map(({p,v,key},n)=><Clip key={key} warm={prefetch&&index>=0&&n===index+1&&!report&&!tuning&&!(compact&&discussion)} clipKey={key} item={p} video={v} active={active===key&&!report&&!tuning&&!(compact&&discussion)} muted={muted}
          preview={compact&&active===key&&!discussion&&!report&&!tuning} openComments={showComments}
          cues={active===key?info?.cues:undefined} cc={cc} toggleCC={()=>setCC(v=>!v)}
          onHeart={()=>{if(p.my_reaction!=="like")void like()}}/>)}
        <div key={clips.length?"end":"empty"} class="clips-end" role="status"><Icon name="clips"/><strong>{busy?"Загружаем клипы…":!clips.length?mode==="friends"?"Здесь появятся доступные вам клипы взаимных подписок":mode==="mine"?"Ваши клипы будут здесь":mode==="subscriptions"?"Пока нет клипов от подписок":search?"Клипы не найдены":"Пока нет клипов":"Вы посмотрели доступные клипы"}</strong>{!busy&&!clips.length&&<p>{mode==="mine"?"Загрузите видео до 3 минут и опубликуйте его в записи.":"Откройте «Для вас» или подпишитесь на авторов и сообщества."}</p>}{!busy&&!clips.length&&mode==="subscriptions"&&<a href="/clips?mode=all">Смотреть рекомендации</a>}<ErrorLine error={error}/>{!busy&&cursor!==null&&<button onClick={()=>void more()}>{error?"Повторить":"Загрузить ещё"}</button>}</div>
      </div>
      {current&&<aside class="clip-actions" aria-label="Действия с клипом">
        <button class="clip-sound" title={muted?"Включить звук":"Выключить звук"} aria-label={muted?"Включить звук":"Выключить звук"} onClick={()=>setMuted(v=>!v)}><Icon name={muted?"muted":"volume"}/></button>
        <div class="clip-social-actions">
          <button title="Нравится" aria-label="Нравится" aria-pressed={current.p.my_reaction==="like"} disabled={actionBusy} onClick={()=>void like()}><span><ActionMark kind="heart" item={current.p.id} active={current.p.my_reaction==="like"}/></span><small>{count(current.p.likes_count)}</small></button>
          <button title="Комментарии" aria-label="Комментарии к клипу" onClick={showComments}><span><Icon name="message"/></span><small>{count(current.p.comments_count)}</small></button>
          <button class="clip-save" aria-pressed={!!current.p.bookmarked} disabled={actionBusy} aria-label={current.p.bookmarked?"Убрать из закладок":"Сохранить в закладки"} onClick={()=>void bookmark()}>
            <span><ActionMark kind="bookmark" item={current.p.id} active={!!current.p.bookmarked}/></span>
            <small>{current.p.bookmarked?"Сохранено":"Сохранить"}</small>
          </button>
          <button title="Поделиться" aria-label="Поделиться клипом" onClick={()=>void share()}><span><Icon name="share"/></span><small>Поделиться</small></button>
          {remix&&<a class="clip-remix" href={remix} aria-label={remix.includes("track=")?"Использовать трек":"Создать ремикс"}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 10a9 9 0 0 1 15-4l2 2m0-5v5h-5m6 6a9 9 0 0 1-15 4l-2-2m0 5v-5h5"/>
            </svg><small>{remix.includes("track=")?"Взять звук":"Ремикс"}</small>
          </a>}
          <button title="Пропустить в этой ленте" aria-label="Не интересно" onClick={()=>{afterSkip.current=clips.slice(0,index).filter(c=>c.p.id!==current.p.id).length;setSkipped(old=>[...old,current.p.id]);setNotice("Клип скрыт до обновления страницы");}}><span><Icon name="dislike"/></span></button>
          {current.v.poster_url&&<a class="clip-source" href={`/p/${current.p.id}`} aria-label="Открыть запись клипа">
            <img src={current.v.poster_url} alt="" width="40" height="40"/>
          </a>}
          <div class="clip-menu" ref={menuRef}><button title="Ещё" aria-label="Ещё действия с клипом" aria-expanded={menu} onClick={()=>setMenu(v=>!v)}><span><Icon name="more"/></span></button>{menu&&<div class="clip-menu-panel">
            {document.fullscreenEnabled&&<button onClick={()=>void fullscreen()}>{expanded?"Свернуть экран":"На весь экран"}</button>}
            {ranked.length>0&&<div class="clips-related"><strong>Похожее в ленте</strong>
              {ranked.map(r=><button key={r.key} onClick={()=>jump(r.key)}>
                <span>{r.description.trim().slice(0,48)}<small>Общая тема · {r.shared.slice(0,2).join(", ")}</small></span>
              </button>)}
            </div>}
            <TvOutput key={current.key} element={()=>root.current?.querySelectorAll<HTMLVideoElement>("[data-clip] video")[Math.max(0,index)]}/><a href={`/p/${current.p.id}`}><Icon name="feed"/>Открыть публикацию</a><button onClick={()=>navigate(`/videos?video=${current.v.id}`)}><Icon name="video"/>Текст и ИИ-пересказ</button>{mode==="all"&&<button onClick={()=>{setTuning(true);setMenu(false)}}><Icon name="settings"/>Настроить рекомендации</button>}<button class="danger" onClick={()=>{setReport({type:"post",id:current.p.id,text:current.p.text||current.v.title,author:current.p.author});setMenu(false);}}><Icon name="shield"/>Пожаловаться</button></div>}</div>
        </div>
        <nav class="clips-navigation" aria-label="Листать клипы"><button aria-label="Предыдущий клип" disabled={index<=0} onClick={()=>step(-1)}><Icon name="arrowup"/></button><button aria-label="Следующий клип" disabled={index>=clips.length-1} onClick={()=>step(1)}><Icon name="arrowdown"/></button></nav>
      </aside>}
    </div><aside class="clips-side"><div class="clips-side-nav"><div><strong>Ваш мир в клипах</strong><Icon name="clips"/></div>{navigation}</div>{current&&<><ClipAuthor key={current.p.id} item={current.p} video={current.v}/>{!compact&&<section class="clips-discussion"><header><h2>Комментарии <span>{count(current.p.comments_count)}</span></h2></header>{discussionBody}</section>}</>}</aside></div>
    {notice&&<div class="clips-notice" role="status">{notice}{skipped.length>0&&<button class="link" onClick={()=>{setSkipped([]);setNotice("");}}>Вернуть скрытые</button>}<button aria-label="Закрыть уведомление" onClick={()=>setNotice("")}><Icon name="close"/></button></div>}{!!clips.length&&<ErrorLine error={error}/>}
    <dialog class="clips-settings" ref={settings} aria-label="Рекомендации клипов" onClose={()=>setTuning(false)}>
      <header><h2>Рекомендации клипов</h2><button aria-label="Закрыть настройки" onClick={()=>settings.current?.close()}><Icon name="close"/></button></header>
      <p class="muted">Для подбора видео учитываются интересы, подписки, история и «Смотреть позже». Настройки общие с лентой.</p>
      {tuning&&current&&<FeedPreferences source={current.p} onSaved={refresh}/>}
    </dialog>
    <dialog class="clips-comments-dialog" ref={commentsDialog} aria-label="Комментарии к клипу" onClose={()=>setDiscussion(false)} onClick={e=>{if(e.target===e.currentTarget)setDiscussion(false);}}><header
      onPointerDown={e=>{if((e.target as HTMLElement).closest("button"))return;drag.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId)}}
      onPointerMove={e=>{if(drag.current!==null&&commentsDialog.current)commentsDialog.current.style.transform=`translateY(${Math.max(0,e.clientY-drag.current)}px)`}}
      onPointerCancel={()=>{drag.current=null;commentsDialog.current?.style.removeProperty("transform")}}
      onPointerUp={e=>{if(drag.current!==null&&e.clientY-drag.current>76)setDiscussion(false);drag.current=null;commentsDialog.current?.style.removeProperty("transform")}}>
      <h2>Комментарии · {count(current?.p.comments_count??0)}</h2><button aria-label="Закрыть комментарии" onClick={()=>setDiscussion(false)}><Icon name="close"/></button></header>{compact&&discussion&&discussionBody}</dialog>
    {report&&<ClipReport target={report} close={()=>setReport(null)}/>}
  </>;
}

function ClipAuthor({item,video}:{item:Post;video:PostVideo}) {
  const [expanded,setExpanded]=useState(false);
  return <section class="clip-author-panel"><div class="clip-author-line"><a href={item.community?`/c/${item.community.slug}`:`/u/${item.author.username}`}><Avatar user={item.author} size={40}/></a><div>{item.community?<a href={`/c/${item.community.slug}`}><strong>{item.community.name}</strong></a>:<UserLink user={item.author}/>}<span class="muted">@{item.community?.slug??item.author.username}</span></div><FollowSource item={item}/></div><div class={`clip-description ${expanded?"expanded":""}`}><RichText text={item.text||video.title}/></div>{(item.text||video.title).length>100&&<button class="link" onClick={()=>setExpanded(v=>!v)}>{expanded?"Свернуть":"Ещё"}</button>}<div class="clip-meta"><Time iso={item.created_at}/><span>{duration(video.duration_sec)}</span><span>{count(video.views??0)} просмотров</span></div>{item.recommendation_reason&&<small class="clip-reason">{reasonText(item.recommendation_reason)}</small>}</section>;
}

function useClipInfo(id:string|undefined) {
  const [info,setInfo]=useState<{id:string;editable:boolean;cues:ReturnType<typeof transcript>}>();
  useEffect(()=>{
    if(!id)return;
    const ctl=new AbortController();
    const timer=setTimeout(async()=>{
      try {
        const data=await get<{video?:PostVideo;can_edit?:boolean;captions?:string}>(`/videos/${encodeURIComponent(id)}/experience`,ctl.signal);
        if(!ctl.signal.aborted&&data.video?.id===id)
          setInfo({id,editable:data.can_edit===true,cues:transcript(data.captions||"")});
      }catch{/* Optional subtitles and editing links must not block playback. */}
    },200);
    return()=>{clearTimeout(timer);ctl.abort()};
  },[id]);
  return info?.id===id?info:undefined;
}

function remixURL(item:Post,video:PostVideo,owned:boolean) {
  if(owned)return `/videos?tab=mine&remix=${encodeURIComponent(video.id)}`;
  const track=item.tracks?.[0];
  return track?`/videos?tab=mine&track=${encodeURIComponent(track.id)}`:null;
}

function CommentPreview({id,open}:{id:number;open:()=>void}) {
  const [comment,setComment]=useState<Comment>();
  useEffect(()=>{
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try {
        const page=await get<Page<Comment>>(`/posts/${id}/comments?limit=1`,controller.signal);
        if(!controller.signal.aborted)setComment(page.items.find(c=>c.text?.trim()));
      }catch{/* The full discussion remains available even if the preview fails. */}
    },350);
    return()=>{clearTimeout(timer);controller.abort()};
  },[id]);
  return comment?<button class="clip-peek" aria-label="Открыть обсуждение" onClick={open}>
    <Avatar user={comment.author} size={30}/><span>{comment.text}</span>
  </button>:null;
}

function Clip({item,video,active,muted,clipKey,warm,preview,openComments,onHeart,cues,cc,toggleCC}:{
  cues?:ReturnType<typeof transcript>;cc:boolean;toggleCC:()=>void;
  preview:boolean;openComments:()=>void;onHeart:()=>void;warm:boolean;item:Post;video:PostVideo;active:boolean;muted:boolean;clipKey:string}) {
  const ref=useRef<HTMLVideoElement>(null),viewed=useRef(false),reported=useRef(0);
  const previousCount=useRef(0),manualPause=useRef(false);
  function measure(v:HTMLVideoElement,flush=false){
    if((!flush&&(!active||document.hidden||v.paused))||!Number.isFinite(v.duration)||v.duration<=0)return;
    let elapsed=0;
    const seconds=new Set<number>();
    for(let i=0;i<v.played.length;i++){
      const start=v.played.start(i),end=v.played.end(i);
      elapsed+=end-start;
      // A second is reached if its midpoint was actually played. Seeks don't count.
      for(let sec=Math.max(1,Math.ceil(start+.5));sec<=Math.min(180,end+.5);sec++)seconds.add(sec);
    }
    const percent=[95,75,50,25,1].find(n=>elapsed*100>=n*v.duration)??0;
    if(!percent||(percent<=reported.current&&seconds.size-previousCount.current<(flush?1:5)))return;
    reported.current=percent;previousCount.current=seconds.size;
    void post("/studio",{action:"progress",post_id:item.id,video_id:video.id,percent,played_seconds:[...seconds]}).catch(()=>{});
  }
  const [paused,setPaused]=useState(true),[note,setNote]=useState(""),[progress,setProgress]=useState(0),[total,setTotal]=useState(video.duration_sec);
  useEffect(()=>{
    const v=ref.current;if(!v)return;let valid=true;
    const play=()=>{void v.play().then(()=>{if(!valid||document.hidden)v.pause();},()=>{});};
    if(active&&!document.hidden&&!manualPause.current)play();else v.pause();
    let resume=false;const visibility=()=>{if(document.hidden){resume=!v.paused;v.pause();}else if(active&&resume)play();};
    document.addEventListener("visibilitychange",visibility);return()=>{valid=false;if(active)measure(v,true);v.pause();document.removeEventListener("visibilitychange",visibility);};
  },[active]);
  const [useFile,setUseFile]=useState(false);
  const resumeAt=useRef<number|null>(null);
  function recoverClip(){
    const v=ref.current;
    if(v&&src===video.hls_url&&video.mp4_url&&video.mp4_url!==src){
      resumeAt.current=v.currentTime;
      setNote("");setUseFile(true);
    }else setNote("Не удалось загрузить клип.");
  }
  const nativeHLS=!!document.createElement("video").canPlayType("application/vnd.apple.mpegurl");
  const src=nativeHLS&&!useFile&&video.hls_url?video.hls_url:video.mp4_url;
  const subtitle=cc&&cues?.find(cue=>progress>=cue.from&&progress<cue.to);
  const attached=item.tracks?.[0];
  const tap=useRef<number|null>(null);
  const [heart,pulse]=useState(0),[showText,expandText]=useState(false);
  useEffect(()=>()=>{
    if(tap.current!==null)clearTimeout(tap.current);
    tap.current=null;
  },[active]);
  function tapVideo(fromKeyboard:boolean) {
    if(!active)return;
    if(fromKeyboard){toggle();return}
    if(tap.current!==null){
      clearTimeout(tap.current);tap.current=null;
      onHeart();pulse(n=>n+1);return;
    }
    tap.current=window.setTimeout(()=>{tap.current=null;toggle()},260);
  }
  function toggle(){const v=ref.current;if(!v||!active)return;manualPause.current=!v.paused;if(v.paused)void v.play().catch(()=>setNote("Не удалось воспроизвести видео"));else v.pause();}
  return <article class="clip-card" data-clip={clipKey} aria-label={video.title||"Клип"}><video ref={ref} src={src} poster={video.poster_url} muted={muted} loop playsInline preload={active?"auto":warm?"metadata":"none"} onPlay={()=>{setPaused(false);if(!viewed.current){viewed.current=true;void post(`/videos/${video.id}/view`).catch(()=>{});}}} onPause={()=>{setPaused(true);if(ref.current)measure(ref.current,true);}} onLoadedMetadata={()=>{
    const v=ref.current;
    if(v&&Number.isFinite(v.duration)){
      setTotal(v.duration);
      v.classList.toggle("clip-portrait",v.videoHeight>v.videoWidth);
    }
    if(v&&resumeAt.current!==null){
      v.currentTime=resumeAt.current;resumeAt.current=null;
      if(active&&!document.hidden&&!manualPause.current)void v.play().catch(()=>{});
    }
  }} onTimeUpdate={()=>{if(ref.current){setProgress(ref.current.currentTime);measure(ref.current);}}} onError={recoverClip}/>
    <button class={`clip-play ${paused?"is-paused":""}`} aria-label={paused?"Воспроизвести клип":"Приостановить клип"} onClick={e=>tapVideo(e.detail===0)}><span><Icon name={paused?"play":"pause"}/></span></button>
    {!!cues?.length&&<button type="button" class="sn-clip-cc" aria-label="Субтитры" aria-pressed={cc} onClick={toggleCC}>CC</button>}
    {subtitle&&<div class="sn-clip-lines"><span>{subtitle.text}</span></div>}
    {heart>0&&<div class="clip-pulse" key={heart} aria-hidden="true" onAnimationEnd={()=>pulse(0)}><Icon name="heart"/></div>}
    <div class="clip-caption">{preview&&item.comments_count>0&&<CommentPreview key={item.comments_count} id={item.id} open={openComments}/>}<Credit item={item} compact/><a class="clip-mobile-author" href={item.community?`/c/${item.community.slug}`:`/u/${item.author.username}`}><Avatar user={item.author} size={32}/><strong>{item.community?.name||(item.author.username?"@"+item.author.username:fullName(item.author))}</strong></a>
      {(item.text||video.title).length>45?<button class="clip-text" aria-expanded={showText} onClick={()=>expandText(!showText)}>{item.text||video.title}</button>:<p>{item.text||video.title}</p>}<div class="clip-sound-label"><Icon name="music"/>
      {attached&&<a href={`/videos?tab=mine&track=${attached.id}`} title="Использовать трек из публикации">{attached.artist} · {attached.title}</a>}
      {!attached&&<span>Звук клипа</span>}
    </div>{(note||!src)&&<p class="clip-playback-note" role="status">{note||"Видео ещё не готово для этого браузера"} {src&&<button type="button" onClick={()=>{
      setNote("");const v=ref.current;if(!v)return;v.load();if(active)void v.play().catch(()=>setNote("Не удалось загрузить клип."));
    }}>Повторить</button>} <a href={`/p/${item.id}`}>Открыть публикацию</a></p>}</div>
    <div class="clip-timeline" style={{"--played":`${Math.min(100,100*progress/(total||1))}%`}}><input type="range" min="0" max={total||1} step="0.1" value={Math.min(progress,total||1)} aria-label="Позиция в клипе" onInput={e=>{const v=ref.current;if(v&&Number.isFinite(v.duration)){v.currentTime=Number(e.currentTarget.value);setProgress(v.currentTime);}}}/><span>{duration(Math.floor(progress))} / {duration(Math.floor(total))}</span></div>
  </article>;
}

export function ClipReport({target,close}:{target:Report;close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null),[reason,setReason]=useState(""),[detail,setDetail]=useState(""),[busy,setBusy]=useState(false),[sent,setSent]=useState(false),[error,setError]=useState<unknown>(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  async function send(e:Event){e.preventDefault();if(!reason||busy)return;setBusy(true);setError(null);try{await post("/reports",{target_type:target.type,target_id:target.id,reason:reason+(detail.trim()?`: ${detail.trim()}`:"")});setSent(true);}catch(e){setError(e);}finally{setBusy(false);}}
  return <dialog class="clip-report-dialog" ref={dialog} aria-label="Жалоба" onCancel={e=>{e.preventDefault();if(!busy)close();}} onClose={close}><header><h2>Жалоба</h2><button disabled={busy} aria-label="Закрыть жалобу" onClick={close}><Icon name="close"/></button></header>{sent?<div class="clip-report-success" role="status"><Icon name="shield"/><h3>Жалоба отправлена</h3><p>Модераторы рассмотрят ваше обращение.</p><button class="primary" onClick={close}>Понятно</button></div>:<form onSubmit={send}><blockquote><div><Avatar user={target.author} size={32}/><strong>{fullName(target.author)}</strong></div><p>{target.text||"Клип"}</p></blockquote><fieldset disabled={busy}><legend>Что кажется вам недопустимым?</legend>{["Спам или реклама","Мошенничество","Насилие и вражда","Откровенные изображения","Нарушение личных данных","Другое"].map(r=><label class="clip-report-reason"><input type="radio" name="clip-report-reason" value={r} checked={reason===r} onChange={()=>setReason(r)}/><span>{r}</span><Icon name="chevron"/></label>)}<label class="clip-report-detail">Дополнение <span class="muted">необязательно</span><textarea maxLength={800} value={detail} onInput={e=>setDetail(e.currentTarget.value)} placeholder="Помогите нам разобраться"/></label></fieldset><ErrorLine error={error}/><button class="primary" disabled={busy||!reason}>{busy?"Отправляем…":"Отправить жалобу"}</button></form>}</dialog>;
}

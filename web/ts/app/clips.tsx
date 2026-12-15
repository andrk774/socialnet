import {TvOutput} from "./tvoutput.js";
import { Credit } from "./studio.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { del, fullName, get, Page, Post, PostVideo, post, put } from "./api.js";
import { Avatar, ErrorLine, RichText, Time, UserLink, duration, useLoad } from "./ui.js";
import { Icon } from "./shellparts.js";
import { Comments } from "./posts.js";
import { navigate, usePath } from "./router.js";

const modes = [["all", "Для вас"], ["subscriptions", "Подписки"], ["mine", "Мои клипы"], ["search", "Поиск клипов"]];
const count = (n: number) => new Intl.NumberFormat("ru", {notation:"compact",maximumFractionDigits:1}).format(n);
type Report = {type:"post"|"comment";id:number;text:string;author:Post["author"]};

export function ClipsPage() {
  const path=usePath(), params=new URLSearchParams(path.split("?")[1]??"");
  const requested=params.get("mode")??"all", mode=modes.some(([id])=>id===requested)?requested:"all";
  const search=params.get("q")??"", [draft,setDraft]=useState(search);
  useEffect(()=>setDraft(search),[search]);
  const navigation=<nav class="clips-tabs" aria-label="Разделы клипов">{modes.map(([id,label])=><a href={`/clips?mode=${id}`} aria-current={mode===id?"page":undefined}>{label}</a>)}</nav>;
  return <section class="clips-page" aria-label="Клипы">
    <header class="clips-header"><div><span class="clips-eyebrow">КОРОТКО О ГЛАВНОМ</span><h1>Клипы</h1></div><a class="clips-publish" href="/videos?tab=mine"><Icon name="plus"/>Опубликовать</a></header>
    <div class="clips-mobile-nav">{navigation}</div>
    {mode==="search"&&<form class="clips-search" onSubmit={e=>{e.preventDefault();navigate(`/clips?mode=search&q=${encodeURIComponent(draft.trim())}`)}}><Icon name="search"/><input type="search" aria-label="Поиск клипов" placeholder="Название клипа или текст публикации" maxLength={64} value={draft} onInput={e=>setDraft(e.currentTarget.value)}/><button type="submit">Найти</button></form>}
    <ClipsFeed key={`${mode}:${search}`} mode={mode} search={search} navigation={navigation}/>
  </section>;
}

function ClipsFeed({mode,search,navigation}:{mode:string;search:string;navigation:h.JSX.Element}) {
  const [items,setItems]=useState<Post[]>([]),[cursor,setCursor]=useState<number|null|undefined>(undefined);
  const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[muted,setMuted]=useState(true),[active,setActive]=useState("");
  const [report,setReport]=useState<Report|null>(null),[discussion,setDiscussion]=useState(false),[menu,setMenu]=useState(false);
  const [actionBusy,setActionBusy]=useState(false),[notice,setNotice]=useState(""),[skipped,setSkipped]=useState<number[]>([]);
  const [narrow,setNarrow]=useState(()=>matchMedia("(max-width:980px)").matches);
  const root=useRef<HTMLDivElement>(null), loading=useRef(false), alive=useRef(true), commentsDialog=useRef<HTMLDialogElement>(null), menuRef=useRef<HTMLDivElement>(null);
  const clips=items.filter(p=>!skipped.includes(p.id)).flatMap(p=>p.videos.map(v=>({p,v,key:`${p.id}:${v.id}`})));
  const current=clips.find(c=>c.key===active)??clips[0], index=clips.findIndex(c=>c.key===active);
  async function more() {
    if(loading.current||cursor===null)return;
    loading.current=true;setBusy(true);setError(null);
    try {
      const page=await get<Page<Post>>(`/clips?limit=10&mode=${mode==="search"?"all":mode}&q=${encodeURIComponent(search)}${cursor===undefined?"":`&before=${cursor}`}`);
      if(!alive.current)return;
      setItems(old=>[...old,...page.items.filter(p=>!old.some(o=>o.id===p.id))]);setCursor(page.next_cursor);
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
  useEffect(()=>{if(discussion&&narrow)commentsDialog.current?.showModal();else commentsDialog.current?.close();},[discussion,narrow]);
  useEffect(()=>{
    const close=(e:PointerEvent)=>{if(menuRef.current&&!menuRef.current.contains(e.target as Node))setMenu(false);};
    const escape=(e:KeyboardEvent)=>{if(e.key==="Escape")setMenu(false);};
    document.addEventListener("pointerdown",close);document.addEventListener("keydown",escape);
    return()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("keydown",escape);};
  },[]);
  function step(n:number){const nodes=root.current?.querySelectorAll<HTMLElement>("[data-clip]");const target=nodes?.[Math.max(0,Math.min(clips.length-1,Math.max(0,index)+n))];if(target&&root.current)root.current.scrollTo({top:target.offsetTop,behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});}
  function update(p:Post){setItems(old=>old.map(x=>x.id===p.id?p:x));}
  async function like(){
    if(!current||actionBusy)return;const p=current.p;setActionBusy(true);setError(null);
    try{const removing=p.my_reaction==="like";const result=removing?await del<{likes_count:number}>(`/posts/${p.id}/reactions`):await post<{likes_count:number}>(`/posts/${p.id}/reactions`,{reaction:"like"});update({...p,likes_count:result.likes_count,my_reaction:removing?null:"like"});}catch(e){setError(e);}finally{setActionBusy(false);}
  }
  async function bookmark(){
    if(!current||actionBusy)return;const p=current.p;setActionBusy(true);setError(null);
    try{if(p.bookmarked)await del(`/bookmarks/post/${p.id}`);else await put(`/bookmarks/post/${p.id}`,{});update({...p,bookmarked:!p.bookmarked});setNotice(p.bookmarked?"Убрано из закладок":"Клип сохранён в закладки");setMenu(false);}catch(e){setError(e);}finally{setActionBusy(false);}
  }
  async function share(){if(!current)return;try{const url=`${location.origin}/p/${current.p.id}`;if(navigator.share)await navigator.share({title:current.v.title||"Клип",url});else{await navigator.clipboard.writeText(url);setNotice("Ссылка скопирована");}}catch(e){if(!(e instanceof DOMException&&e.name==="AbortError"))setError(e);}}
  function showComments(){if(narrow)setDiscussion(true);else document.querySelector<HTMLInputElement>(".clips-discussion .comment-form input")?.focus({preventScroll:true});}
  const discussionBody=current&&<Comments key={current.p.id} post={current.p} onCount={n=>update({...current.p,comments_count:n})} onReport={c=>setReport({type:"comment",id:c.id,text:c.text,author:c.author})}/>;
  return <>
    <div class="clips-workspace"><div class="clips-viewer">
      <div class="clips-feed" ref={root} tabIndex={0} aria-label="Вертикальная лента клипов" onKeyDown={e=>{if(e.target!==e.currentTarget)return;if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();step(e.key==="ArrowDown"?1:-1);}}}>
        {clips.map(({p,v,key})=><Clip key={key} clipKey={key} item={p} video={v} active={active===key&&!report&&!(narrow&&discussion)} muted={muted}/>)}
        <div class="clips-end" role="status"><Icon name="clips"/><strong>{busy?"Загружаем клипы…":!clips.length?mode==="mine"?"Ваши клипы будут здесь":mode==="subscriptions"?"Пока нет клипов от подписок":search?"Клипы не найдены":"Пока нет клипов":"Вы посмотрели доступные клипы"}</strong>{!busy&&!clips.length&&<p>{mode==="mine"?"Загрузите видео до 3 минут и опубликуйте его в записи.":"Попробуйте другую вкладку или загляните позже."}</p>}<ErrorLine error={error}/>{!busy&&cursor!==null&&<button onClick={()=>void more()}>{error?"Повторить":"Загрузить ещё"}</button>}</div>
      </div>
      {current&&<aside class="clip-actions" aria-label="Действия с клипом">
        <button class="clip-sound" title={muted?"Включить звук":"Выключить звук"} aria-label={muted?"Включить звук":"Выключить звук"} onClick={()=>setMuted(v=>!v)}><Icon name={muted?"muted":"volume"}/></button>
        <div class="clip-social-actions">
          <button title="Нравится" aria-label="Нравится" aria-pressed={current.p.my_reaction==="like"} disabled={actionBusy} onClick={()=>void like()}><span><Icon name="heart"/></span><small>{count(current.p.likes_count)}</small></button>
          <button title="Комментарии" aria-label="Комментарии к клипу" onClick={showComments}><span><Icon name="message"/></span><small>{count(current.p.comments_count)}</small></button>
          <button title="Поделиться" aria-label="Поделиться клипом" onClick={()=>void share()}><span><Icon name="share"/></span></button>
          <button title="Пропустить в этой ленте" aria-label="Не интересно" onClick={()=>{setSkipped(old=>[...old,current.p.id]);setNotice("Клип скрыт до обновления страницы");}}><span><Icon name="dislike"/></span></button>
          <div class="clip-menu" ref={menuRef}><button title="Ещё" aria-label="Ещё действия с клипом" aria-expanded={menu} onClick={()=>setMenu(v=>!v)}><span><Icon name="more"/></span></button>{menu&&<div class="clip-menu-panel"><TvOutput key={current.key} element={()=>root.current?.querySelectorAll<HTMLVideoElement>("[data-clip] video")[Math.max(0,index)]}/><button disabled={actionBusy} onClick={()=>void bookmark()}><Icon name="bookmark"/>{current.p.bookmarked?"Убрать из закладок":"Сохранить в закладки"}</button><a href={`/p/${current.p.id}`}><Icon name="feed"/>Открыть публикацию</a><button class="danger" onClick={()=>{setReport({type:"post",id:current.p.id,text:current.p.text||current.v.title,author:current.p.author});setMenu(false);}}><Icon name="shield"/>Пожаловаться</button></div>}</div>
        </div>
        <nav class="clips-navigation" aria-label="Листать клипы"><button aria-label="Предыдущий клип" disabled={index<=0} onClick={()=>step(-1)}><Icon name="arrowup"/></button><button aria-label="Следующий клип" disabled={index>=clips.length-1} onClick={()=>step(1)}><Icon name="arrowdown"/></button></nav>
      </aside>}
    </div><aside class="clips-side"><div class="clips-side-nav"><div><strong>Ваш мир в клипах</strong><Icon name="clips"/></div>{navigation}</div>{current&&<><ClipAuthor key={current.p.id} item={current.p} video={current.v}/>{!narrow&&<section class="clips-discussion"><header><h2>Комментарии <span>{count(current.p.comments_count)}</span></h2></header>{discussionBody}</section>}</>}</aside></div>
    {notice&&<div class="clips-notice" role="status">{notice}{skipped.length>0&&<button class="link" onClick={()=>{setSkipped([]);setNotice("");}}>Вернуть скрытые</button>}<button aria-label="Закрыть уведомление" onClick={()=>setNotice("")}><Icon name="close"/></button></div>}{!!clips.length&&<ErrorLine error={error}/>}
    <dialog class="clips-comments-dialog" ref={commentsDialog} aria-label="Комментарии к клипу" onClose={()=>setDiscussion(false)} onClick={e=>{if(e.target===e.currentTarget)setDiscussion(false);}}><header><h2>Комментарии</h2><button aria-label="Закрыть комментарии" onClick={()=>setDiscussion(false)}><Icon name="close"/></button></header>{narrow&&discussion&&discussionBody}</dialog>
    {report&&<ClipReport target={report} close={()=>setReport(null)}/>}
  </>;
}

function ClipAuthor({item,video}:{item:Post;video:PostVideo}) {
  const [expanded,setExpanded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
  const community=useLoad(()=>item.community?get<{my_role:string;members_count:number;visibility:string}>(`/communities/${item.community.id}`):Promise.resolve(null),[item.community?.id]);
  async function join(){if(!item.community||busy)return;setBusy(true);try{await post(`/communities/${item.community.id}/join`);community.reload();}catch(e){setError(e);}finally{setBusy(false);}}
  return <section class="clip-author-panel"><div class="clip-author-line"><a href={item.community?`/c/${item.community.slug}`:`/u/${item.author.username}`}><Avatar user={item.author} size={40}/></a><div>{item.community?<a href={`/c/${item.community.slug}`}><strong>{item.community.name}</strong></a>:<UserLink user={item.author}/>}<span class="muted">{item.community&&community.data?`${count(community.data.members_count)} участников`:`@${item.author.username}`}</span></div>{item.community&&community.data&&!community.data.my_role&&community.data.visibility==="open"&&<button disabled={busy} onClick={()=>void join()}>Подписаться</button>}</div><div class={`clip-description ${expanded?"expanded":""}`}><RichText text={item.text||video.title}/></div>{(item.text||video.title).length>100&&<button class="link" onClick={()=>setExpanded(v=>!v)}>{expanded?"Свернуть":"Ещё"}</button>}<div class="clip-meta"><Time iso={item.created_at}/><span>{duration(video.duration_sec)}</span><span>{count(video.views??0)} просмотров</span></div><ErrorLine error={error||community.error}/></section>;
}

function Clip({item,video,active,muted,clipKey}:{item:Post;video:PostVideo;active:boolean;muted:boolean;clipKey:string}) {
  const ref=useRef<HTMLVideoElement>(null),viewed=useRef(false),reported=useRef(0);
  const previousCount=useRef(0);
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
    if(active&&!document.hidden)play();else v.pause();
    let resume=false;const visibility=()=>{if(document.hidden){resume=!v.paused;v.pause();}else if(active&&resume)play();};
    document.addEventListener("visibilitychange",visibility);return()=>{valid=false;if(active)measure(v,true);v.pause();document.removeEventListener("visibilitychange",visibility);};
  },[active]);
  const nativeHLS=!!document.createElement("video").canPlayType("application/vnd.apple.mpegurl");
  const src=nativeHLS&&video.hls_url?video.hls_url:video.mp4_url;
  function toggle(){const v=ref.current;if(!v||!active)return;if(v.paused)void v.play().catch(()=>setNote("Не удалось воспроизвести видео"));else v.pause();}
  return <article class="clip-card" data-clip={clipKey} aria-label={video.title||"Клип"}><video ref={ref} src={src} poster={video.poster_url} muted={muted} loop playsInline preload={active?"auto":"none"} onPlay={()=>{setPaused(false);if(!viewed.current){viewed.current=true;void post(`/videos/${video.id}/view`).catch(()=>{});}}} onPause={()=>{setPaused(true);if(ref.current)measure(ref.current,true);}} onLoadedMetadata={()=>{if(ref.current&&Number.isFinite(ref.current.duration))setTotal(ref.current.duration);}} onTimeUpdate={()=>{if(ref.current){setProgress(ref.current.currentTime);measure(ref.current);}}} onError={()=>setNote("Видео недоступно. Попробуйте открыть публикацию.")}/>
    <button class={`clip-play ${paused?"is-paused":""}`} aria-label={paused?"Воспроизвести клип":"Приостановить клип"} onClick={toggle}><span><Icon name={paused?"play":"pause"}/></span></button>
    <div class="clip-caption"><Credit item={item} compact/><a class="clip-mobile-author" href={item.community?`/c/${item.community.slug}`:`/u/${item.author.username}`}><Avatar user={item.author} size={32}/><strong>{item.community?.name??fullName(item.author)}</strong></a><p>{item.text||video.title}</p><span class="clip-sound-label"><Icon name="music"/>Звук клипа</span>{(note||!src)&&<p class="clip-playback-note" role="status">{note||"Видео ещё не готово для этого браузера"} <a href={`/p/${item.id}`}>Открыть публикацию</a></p>}</div>
    <div class="clip-timeline"><input type="range" min="0" max={total||1} step="0.1" value={Math.min(progress,total||1)} aria-label="Позиция в клипе" onInput={e=>{const v=ref.current;if(v&&Number.isFinite(v.duration)){v.currentTime=Number(e.currentTarget.value);setProgress(v.currentTime);}}}/><span>{duration(Math.floor(progress))} / {duration(Math.floor(total))}</span></div>
  </article>;
}

export function ClipReport({target,close}:{target:Report;close:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null),[reason,setReason]=useState(""),[detail,setDetail]=useState(""),[busy,setBusy]=useState(false),[sent,setSent]=useState(false),[error,setError]=useState<unknown>(null);
  useEffect(()=>{dialog.current?.showModal();},[]);
  async function send(e:Event){e.preventDefault();if(!reason||busy)return;setBusy(true);setError(null);try{await post("/reports",{target_type:target.type,target_id:target.id,reason:reason+(detail.trim()?`: ${detail.trim()}`:"")});setSent(true);}catch(e){setError(e);}finally{setBusy(false);}}
  return <dialog class="clip-report-dialog" ref={dialog} aria-label="Жалоба" onCancel={e=>{e.preventDefault();if(!busy)close();}} onClose={close}><header><h2>Жалоба</h2><button disabled={busy} aria-label="Закрыть жалобу" onClick={close}><Icon name="close"/></button></header>{sent?<div class="clip-report-success" role="status"><Icon name="shield"/><h3>Жалоба отправлена</h3><p>Модераторы рассмотрят ваше обращение.</p><button class="primary" onClick={close}>Понятно</button></div>:<form onSubmit={send}><blockquote><div><Avatar user={target.author} size={32}/><strong>{fullName(target.author)}</strong></div><p>{target.text||"Клип"}</p></blockquote><fieldset disabled={busy}><legend>Что кажется вам недопустимым?</legend>{["Спам или реклама","Мошенничество","Насилие и вражда","Откровенные изображения","Нарушение личных данных","Другое"].map(r=><label class="clip-report-reason"><input type="radio" name="clip-report-reason" value={r} checked={reason===r} onChange={()=>setReason(r)}/><span>{r}</span><Icon name="chevron"/></label>)}<label class="clip-report-detail">Дополнение <span class="muted">необязательно</span><textarea maxLength={800} value={detail} onInput={e=>setDetail(e.currentTarget.value)} placeholder="Помогите нам разобраться"/></label></fieldset><ErrorLine error={error}/><button class="primary" disabled={busy||!reason}>{busy?"Отправляем…":"Отправить жалобу"}</button></form>}</dialog>;
}

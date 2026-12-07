import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, post } from "./api.js";
import { ErrorLine, useLoad } from "./ui.js";

interface Announcement { id:number; title:string; starts_at:string; status:string; recording_id?:string }
interface Preview { stream:Announcement; reminded:boolean; server_time:string }

/** Only local stream links can become an embed. The server still checks visibility. */
export function livePostId(text:string, origin:string):number|null {
  for (const match of text.matchAll(/(?:^|[\s(\[])(https?:\/\/[^\s<>"']+|\/live\/[^\s<>"']+)/g)) {
    try {
      const url = new URL(match[1].replace(/[).,;!\]]+$/, ""), origin);
      const id = /^\/live\/([1-9]\d*)\/?$/.exec(url.pathname)?.[1];
      if (url.origin === origin && !url.username && !url.password && id && Number.isSafeInteger(Number(id))) return Number(id);
    } catch { /* Ordinary text is not an attachment. */ }
  }
  return null;
}

export function countdownParts(startsAt:string, now:number):number[]|null {
  const date=Date.parse(startsAt);
  if (!Number.isFinite(date)) return null;
  const seconds=Math.max(0,Math.ceil((date-now)/1000));
  return [Math.floor(seconds/86400),Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60,seconds%60];
}

function BroadcastIcon() {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="M8 8a6 6 0 0 0 0 8m8-8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M12 10v4"/></svg>;
}

export function LivePostCard({id, poster}:{id:number; poster?:string}) {
  const root=useRef<HTMLElement>(null);
  const [preview,setPreview]=useState<Preview|null>(null),[error,setError]=useState<unknown>(null);
  const [now,setNow]=useState(Date.now()),[offset,setOffset]=useState(0),[attempt,setAttempt]=useState(0),[busy,setBusy]=useState(false);
  const [visible,setVisible]=useState(false);
  useEffect(()=>{
    if (!window.IntersectionObserver) {setVisible(true);return;}
    const observer=new IntersectionObserver(entries=>setVisible(entries.some(e=>e.isIntersecting)),{rootMargin:"150px"});
    if(root.current)observer.observe(root.current);
    return()=>observer.disconnect();
  },[]);
  useEffect(()=>{
    if (!visible) return;
    let stopped=false, timer:ReturnType<typeof setTimeout>, loading=false, request:AbortController|undefined;
    async function refresh() {
      if(stopped||loading||document.hidden)return;
      loading=true;
      const started=Date.now();
      request=new AbortController();
      const deadline=setTimeout(()=>request?.abort(),10000);
      try {
        const result=await get<Preview>(`/live/${id}/preview`,request.signal);
        if(stopped)return;
        const received=Date.now(), server=Date.parse(result.server_time);
        setOffset(Number.isFinite(server)?server-(started+received)/2:0);
        setNow(received);setPreview(result);setError(null);
      } catch(e) {if(!stopped){setError(e);if(e instanceof ApiError && [401,403,404].includes(e.status))setPreview(null);}}
      finally {clearTimeout(deadline);loading=false;if(!stopped)timer=setTimeout(refresh,15000);}
    }
    function resume(){if(!document.hidden){clearTimeout(timer);void refresh();}}
    void refresh();document.addEventListener("visibilitychange",resume);
    return()=>{stopped=true;clearTimeout(timer);request?.abort();document.removeEventListener("visibilitychange",resume);};
  },[id,visible,attempt]);
  useEffect(()=>{
    if(!visible||preview?.stream.status!=="scheduled")return;
    const timer=setInterval(()=>{if(!document.hidden)setNow(Date.now());},1000);
    return()=>clearInterval(timer);
  },[visible,preview?.stream.status]);
  const stream=preview?.stream, parts=stream?countdownParts(stream.starts_at,now+offset):null;
  const waiting=parts?.every(n=>n===0), live=stream?.status==="live", ended=stream?.status==="ended";
  const unavailable=error instanceof ApiError && [401,403,404].includes(error.status);
  const date=stream&&Number.isFinite(Date.parse(stream.starts_at))?new Date(stream.starts_at).toLocaleString("ru-RU",{day:"numeric",month:"long",hour:"2-digit",minute:"2-digit",timeZoneName:"short"}):"Время уточняется";
  async function remind(){
    if(busy||preview?.reminded)return;setBusy(true);setError(null);
    try{await post(`/live/${id}/action`,{action:"remind"});setPreview(p=>p&&({...p,reminded:true}));}
    catch(e){setError(e);if(e instanceof ApiError&&[401,403,404].includes(e.status))setPreview(null);}finally{setBusy(false);}
  }
  return <section ref={root} class="live-post-card" aria-label="Анонс трансляции">
    <div class={`live-post-cover${live?" is-live":""}`}>
      {poster&&!unavailable&&<img class="live-post-poster" src={poster} alt="" loading="lazy"/>}
      <span class="live-post-kicker"><BroadcastIcon/>{live?"В ПРЯМОМ ЭФИРЕ":ended?"ЭФИР ЗАВЕРШЁН":"SOCIALNET LIVE"}</span>
      <div class="live-post-center">
        <p class="live-post-state" role="status">{unavailable?"Трансляция недоступна":!stream?error?"Не удалось загрузить анонс":"Загружаем анонс…":live?"Присоединяйтесь к трансляции":ended?"Спасибо, что были с нами":waiting?"Ожидаем начала трансляции":parts?"До начала трансляции осталось":"Скоро в эфире"}</p>
        {stream?.status==="scheduled"&&parts&&!waiting&&<div class="live-post-countdown" role="timer" aria-live="off" aria-label={`${parts[0]} д. ${parts[1]} ч. ${parts[2]} мин. ${parts[3]} с.`}>
          {parts.map((n,index)=><div key={index}><strong>{String(n).padStart(2,"0")}</strong><span>{["дней","часов","минут","секунд"][index]}</span></div>)}
        </div>}
        {(live||ended)&&<a class="live-post-play" href={`/live/${id}`}><span aria-hidden="true">▶</span>{live?"Смотреть эфир":stream?.recording_id?"Открыть запись":"Страница эфира"}</a>}
      </div>
      {stream&&<span class="live-post-date">{date}</span>}
    </div>
    {stream&&<div class="live-post-info"><div><a class="live-post-title" href={`/live/${id}`}>{stream.title}</a><p>{ended?"Трансляция завершена":live?"Эфир уже начался":waiting?"Ведущий скоро подключится":"Встречаемся в SocialNet"}</p></div>
      {stream.status==="scheduled"?<button type="button" disabled={busy||preview?.reminded} onClick={()=>void remind()}>{busy?"Сохраняем…":preview?.reminded?"Напоминание включено":"Напомнить"}</button>:<a class="live-post-open" href={`/live/${id}`}>Открыть →</a>}
    </div>}
    {error&&!unavailable&&<div class="live-post-error"><ErrorLine error={error}/><button type="button" onClick={()=>setAttempt(n=>n+1)}>Повторить загрузку</button></div>}
    {unavailable&&<p class="live-post-unavailable">Эфир удалён или доступ к нему ограничен.</p>}
  </section>;
}

export function LivePostPicker({choose,close}:{choose:(id:number)=>void;close:()=>void}) {
  const list=useLoad(()=>get<{items:Announcement[]}>("/live"),[]);
  return <section class="live-post-picker" aria-label="Прикрепить трансляцию"><header><strong>Трансляция в записи</strong><button type="button" class="link" onClick={close}>Закрыть</button></header>
    <p class="muted">Выберите эфир — ссылка превратится в карточку с обратным отсчётом. Можно также вставить ссылку на эфир в текст записи.</p>
    <ErrorLine error={list.error}/>{list.error&&<button type="button" onClick={list.reload}>Повторить</button>}
    {!list.data&&!list.error&&<p role="status">Загружаем эфиры…</p>}
    {list.data&&<div class="live-post-options">{list.data.items.filter(s=>s.status!=="ended").map(s=><button type="button" key={s.id} onClick={()=>choose(s.id)}><BroadcastIcon/><span>{s.title}</span><small>{s.status==="live"?"В эфире":"Скоро"}</small></button>)}</div>}
    {list.data&&!list.data.items.some(s=>s.status!=="ended")&&<p>Пока нет предстоящих трансляций.</p>}
    <a href="/live" target="_blank" rel="noopener">Создать эфир ↗</a>
  </section>;
}

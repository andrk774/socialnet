import { celebrate } from "./socialmotion.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError,get,put,del,withSessionDeadline } from "./api.js";
import {navigate} from "./router.js";
import { Empty, ErrorLine, Loading } from "./ui.js";
import type { Track } from "./music.js";

export const artistHref = (name: string) => `/music/artist?name=${encodeURIComponent(name.trim())}`;

export function ArtistLink({name, onOpen}: {name:string; onOpen?:()=>void}) {
  return name.trim() ? <a class="music-artist-link" href={artistHref(name)} onClick={onOpen}>{name}</a> : <span>Исполнитель не указан</span>;
}

type ArtistStats={tracks:number;minutes:number;added_month:number;listeners_month?:number};
type ArtistResult = {stats?:ArtistStats;name:string; items:Track[]; next_offset:number|null};

type ArtistProps = {name:string; play:(items:Track[])=>void; rows:(items:Track[])=>h.JSX.Element};
function ArtistPicker(){
 const [query,setQuery]=useState("");
 return <section class="music-panel artist-picker" aria-labelledby="artist-picker-title">
  <h1 id="artist-picker-title">Найдите исполнителя</h1>
  <p class="muted">Укажите имя исполнителя или откройте его страницу из списка треков.</p>
  <form onSubmit={e=>{e.preventDefault();if(query.trim())navigate(artistHref(query));}}>
   <label htmlFor="artist-query">Имя исполнителя</label>
   <div class="artist-picker-controls"><input id="artist-query" type="search" value={query} maxLength={256} onInput={e=>setQuery(e.currentTarget.value)} autoComplete="off" required/><button class="primary" type="submit" disabled={!query.trim()}>Открыть</button></div>
  </form><a href="/music">Вернуться к музыке</a>
 </section>;
}
export function MusicArtist(props:ArtistProps){return props.name.trim()?<ArtistDetails key={props.name} {...props}/>:<ArtistPicker/>;}
function artistLoadError(e:unknown){return e instanceof Error&&e.name==="AbortError"?new ApiError(408,"artist_timeout","Загрузка заняла слишком много времени. Повторите попытку."):e;}
function ArtistDetails({name, play, rows}: ArtistProps) {
  const [stats,setStats]=useState<ArtistStats|null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [subscribed,setSubscribed]=useState<boolean|null>(null),[subscribing,setSubscribing]=useState(false);
  const [next, setNext] = useState<number|null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const [subscriptionError,setSubscriptionError]=useState<unknown>(null);
  const pending = useRef(false);
  const alive = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  async function loadSubscription(){
    setSubscriptionError(null);
    try{const v=await withSessionDeadline(signal=>get<{subscribed:boolean}>(`/music/artist/subscription?name=${encodeURIComponent(name)}`,signal));if(alive.current)setSubscribed(v.subscribed);}
    catch(e){if(alive.current)setSubscriptionError(artistLoadError(e));}
  }
  async function load(offset=0) {
    if (pending.current) return;
    pending.current=true; setLoading(true); setError(null);
    try {
      const page=await withSessionDeadline(signal=>get<ArtistResult>(`/music/artist?name=${encodeURIComponent(name)}&offset=${offset}`,signal));
      if (!alive.current) return;
      if(!offset)setStats(page.stats??null);
      setTracks(old=>offset ? [...new Map([...old,...page.items].map(t=>[t.id,t])).values()] : page.items);
      setNext(page.next_offset);
    } catch (e) {if(alive.current)setError(artistLoadError(e));}
    finally {pending.current=false;if(alive.current)setLoading(false);}
  }
  useEffect(()=>{
    if(!document.getElementById("music-artist-styles")) {
      const link=document.createElement("link");link.id="music-artist-styles";link.rel="stylesheet";link.href="/static/music-artist.css";document.head.append(link);
    }
    heading.current?.focus({preventScroll:true});
    void loadSubscription();
    void load();
    return ()=>{alive.current=false;};
  },[]);
  const covers=[...new Set(tracks.map(t=>t.cover_large_url||t.cover_url).filter((url):url is string=>!!url))].slice(0,4);
  return <div class="music-artist-page">
    <nav class="artist-breadcrumb" aria-label="Навигация по музыке"><a href="/music">Музыка</a><span aria-hidden="true">/</span><span>{name || "Исполнитель"}</span></nav>
    <section class="artist-hero" aria-labelledby="artist-name">
      <div class="artist-hero-copy"><span class="artist-eyebrow">ИСПОЛНИТЕЛЬ</span><h1 id="artist-name" ref={heading} tabIndex={-1}>{name || "Исполнитель не указан"}</h1><p>Музыка, к которой хочется возвращаться</p>
        <div class="artist-actions"><button type="button" class="artist-listen" disabled={!tracks.length} onClick={()=>play(tracks)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>Слушать<span>{tracks.length}{next!==null?"+":""}</span></button>
        <button type="button" class="artist-follow" disabled={subscribed===null||subscribing||!tracks.length} onClick={async()=>{setSubscribing(true);setError(null);try{const path=`/music/artist/subscription?name=${encodeURIComponent(name)}`;if(subscribed)await del(path);else {await put(path,{});celebrate("subscriptions");}setSubscribed(!subscribed)}catch(e){setError(e)}finally{setSubscribing(false)}}}>{subscribed?"Вы подписаны":"Подписаться"}</button></div><small class="artist-follow-note">Новые записи подписок — в разделе «Обновления».</small>
      </div>
      <div class={`artist-artwork ${covers.length>1?"artist-artwork-grid":""}`} aria-label="Обложки треков">{covers.length?covers.map(url=><img key={url} src={url} alt="" loading="lazy" onError={e=>{e.currentTarget.style.visibility="hidden";}}/>):<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><path d="M9 17V5l11-2v12M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/></svg>}</div>
    </section>
    {stats&&<section class="music-panel">
      <h2>Исполнитель в SocialNet</h2>
      <p>В каталоге · {stats.tracks} треков · {stats.minutes} мин</p>
      <p>Добавлено за 30 дней · {stats.added_month}{stats.listeners_month&&<span> · Слушателей за 30 дней · {stats.listeners_month}+</span>}</p>
    </section>}
    <section class="music-panel artist-tracks" aria-labelledby="artist-tracks-title" aria-busy={loading}>
      <div class="music-section-head"><h2 id="artist-tracks-title">Треки</h2>{tracks.length>0&&<span class="muted">{tracks.length}{next!==null?"+":""} в подборке</span>}</div>
      <p class="artist-catalog-note">Записи из каталога SocialNet, от новых загрузок к старым.</p>
      <ErrorLine error={error||subscriptionError}/>
      {tracks.length>0&&rows(tracks)}
      {loading&&<Loading/>}
      {!loading&&!error&&!tracks.length&&<Empty>Записей с этим именем пока нет. <a href="/music">Открыть музыку</a></Empty>}
      {!loading&&(error||subscriptionError||next!==null)&&<button type="button" class="ghost artist-load-more" onClick={()=>{if(subscriptionError)void loadSubscription();if(error||!subscriptionError)void load(next??0);}}>{error||subscriptionError?"Повторить":"Показать ещё"}</button>}
    </section>
  </div>;
}

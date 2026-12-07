import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get,put,del } from "./api.js";
import { Empty, ErrorLine, Loading } from "./ui.js";
import type { Track } from "./music.js";

export const artistHref = (name: string) => `/music/artist?name=${encodeURIComponent(name.trim())}`;

export function ArtistLink({name, onOpen}: {name:string; onOpen?:()=>void}) {
  return name.trim() ? <a class="music-artist-link" href={artistHref(name)} onClick={onOpen}>{name}</a> : <span>Исполнитель не указан</span>;
}

type ArtistResult = {name:string; items:Track[]; next_offset:number|null};

export function MusicArtist({name, play, rows}: {name:string; play:(items:Track[])=>void; rows:(items:Track[])=>h.JSX.Element}) {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [subscribed,setSubscribed]=useState<boolean|null>(null),[subscribing,setSubscribing]=useState(false);
  const [next, setNext] = useState<number|null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);
  const pending = useRef(false);
  const alive = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  async function load(offset=0) {
    if (pending.current) return;
    pending.current=true; setLoading(true); setError(null);
    try {
      const page=await get<ArtistResult>(`/music/artist?name=${encodeURIComponent(name)}&offset=${offset}`);
      if (!alive.current) return;
      setTracks(old=>offset ? [...new Map([...old,...page.items].map(t=>[t.id,t])).values()] : page.items);
      setNext(page.next_offset);
    } catch (e) {if(alive.current)setError(e);}
    finally {pending.current=false;if(alive.current)setLoading(false);}
  }
  useEffect(()=>{
    if(!document.getElementById("music-artist-styles")) {
      const link=document.createElement("link");link.id="music-artist-styles";link.rel="stylesheet";link.href="/static/music-artist.css";document.head.append(link);
    }
    heading.current?.focus({preventScroll:true});
    void get<{subscribed:boolean}>(`/music/artist/subscription?name=${encodeURIComponent(name)}`).then(v=>{if(alive.current)setSubscribed(v.subscribed)},e=>{if(alive.current)setError(e)});
    void load();
    return ()=>{alive.current=false;};
  },[]);
  const covers=[...new Set(tracks.map(t=>t.cover_large_url||t.cover_url).filter((url):url is string=>!!url))].slice(0,4);
  return <div class="music-artist-page">
    <nav class="artist-breadcrumb" aria-label="Навигация по музыке"><a href="/music">Музыка</a><span aria-hidden="true">/</span><span>{name || "Исполнитель"}</span></nav>
    <section class="artist-hero" aria-labelledby="artist-name">
      <div class="artist-hero-copy"><span class="artist-eyebrow">ИСПОЛНИТЕЛЬ</span><h1 id="artist-name" ref={heading} tabIndex={-1}>{name || "Исполнитель не указан"}</h1><p>Музыка, к которой хочется возвращаться</p>
        <div class="artist-actions"><button type="button" class="artist-listen" disabled={!tracks.length} onClick={()=>play(tracks)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>Слушать<span>{tracks.length}{next!==null?"+":""}</span></button>
        <button type="button" class="artist-follow" disabled={subscribed===null||subscribing||!tracks.length} onClick={async()=>{setSubscribing(true);setError(null);try{const path=`/music/artist/subscription?name=${encodeURIComponent(name)}`;if(subscribed)await del(path);else await put(path,{});setSubscribed(!subscribed)}catch(e){setError(e)}finally{setSubscribing(false)}}}>{subscribed?"Вы подписаны":"Подписаться"}</button></div><small class="artist-follow-note">Новые записи подписок — в разделе «Обновления».</small>
      </div>
      <div class={`artist-artwork ${covers.length>1?"artist-artwork-grid":""}`} aria-label="Обложки треков">{covers.length?covers.map(url=><img key={url} src={url} alt="" loading="lazy" onError={e=>{e.currentTarget.style.visibility="hidden";}}/>):<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true"><path d="M9 17V5l11-2v12M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/></svg>}</div>
    </section>
    <section class="music-panel artist-tracks" aria-labelledby="artist-tracks-title" aria-busy={loading}>
      <div class="music-section-head"><h2 id="artist-tracks-title">Треки</h2>{tracks.length>0&&<span class="muted">{tracks.length}{next!==null?"+":""} в подборке</span>}</div>
      <p class="artist-catalog-note">Записи из каталога SocialNet, от новых загрузок к старым.</p>
      <ErrorLine error={error}/>
      {tracks.length>0&&rows(tracks)}
      {loading&&<Loading/>}
      {!loading&&!error&&!tracks.length&&<Empty>Записей с этим именем пока нет. <a href="/music">Открыть музыку</a></Empty>}
      {!loading&&(error||next!==null)&&<button type="button" class="ghost artist-load-more" onClick={()=>void load(next??0)}>{error?"Повторить":"Показать ещё"}</button>}
    </section>
  </div>;
}

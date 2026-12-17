import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { Empty, Loading, duration } from "./ui.js";
import { Icon } from "./shellparts.js";
import { ArtistLink } from "./musicartist.js";
import type { Track } from "./music.js";

export function MusicYearBanner({userId, open}: {userId:number; open:()=>void}) {
  const year = new Date().getUTCFullYear();
  const key = "sn-music-recap-" + userId;
  const [hidden, hide] = useState(() => {
    try { return localStorage.getItem(key) === String(year); } catch { return false; }
  });
  if (hidden) return null;
  return <section class="music-recap" style="--winter-image:url(/static/music-winter.webp)" aria-label="Итоги года">
    <h2>Ваши итоги {year}</h2>
    <p>Ваш год в музыке</p>
    <button class="recap-open" type="button" onClick={open}>Посмотреть</button>
    <button class="recap-close" type="button" aria-label="Закрыть баннер с итогами" onClick={()=>{
      hide(true);
      try { localStorage.setItem(key,String(year)); } catch { /* Current visit only. */ }
    }}><Icon name="close"/></button>
  </section>;
}

export function PlayMark({paused=true}:{paused?:boolean}) {
  return <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d={paused?"M6 4.8a1.45 1.45 0 0 1 2.2-1.25l12.1 7.2a1.45 1.45 0 0 1 0 2.5l-12.1 7.2A1.45 1.45 0 0 1 6 19.2z":"M5 4h5v16H5zm9 0h5v16h-5z"}/>
  </svg>;
}

interface HomeTracksProps {
  tracks:Track[];
  current?:string;
  paused:boolean;
  busy:boolean;
  showAll:()=>void;
  toggle:(tracks:Track[], index:number)=>void;
  actions:(item:Track, close:()=>void)=>h.JSX.Element;
}

function ShelfItem({item,playing,current,toggle,open}:{
  item:Track;playing:boolean;current:boolean;toggle:()=>void;open:()=>void;
}) {
  const [broken,setBroken]=useState(false);
  const src=item.cover_thumb_url||item.cover_url;
  useEffect(()=>setBroken(false),[src]);
  const version=item.title.match(/\s+(?:Radio Edit|Original Mix|Extended Mix|Club Mix|Original|Remix)$/i)?.[0];
  return <li class={current?"library-song is-current":"library-song"}>
    <button type="button" class="song-cover" onClick={toggle}
      aria-label={(playing?"Пауза: ":"Слушать: ")+item.artist+" — "+item.title}>
      {src&&!broken&&<img alt="" loading="lazy" src={src} onError={()=>setBroken(true)}/>}
      <PlayMark paused={!playing}/>
    </button>
    <div class="song-label">
      <button type="button" class="song-name" title={item.title} tabIndex={-1} onClick={toggle}>
        <span>{version?item.title.slice(0,-version.length):item.title}{version&&<span class="song-version">{version}</span>}</span>
        {item.explicit&&<span class="profile-track-explicit" title="Ненормативная лексика" aria-label="Ненормативная лексика" role="img">!</span>}
      </button>
      <span class="song-artist" title={item.artist}><ArtistLink name={item.artist}/></span>
    </div>
    <span class="song-duration">{duration(item.duration_sec)}</span>
    <button type="button" class="song-menu" aria-haspopup="dialog" aria-label={"Действия: "+item.title} onClick={open}><Icon name="more"/></button>
  </li>;
}

export function HomeTracks({tracks,current,paused,busy,showAll,toggle,actions}:HomeTracksProps) {
  const shelf=useRef<HTMLOListElement>(null);
  const dialog=useRef<HTMLDialogElement>(null);
  const [selected,select]=useState<Track|null>(null);
  const [edges,show]=useState({left:false,right:false});
  useEffect(()=>{
    const el=shelf.current;
    if(!el)return;
    const measure=()=>{
      const left=el.scrollLeft>1, right=el.scrollWidth-el.scrollLeft-el.clientWidth>1;
      show(old=>old.left===left&&old.right===right?old:{left,right});
    };
    const observer=new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener('scroll',measure);
    measure();
    return ()=>{observer.disconnect();el.removeEventListener('scroll',measure)};
  },[tracks.length]);
  const close=()=>dialog.current?.close();
  function step(dir:number) {
    const el=shelf.current;
    if(!el)return;
    const column=el.firstElementChild?.getBoundingClientRect().width??el.clientWidth;
    el.scrollBy({left:dir*(column+8),behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
  }
  return <section class="music-panel home-tracks" aria-label="Мои треки">
    <div class="music-section-head"><h2>Мои треки</h2>
      <button type="button" class="link shelf-all" onClick={showAll}>Показать все<Icon name="chevron"/></button>
    </div>
    {!tracks.length?(busy?<Loading/>:<Empty>Добавьте первые треки через кнопку загрузки или поиск.</Empty>):
    <div class="song-carousel">
      <ol class="song-columns" ref={shelf}>
        {tracks.slice(0,15).map((t,i)=><ShelfItem item={t} key={t.id} current={current===t.id}
          playing={current===t.id&&!paused} toggle={()=>toggle(tracks,i)}
          open={()=>{select(t);dialog.current?.showModal()}}/>)}
      </ol>
      {edges.left&&<button type="button" class="song-prev" aria-label="Предыдущие треки" onClick={()=>step(-1)}><Icon name="chevron"/></button>}
      {edges.right&&<button type="button" class="song-next" aria-label="Следующие треки" onClick={()=>step(1)}><Icon name="chevron"/></button>}
    </div>}
    <dialog class="music-dialog song-dialog" ref={dialog} aria-label="Действия с треком" onClose={()=>select(null)}>
      <button class="music-dialog-close" onClick={close} aria-label="Закрыть окно">×</button>
      {selected&&<div><h2>{selected.title}</h2><p class="muted">{selected.artist}</p>
        <div class="song-commands">{actions(selected,close)}</div>
      </div>}
    </dialog>
  </section>;
}

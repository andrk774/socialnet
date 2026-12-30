import {ActionMenu,MotionList} from "./creator-surfaces.js";
import {reorder,MangoStatus} from "./mango-ui.js";
import {CoverPrompt,PlaylistArt} from "./musicprompt.js";
import { MusicList } from "./musiclist.js";
import { MusicYearBanner, PlayMark, HomeTracks } from "./musichome.js";
import { MusicDeck, RepeatMode } from "./musicdeck.js";
import {musicFragment} from "./musicfragment.js";
import {Wave,waveBatch} from "./musicrecommendations.js";
import { MusicDiscovery, YearInMusic } from "./musicdiscovery.js";
import { MusicArtist, ArtistLink, artistHref } from "./musicartist.js";
import {connectPlayback,publishPlayback} from "./playback.js";
import { ListenControls } from "./listen.js";
import { MusicFriends } from "./musicfriends.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { Page, del, get, post } from "./api.js";
import { Empty, ErrorLine, Loading, duration, useLoad } from "./ui.js";
import { MediaUpload } from "./uploads.js";
import { Icon } from "./shellparts.js";
import type { MiniPlayerState } from "./miniplayer.js";
import { navigate, usePath } from "./router.js";

import { MusicDownloads, OfflineMusic } from "./offlinemusic.js";
import { MusicImport } from "./musicimport.js";
import { VKMusicImport } from "./browsermusicimport.js";

export interface Track { explicit?:boolean; id: string; title: string; artist: string; duration_sec: number; url: string; cover_url?: string; cover_large_url?: string; cover_thumb_url?: string; cover_original_url?: string; cover_width?: number; cover_height?: number; in_my_music: boolean }
interface Playlist { cover_url?:string; id: number; title: string; track_count: number; tracks?: Track[] }
const primaryTabs = [
  ["home", "Главная"], ["mine", "Моя музыка"],
] as const;
const discoveryTabs = [
  ["browse", "Обзор", "grid"], ["radio", "Радио", "music"], ["updates", "Обновления", "bell"],
] as const;
const extraTabs = [
  ["playlists", "Плейлисты", "feeds"], ["offline", "Офлайн", "download"], ["year", "Музыкальный профиль", "calendar"],
] as const;
const mainTabs = [...primaryTabs,...discoveryTabs] as const;
type Tab = typeof mainTabs[number][0] | typeof extraTabs[number][0];

function MusicTabs({tab, select, listen}: {tab: Tab; select: (id: Tab) => void; listen:()=>void}) {
  const more = useRef<HTMLDetailsElement>(null);
  const current = extraTabs.find(([id]) => id === tab);
  const compact = discoveryTabs.find(([id])=>id===tab);
  function close() {
    if (more.current) more.current.open = false;
  }
  function returnFocus() {
    close();
    more.current?.querySelector("summary")?.focus();
  }
  useEffect(() => {
    const outside = (e: Event) => {
      if (more.current?.open && !more.current.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    window.addEventListener("sn-navigate", close);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("sn-navigate", close);
    };
  }, []);
  return <nav aria-label="Разделы музыки">
    {mainTabs.map(([id, label]) =>
      <button key={id} data-section={id} type="button" class={tab === id ? "music-tab active" : "music-tab"}
        aria-pressed={tab === id} onClick={() => select(id)}>{label}</button>)}
    <details class="music-more" ref={more} onKeyDown={e => {
      if (e.key === "Escape" && more.current?.open) {
        e.preventDefault();
        e.stopPropagation();
        returnFocus();
      }
    }}>
      <summary class={current ? "music-tab active" : compact ? "music-tab compact-current" : "music-tab"}
        aria-label={current ? "Ещё разделы музыки · " + current[1] : "Ещё"}>
        <span class="more-tab-name">{current ? (tab==="year"?"Профиль":current[1]) : "Ещё"}</span>
        {compact&&<span class="compact-tab-name">{compact[1]}</span>}
        <Icon name="chevron"/>
      </summary>
      <div class="music-more-list">
        {[...discoveryTabs,...extraTabs].map(([id, label, icon]) =>
          <button key={id} data-section={id} class="music-more-item" type="button" aria-pressed={tab === id}
            onClick={() => { returnFocus(); select(id); }}>
            <Icon name={icon}/>{label}
          </button>)}
        <button type="button" class="music-more-item listen-together" aria-haspopup="dialog"
          onClick={()=>{returnFocus();listen()}}><Icon name="people"/>Слушать вместе · Мои устройства</button>
      </div>
    </details>
  </nav>;
}

export function MusicPage({ userId, active=true, onPlayerChange }: { userId: number; active?:boolean; onPlayerChange?:(state:MiniPlayerState|null)=>void }) {
  const [tab, setTab] = useState<Tab>("home");
  useEffect(() => {
    const home = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== "/music") return;
      setTab("home"); setSelected(null); setQuery(""); setSearch("");
      transferDialog.current?.close(); uploadDialog.current?.close();
    };
    window.addEventListener("sn-navigate", home);
    return () => window.removeEventListener("sn-navigate", home);
  }, []);
  const [tracks, setTracks] = useState<Track[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const playlists = useLoad(() => get<{ items: Playlist[] }>(`/users/${userId}/playlists`), [userId]);
  const [selected, setSelected] = useState<Playlist | null>(null);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const results = useLoad(() => search.length >= 2 ? get<{ items: Track[] }>(`/search?type=tracks&q=${encodeURIComponent(search)}`) : Promise.resolve(null), [search]);
  const openListening = useRef<()=>void>(null);
  const uploadDialog = useRef<HTMLDialogElement>(null);
  const transferDialog = useRef<HTMLDialogElement>(null);
  function openTransfer(){transferDialog.current?.showModal();}
  const createDialog = useRef<HTMLDialogElement>(null);
  const mixDialog = useRef<HTMLDialogElement>(null);
  const addDialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [dialogError, setDialogError] = useState<unknown>(null);
  const [addTrack, setAddTrack] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [position, setPosition] = useState(0);
  const [source, setSource] = useState("mine");
  const [order, setOrder] = useState("shuffle");
  const [draftSource, setDraftSource] = useState("mine");
  const [draftOrder, setDraftOrder] = useState("shuffle");
  const audio = useRef<HTMLAudioElement>(null);
  const playing = queue[position];
  const [paused, setPaused] = useState(true);
  const [elapsed, setElapsed] = useState(0);
  const [length, setLength] = useState(0);
  const [repeat,setRepeat] = useState<RepeatMode>("off");
  const [shuffle,setShuffle] = useState(false);
  const [autoplay,setAutoplay]=useState(true),[resumeAt,setResumeAt]=useState(0),[restored,setRestored]=useState(false);
  const [restoreNotice,setRestoreNotice]=useState("");
  const [sharedLinkError,setSharedLinkError]=useState("");
  const userStarted=useRef(false);
  const selectionVersion=useRef(0);
  const path=usePath();
  const artistPage=path.split("?")[0]==="/music/artist";
  const artistName=new URLSearchParams(path.split("?")[1]??"").get("name")?.trim()??"";
  const sharedParams=new URLSearchParams(path.split("?")[1]??"");
  const [fragment,setFragment]=useState<{start:number;end:number}|null>(null);
  useEffect(()=>{
    if(fragment&&!paused&&elapsed>=fragment.end){
      audio.current?.pause();setFragment(null);
      setRestoreNotice("Фрагмент завершён. Нажмите воспроизведение, чтобы слушать дальше.");
    }
  },[elapsed,fragment,paused]);
  const sharedValue=sharedParams.get("track")??"";
  const sharedTrackId=path.split("?")[0]==="/music"&&sharedParams.getAll("track").length===1&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sharedValue)?sharedValue.toLowerCase():"";
  useEffect(()=>{let alive=true;userStarted.current=false;setRestored(false);setQueue([]);setPosition(0);setRestoreNotice("");
    async function restore(){
      try{if(sharedTrackId)return;const raw=localStorage.getItem("sn-player-state-"+userId);if(!raw)return;const data=JSON.parse(raw);
        if(!Array.isArray(data.ids)||data.ids.length>200||!data.ids.every((x:unknown)=>typeof x==="string"&&/^[a-zA-Z0-9_-]{1,100}$/.test(x)))return;
        const savedIndex=Number.isSafeInteger(data.position)?Math.max(0,Math.min(data.ids.length-1,data.position)):0;
        const fetched:Track[]=[];let currentFound=false;let newIndex=0;
        for(let start=0;start<data.ids.length;start+=8){
          const batch=await Promise.all(data.ids.slice(start,start+8).map((id:string)=>get<Track>("/tracks/"+encodeURIComponent(id)).catch(()=>null)));
          for(let j=0;j<batch.length;j++){const t=batch[j];if(t){if(start+j===savedIndex){newIndex=fetched.length;currentFound=true}fetched.push(t)}}
          if(!alive||userStarted.current)return;
        }
        if(fetched.length&&alive&&!userStarted.current){setAutoplay(false);setResumeAt(currentFound&&Number.isFinite(data.elapsed)?Math.max(0,data.elapsed):0);setPosition(newIndex);setQueue(fetched);setRepeat(["off","track","queue"].includes(data.repeat)?data.repeat:"off");setShuffle(data.shuffle===true);setRestoreNotice(fetched.length===data.ids.length?"Очередь восстановлена. Нажмите воспроизведение, чтобы продолжить.":"Очередь восстановлена частично: некоторые треки сейчас недоступны.")}
      }catch{}finally{if(alive&&!sharedTrackId)setRestored(true)}
    }void restore();return()=>{alive=false};
  },[userId]);
  useEffect(()=>{
    setSharedLinkError("");
    if(!sharedTrackId)return;
    let alive=true;const version=++selectionVersion.current;userStarted.current=true;setError(null);
    void get<Track>("/tracks/"+encodeURIComponent(sharedTrackId)).then(track=>{
      if(!alive||version!==selectionVersion.current)return;
      const clip=musicFragment(sharedParams,track.duration_sec);
      const start=clip?.start??0;
      setWave(null);setRepeat("off");setFragment(clip);audio.current?.pause();if(audio.current&&playing?.id===track.id)audio.current.currentTime=start;
      setAutoplay(false);setResumeAt(start);setElapsed(start);setPaused(true);setShuffle(false);setPosition(0);setQueue([track]);setRestored(true);
      setRestoreNotice(clip?`Фрагмент ${duration(start)} — ${duration(clip.end)}. Нажмите воспроизведение.`:"Трек по ссылке. Нажмите воспроизведение.");
    }).catch(()=>{if(alive&&version===selectionVersion.current)setSharedLinkError("Трек по ссылке недоступен. Проверьте подключение или откройте ссылку повторно.")});
    return()=>{alive=false};
  },[userId,sharedTrackId,sharedParams.getAll("start").join(","),sharedParams.getAll("end").join(",")]);
  useEffect(()=>{if(!restored)return;try{if(queue.length)localStorage.setItem("sn-player-state-"+userId,JSON.stringify({ids:queue.slice(Math.max(0,position-50),Math.max(0,position-50)+200).map(t=>t.id),position:position-Math.max(0,position-50),elapsed,repeat,shuffle}));else localStorage.removeItem("sn-player-state-"+userId)}catch{}},[restored,userId,queue,position,Math.floor(elapsed/5),paused,repeat,shuffle]);
  const resumeSnapshot=useRef({userId,queue,position,elapsed,repeat,shuffle,restored});resumeSnapshot.current={userId,queue,position,elapsed,repeat,shuffle,restored};
  useEffect(()=>{const save=()=>{const v=resumeSnapshot.current;if(!v.restored||!v.queue.length)return;const start=Math.max(0,v.position-50);try{localStorage.setItem("sn-player-state-"+v.userId,JSON.stringify({ids:v.queue.slice(start,start+200).map(t=>t.id),position:v.position-start,elapsed:audio.current?.currentTime??v.elapsed,repeat:v.repeat,shuffle:v.shuffle}))}catch{}};window.addEventListener("pagehide",save);return()=>{save();window.removeEventListener("pagehide",save)}},[]);
  const [recent,setRecent] = useState<Track[]>(()=>{try{const data=JSON.parse(localStorage.getItem(`sn-listening-${userId}`)??"[]");return Array.isArray(data)?data.filter(t=>typeof t?.id==="string"&&typeof t?.title==="string"&&typeof t?.url==="string").slice(0,24):[];}catch{return [];}});
  const [wave,setWave]=useState<Wave|null>(null);
  const waveRound=useRef(0);
  useEffect(()=>{
    if(!wave||repeat!=="off")return;
    if(!queue.length){setWave(null);return}
    if(queue.length-position>3)return;
    const batch=waveBatch(wave,tracks,recent,queue,++waveRound.current);
    if(!batch.length){setWave(null);return}
    const trim=Math.max(0,position-50);
    setQueue([...queue.slice(trim),...batch]);setPosition(position-trim);
  },[wave,queue,position,repeat]);
  function updateHidden(id:string,hidden:boolean){
    if(!wave)return;
    const ids=wave.hidden.filter(value=>value!==id);
    if(hidden)ids.push(id);
    setWave({...wave,hidden:ids});
    if(hidden)setQueue(q=>q.filter((track,i)=>i<=position||track.id!==id));
  }
  function startWave(w:Wave|null){
    if(!w){setWave(null);return}
    waveRound.current=0;
    const batch=waveBatch(w,tracks,recent,[],0);
    if(batch.length){
      if(playing?.id===batch[0].id&&audio.current?.paused)void audio.current.play().catch(()=>setRestoreNotice("Нажмите воспроизведение, чтобы продолжить."));
      play(batch);setWave(w);setRepeat("off");
    }
  }
  function heard(t:Track) {setRecent(old=>{const next=[t,...old.filter(x=>x.id!==t.id)].slice(0,24);try{localStorage.setItem(`sn-listening-${userId}`,JSON.stringify(next));}catch{}return next;});}
  function nextTrack(){setAutoplay(true);setResumeAt(0);if(position+1<queue.length)setPosition(position+1);else if(repeat==="queue")setPosition(0);}
  function choosePosition(index:number){selectionVersion.current++;userStarted.current=true;setSharedLinkError("");setRestored(true);setAutoplay(true);setResumeAt(0);setRestoreNotice("");if(index===position)void audio.current?.play().catch(()=>{});else setPosition(index);}
  function moveQueue(index:number,offset:number){
    const next=reorder(queue,index,index+offset,position);
    if(next.rows===queue)return;
    setQueue(next.rows);setPosition(next.current);setShuffle(false);
  }
  function removeQueue(index:number){setQueue(queue.filter((_,i)=>i!==index));if(index<position)setPosition(position-1);else if(index===position){setAutoplay(!paused);setResumeAt(0);setPosition(Math.min(position,Math.max(0,queue.length-2)));}}
  function toggleShuffle(){if(shuffle){setShuffle(false);return;}const seen=new Set(queue.slice(0,position+1).map(t=>t.id));const rest=queue.slice(position+1).filter(t=>{if(seen.has(t.id))return false;seen.add(t.id);return true});for(let i=rest.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[rest[i],rest[j]]=[rest[j],rest[i]]}setQueue([...queue.slice(0,position+1),...rest]);setShuffle(true);}
  async function load(after?: number) {
    setBusy(true); setError(null);
    try {
      const page = await get<Page<Track>>(`/users/${userId}/music?limit=50${after ? `&before=${after}` : ""}`);
      setTracks((old) => after ? [...old, ...page.items] : page.items); setCursor(page.next_cursor);
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  useEffect(() => { void load(); }, [userId]);
  useEffect(() => { const timer = setTimeout(() => setSearch(query.trim()), 300); return () => clearTimeout(timer); }, [query]);
  const act = async (fn: () => Promise<void>) => { setError(null); try { await fn(); } catch (e) { setError(e); } };
  const play = (items: Track[], index = 0) => { setFragment(null);setWave(null);selectionVersion.current++;userStarted.current=true;setSharedLinkError("");setRestored(true);setAutoplay(true);setResumeAt(0);setRestoreNotice("");setShuffle(false);setQueue(items); setPosition(index); };
  const toggleTrack = (items: Track[], index: number) => {
    const el = audio.current;
    if (playing?.id !== items[index].id || !el) { setPaused(true); play(items, index); return; }
    if (el.paused) void el.play().catch(() => setError(new Error("Нажмите воспроизведение в плеере.")));
    else el.pause();
  };
  useEffect(()=>{connectPlayback({toggle:toggleTrack,mix:mixFromTrack,playlistChanged:playlists.reload,
    libraryRemoved:id=>{
      setTracks(old=>old.filter(t=>t.id!==id));
      setQueue(old=>old.map(t=>t.id===id?{...t,in_my_music:false}:t));
    },
    next:(track)=>{if(!playing)play([track]);else{setShuffle(false);setQueue(q=>[...q.slice(0,position+1),track,...q.slice(position+1)]);}},
    seek:(time)=>{if(audio.current)audio.current.currentTime=time;}});return()=>connectPlayback(null);},[queue,position]);
  useEffect(()=>{publishPlayback(playing?{id:String(playing.id),paused,elapsed,length}:null);},[playing?.id,paused,elapsed,length]);
  useEffect(()=>()=>publishPlayback(null),[]);
  useEffect(()=>{onPlayerChange?.(playing?{id:playing.id,title:playing.title,artist:playing.artist,paused,previousEnabled:position>0,nextEnabled:position+1<queue.length||repeat==="queue",previous:()=>choosePosition(Math.max(0,position-1)),toggle:()=>toggleTrack(queue,position),next:nextTrack}:null);},[queue,position,paused,shuffle,repeat,onPlayerChange]);
  useEffect(()=>()=>onPlayerChange?.(null),[onPlayerChange]);
  useEffect(()=>{
    if(!playing)return;
    const onCommand=(event:Event)=>{
      const {op,report}=(event as CustomEvent<{op:string;report:(name:string)=>void}>).detail;
      if(op==="toggle")toggleTrack(queue,position);
      if(op==="previous"&&position>0)choosePosition(position-1);
      if(op==="next")nextTrack();
      const index=op==="next"?(queue[position+1]?position+1:repeat==="queue"?0:position):op==="previous"?Math.max(0,position-1):position;
      const track=queue[index]||playing;
      report(track.artist+" · "+track.title);
    };
    window.addEventListener("mango-player-command",onCommand);
    return ()=>window.removeEventListener("mango-player-command",onCommand);
  },[playing,queue,position,repeat,paused]);
  useEffect(()=>{if(!active){for(const ref of [uploadDialog,transferDialog,createDialog,mixDialog,addDialog])ref.current?.close();}},[active]);
  async function mix() {
    setBusy(true); setError(null);
    try {
      let items: Track[];
      if (source === "mine") {
        items = []; let before: number | null = null;
        do {
          const page: Page<Track> = await get(`/users/${userId}/music?limit=50${before ? `&before=${before}` : ""}`);
          items.push(...page.items); before = page.next_cursor;
        } while (before !== null);
      } else items = (await get<Playlist>(`/playlists/${source}`)).tracks ?? [];
      if (order === "shuffle") for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [items[i], items[j]] = [items[j], items[i]]; }
      if (!items.length) throw new Error("В выбранной коллекции пока нет треков. Добавьте музыку и попробуйте снова.");
      play(items);
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  async function create(e: Event) {
    e.preventDefault(); if (saving) return; setSaving(true); setDialogError(null);
    try { const pl = await post<Playlist>("/playlists", { title }); playlists.reload(); setSelected(pl); setTab("playlists"); setQuery(""); createDialog.current?.close(); setTitle(""); }
    catch (err) { setDialogError(err); } finally { setSaving(false); }
  }
  async function mixFromTrack(track: Track) {
    setBusy(true); setError(null);
    try {
      const collection: Track[] = []; let before: number | null = null;
      do {
        const page: Page<Track> = await get(`/users/${userId}/music?limit=50${before ? `&before=${before}` : ""}`);
        collection.push(...page.items); before = page.next_cursor;
      } while (before !== null);
      const unique = [...new Map(collection.filter(t => t.id !== track.id).map(t => [t.id,t])).values()];
      const artist = track.artist.trim().toLocaleLowerCase();
      const related = unique.filter(t => artist && t.artist.trim().toLocaleLowerCase() === artist);
      const others = unique.filter(t => !related.includes(t));
      for (const group of [related, others]) for (let i=group.length-1;i>0;i--) {
        const j=Math.floor(Math.random()*(i+1)); [group[i],group[j]]=[group[j],group[i]];
      }
      setShuffle(false); setRepeat("off"); play([track,...related,...others]);return true;
    } catch (e) { setError(e);return false; } finally { setBusy(false); }
  }
  const openPlaylist = (id: number) => act(async () => { setSelected(await get<Playlist>(`/playlists/${id}`)); setTab("playlists"); setQuery(""); });
  useEffect(()=>{
    if(!active||path.split("?")[0]!=="/music")return;
    const section=sharedParams.get("section");
    const playlist=sharedParams.get("playlist");
    if(section==="year"||section==="mine"){
      setTab(section);setSelected(null);setQuery("");setSearch("");
    }else if(playlist&&/^[1-9]\d*$/.test(playlist)){
      const abort=new AbortController();
      setQuery("");setSearch("");setSelected(null);setTab("playlists");setError(null);
      get<Playlist>(`/playlists/${playlist}`,abort.signal).then(p=>{if(!abort.signal.aborted)setSelected(p)},e=>{if(!abort.signal.aborted)setError(e)});
      return ()=>abort.abort();
    }
    return undefined;
  },[active,path]);
  const available = selected && tab === "playlists" ? selected.tracks ?? [] : tracks;
  const visible = search.length >= 2 ? results.data?.items ?? [] : available;
  function changeTab(id:Tab) {
    if (id === "offline") audio.current?.pause();
    setTab(id);
    setSelected(null);
    setQuery("");
    setSearch("");
    setError(null);
  }
  function trackCommands(t:Track, close?:()=>void) {
    return <>
      <button disabled={busy} onClick={e=>{
        e.currentTarget.closest("details")?.removeAttribute("open");
        close?.();void mixFromTrack(t);
      }}>Микс по треку</button>
      <button onClick={()=>{
        close?.();
        if (!playing) play([t]);
        else {setShuffle(false);setQueue(q=>[...q.slice(0,position+1),t,...q.slice(position+1)])}
      }}>Воспроизвести следующей</button>
      <button onClick={()=>{close?.();setAddTrack(t);setDialogError(null);addDialog.current?.showModal()}}>Добавить в плейлист</button>
      <button onClick={()=>{close?.();setDialogError(null);createDialog.current?.showModal()}}>Новый плейлист</button>
      {tracks.some(x=>x.id===t.id)&&<button class="danger" onClick={()=>{
        if(!confirm("Убрать «"+t.title+"» из моей музыки?"))return;
        close?.();
        void act(async()=>{await del(`/tracks/${t.id}/my-music`);await load();results.reload()});
      }}>Удалить из моей музыки</button>}
      <MusicDownloads track={t} userId={userId}/>
    </>;
  }
  const rows = (items: Track[]) => <MotionList as="ol" class="tracks music-tracks">{items.map((t, i) => <li key={t.id}>
    <button class={playing?.id === t.id ? "track-btn on" : "track-btn"} aria-label={`${playing?.id === t.id && !paused ? "Пауза" : "Слушать"}: ${t.artist} — ${t.title}`} onClick={() => toggleTrack(items, i)}>{t.cover_url && <img class="music-track-cover" src={t.cover_thumb_url||t.cover_url} alt="" loading="lazy"/>}<span class="track-play-symbol">{playing?.id === t.id && !paused ? "Ⅱ" : "▶"}</span></button>
    <span class="music-track-title"><strong>{t.title}</strong><small><ArtistLink name={t.artist}/></small><span class="sr-only">{t.artist} — {t.title}</span></span><span class="muted">{duration(t.duration_sec)}</span>
    <div class="music-track-actions"><button class="icon-btn" title="Добавить в плейлист" aria-label={`Добавить в плейлист: ${t.title}`} onClick={() => { setAddTrack(t); setDialogError(null); addDialog.current?.showModal(); }}><Icon name="plus" /></button>
    {!t.in_my_music && !tracks.some((x) => x.id === t.id) && <button class="link" onClick={() => act(async () => { await post(`/tracks/${t.id}/my-music`); await load(); results.reload(); })}>Себе</button>}
    {selected && tab === "playlists" && search.length < 2 && <button class="icon-btn" aria-label={`Убрать из плейлиста: ${t.title}`} onClick={() => act(async () => { await del(`/playlists/${selected.id}/tracks/${t.id}`); setSelected(await get(`/playlists/${selected.id}`)); playlists.reload(); })}>×</button>}
    <button class="icon-btn" disabled={busy} title="Микс по треку" aria-label={`Микс по треку: ${t.title}`} onClick={()=>void mixFromTrack(t)}><Icon name="music" /></button>
    <ActionMenu class="track-menu"><summary aria-label={`Действия: ${t.title}`} title="Действия с треком">•••</summary><div class="track-menu-panel">
      {trackCommands(t)}
    </div></ActionMenu></div></li>)}</MotionList>;
  const cards = <div class="music-playlists">{playlists.data?.items.map((pl, i) => <button key={pl.id} class={`playlist-card tone-${i % 4}`} onClick={() => openPlaylist(pl.id)}><PlaylistArt user={userId} list={pl.id} cover={pl.cover_url}/><strong>{pl.title}</strong><small>Треков: {pl.track_count}</small></button>)}</div>;
  const dialogClose = (ref: typeof mixDialog) => <button type="button" class="music-dialog-close" aria-label="Закрыть окно" onClick={() => ref.current?.close()}>×</button>;
  return <section class="music-page">
    <h1 class="sr-only">Музыка</h1>
    {restoreNotice&&<p class="music-restore-notice" role="status">{restoreNotice}<button class="link" onClick={()=>setRestoreNotice("")}>Скрыть</button></p>}
    {playing&&<MusicDeck userId={userId} onPlaylist={()=>{setAddTrack(playing);setDialogError(null);addDialog.current?.showModal();}} onArtist={()=>navigate(artistHref(playing.artist))} onMix={()=>void mixFromTrack(playing)} track={playing} queue={queue} position={position} audioRef={audio} repeat={repeat} shuffle={shuffle} autoplay={autoplay} resumeAt={resumeAt} onTransfer={openTransfer}
      onState={s=>{setPaused(s.paused);setElapsed(s.elapsed);setLength(s.length)}} onHeard={heard} onListen={t=>{void post("/tracks/"+t.id+"/listen",{}).catch(()=>{})}}
      next={nextTrack} previous={()=>choosePosition(Math.max(0,position-1))} choose={choosePosition} move={moveQueue} remove={removeQueue} setRepeat={setRepeat} toggleShuffle={toggleShuffle}
      retry={async()=>{try{const fresh=await get<Track>("/tracks/"+playing.id);setQueue(q=>q.map(t=>t.id===fresh.id?fresh:t))}catch{setError(new Error("Не удалось обновить ссылку на трек."))}}}/>}
    <ListenControls key={userId} owner={userId} openFromMenu={artistPage?undefined:openListening} autoAllowed={!sharedTrackId&&!userStarted.current} promote={id=>{
      setQueue(q=>{
        const index=q.findIndex((t,i)=>i>position&&t.id===id);
        if(index<=position+1)return q;
        const next=q.slice();next.splice(position+1,0,...next.splice(index,1));return next;
      });
    }} active={active} queue={queue} position={position} audio={audio} restore={v=>{
      selectionVersion.current++;userStarted.current=true;setRestored(true);setSharedLinkError("");setRestoreNotice("");
      setFragment(null);setWave(null);const at=v.position_ms/1000,el=audio.current;
      if(el&&playing?.id===v.tracks[v.index].id){
        el.currentTime=at;
        if(v.playing)void el.play().catch(()=>setRestoreNotice("Нажмите воспроизведение, чтобы продолжить."));else el.pause();
      }else el?.pause();
      setRepeat("off");setShuffle(false);setAutoplay(v.playing);setResumeAt(at);setElapsed(at);
      setQueue(v.tracks);setPosition(v.index);
    }}/>
    {artistPage?<><ErrorLine error={error??playlists.error}/><MusicArtist key={artistName} name={artistName} play={play} rows={rows}/></>:<>
    {active&&tab==="home"&&<MusicYearBanner userId={userId} open={()=>changeTab("year")}/>}
    <div class="music-panel music-top">
      <div class="music-navigation">
        <MusicTabs tab={tab} select={changeTab} listen={()=>openListening.current?.()}/>
        <div class="music-tools">
          <button class="icon-btn" title="Загрузить аудиозапись" aria-label="Загрузить аудиозапись" onClick={()=>uploadDialog.current?.showModal()}><Icon name="upload"/></button>
          <button class="icon-btn" title="Создать плейлист" aria-label="Создать плейлист" onClick={()=>{setDialogError(null);createDialog.current?.showModal()}}>
            <svg class="nav-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
              <path d="M3 5h16M3 11h10M3 17h7m7-6v10m-5-5h10"/>
            </svg>
          </button>
          {!playing&&<button type="button" class="icon-btn" title="Перенос из других сервисов" aria-label="Перенос из других сервисов" aria-haspopup="dialog" aria-controls="music-transfer-dialog" onClick={openTransfer}><Icon name="download"/></button>}
        </div>
        <div class="music-search"><Icon name="search"/>
          <input type="search" placeholder="Поиск музыки" aria-label="Поиск музыки" value={query} onInput={e=>setQuery(e.currentTarget.value)}/>
        </div>
      </div>
      {tab==="home"&&!query&&<div class="music-mix">
        <button type="button" class="mix-play" aria-label="Слушать мой микс" disabled={busy} onClick={mix}><PlayMark/></button>
        <h2>Слушать SocialNet Микс</h2>
        <p>{source==="mine"?"Моя музыка":playlists.data?.items.find(p=>String(p.id)===source)?.title||"Плейлист"} · {order==="shuffle"?"вперемешку":"по порядку"}</p>
        <button class="mix-settings" onClick={()=>{setDraftSource(source);setDraftOrder(order);mixDialog.current?.showModal()}}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M2 6h4m6 0h10M2 18h10m6 0h4"/><circle cx="9" cy="6" r="3"/><circle cx="15" cy="18" r="3"/>
          </svg>Настроить
        </button>
      </div>}
    </div>
    {tab !== "offline" && (error ? <ErrorLine error={error}/> : <ErrorLine page="music" retry={()=>{results.reload();playlists.reload()}} error={results.error ?? playlists.error}/>)}
    {sharedLinkError&&<MangoStatus kind="music" detail={sharedLinkError}/>}
    {active && !query && tab === "year" && <><section class="music-panel"><h2>Музыкальный профиль</h2><p>Любимые исполнители по числу треков в вашей музыке</p><ol>{Array.from(tracks.reduce((artists,t)=>artists.set(t.artist,(artists.get(t.artist)||0)+1),new Map<string,number>())).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([name,n])=><li key={name}>{name} · {n}</li>)}</ol></section><MusicFriends mine={tracks} userId={userId} rows={rows}/><YearInMusic/></>}
    {active&&!query&&tab==="home"&&<HomeTracks tracks={tracks} current={playing?.id} paused={paused} busy={busy}
      showAll={()=>changeTab("mine")} toggle={toggleTrack} actions={trackCommands}/>}
    {tab === "mine" && !query && recent.length>0 && <div class="music-panel music-history"><div class="music-section-head"><h2>Недавно прослушанные</h2><button class="link" onClick={()=>{setRecent([]);try{localStorage.removeItem(`sn-listening-${userId}`);}catch{}}}>Очистить историю</button></div>{rows(recent)}</div>}
    {tab === "offline" ? <OfflineMusic userId={userId}/> : search.length >= 2 ? <div class="music-panel"><h2>Результаты поиска</h2>{!results.data ? <Loading /> : visible.length ? rows(visible) : <Empty>Ничего не найдено.</Empty>}</div> : <>
      {tab==="mine"&&!query&&<div class="music-panel">
        <div class="music-section-head"><h2>Моя музыка</h2></div>
        {busy&&!tracks.length ? <Loading/> : tracks.length ? rows(tracks) : <Empty>Добавьте первые треки через кнопку загрузки или поиск.</Empty>}
        {cursor!==null&&<button class="ghost" disabled={busy} onClick={()=>load(cursor)}>Показать ещё</button>}
      </div>}
      {!query && (tab === "home" || tab === "playlists") && <div class="music-panel"><div class="music-section-head"><h2>{selected && tab === "playlists" ? selected.title : "Мои плейлисты"}</h2>{selected && <button class="link" onClick={() => setSelected(null)}>Все плейлисты</button>}</div>{selected&&tab==="playlists"&&<CoverPrompt key={userId+"-"+selected.id} list={selected.id} user={userId}/>}{selected && tab === "playlists" ? (available.length ? rows(available) : <Empty>Плейлист пуст. Нажмите «+» рядом с треком, чтобы добавить его.</Empty>) : playlists.data?.items.length ? cards : <Empty>Создайте плейлист кнопкой «+» вверху страницы.</Empty>}</div>}
    </>}
    {active && !query && ["home","browse","radio","updates"].includes(tab) && <MusicDiscovery current={playing} onHidden={updateHidden} startWave={startWave} waving={!!wave} key={userId} userId={userId} mine={tracks} recent={recent} tab={tab} play={play} rows={rows}/> }
    {active && (tab === "home" || tab === "mine") && !query && <MusicFriends mine={tracks} userId={userId} rows={rows}/>}
    {tab!=="offline"&&query&&search.length<2&&<p class="muted">Введите хотя бы два символа для поиска музыки.</p>}
    </>}
    <dialog id="music-transfer-dialog" ref={transferDialog} class="music-dialog music-transfer-dialog" aria-labelledby="music-transfer-title" aria-describedby="music-transfer-description">
      {dialogClose(transferDialog)}
      <header class="music-transfer-heading"><span class="music-transfer-badge"><Icon name="download"/></span><div><h2 id="music-transfer-title">Перенос музыки</h2><p id="music-transfer-description">Выберите способ добавления треков и обложек в свою библиотеку.</p></div></header>
      <div class="music-transfer-body">
        <MusicList key={userId} owner={userId} done={()=>playlists.reload()}/>
        <MusicImport done={()=>{void load();playlists.reload();}}/>
        <VKMusicImport done={()=>{void load();playlists.reload();}}/>
      </div>
    </dialog>
    <dialog ref={uploadDialog} class="music-dialog music-upload-dialog" aria-label="Загрузка музыки">{dialogClose(uploadDialog)}<MediaUpload kind="music" onUploaded={() => { void load(); setTab("mine"); setQuery(""); }} /><footer class="upload-dialog-footer"><button class="primary" onClick={() => uploadDialog.current?.close()}>Закрыть</button></footer></dialog>
    <dialog ref={createDialog} class="music-dialog" aria-label="Создание плейлиста">{dialogClose(createDialog)}<form onSubmit={create}><h2>Создать плейлист</h2><label>Название плейлиста<input required maxLength={100} value={title} onInput={(e) => setTitle(e.currentTarget.value)} /></label><ErrorLine error={dialogError} /><button class="primary" disabled={saving || !title.trim()}>Создать</button></form></dialog>
    <dialog ref={addDialog} class="music-dialog" aria-label="Добавление в плейлист">{dialogClose(addDialog)}<h2>Добавить в плейлист</h2><p>{addTrack?.title}</p><ErrorLine error={dialogError} />{playlists.data?.items.length ? playlists.data.items.map((pl) => <button class="playlist-choice" disabled={saving} onClick={async () => { if (!addTrack || saving) return; setSaving(true); setDialogError(null); try { await post(`/playlists/${pl.id}/tracks`, { track_id: addTrack.id }); playlists.reload(); if (selected?.id === pl.id) setSelected(await get(`/playlists/${pl.id}`)); addDialog.current?.close(); } catch (e) { setDialogError(e); } finally { setSaving(false); } }}>{pl.title}</button>) : <Empty>Сначала создайте плейлист кнопкой «+» вверху страницы.</Empty>}</dialog>
    <dialog ref={mixDialog} class="music-dialog" aria-label="Настроить микс">{dialogClose(mixDialog)}<h2>Настроить мой микс</h2><fieldset><legend>Коллекция</legend><label><input type="radio" name="mix-source" checked={draftSource === "mine"} onChange={() => setDraftSource("mine")} /> Моя музыка</label>{playlists.data?.items.map((pl) => <label key={pl.id}><input type="radio" name="mix-source" checked={draftSource === String(pl.id)} onChange={() => setDraftSource(String(pl.id))} /> {pl.title}</label>)}</fieldset><fieldset><legend>Порядок воспроизведения</legend><button class={draftOrder === "shuffle" ? "chip active" : "chip"} aria-pressed={draftOrder === "shuffle"} onClick={() => setDraftOrder("shuffle")}>Вперемешку</button> <button class={draftOrder === "list" ? "chip active" : "chip"} aria-pressed={draftOrder === "list"} onClick={() => setDraftOrder("list")}>По списку</button></fieldset><footer><button class="ghost" onClick={() => { setDraftSource("mine"); setDraftOrder("shuffle"); }}>Сбросить</button><button class="primary" onClick={() => { setSource(draftSource); setOrder(draftOrder); mixDialog.current?.close(); }}>Применить</button></footer></dialog>
  </section>;
}

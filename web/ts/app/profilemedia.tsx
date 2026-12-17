import {photoUploaded} from "./attachment-files.js";
import {PlaylistArt} from "./musicprompt.js";
import {me} from "./session.js";
import {usePlayback,togglePlayback,seekPlayback,startProfileMix,queueNext,notifyPlaylistChange,notifyLibraryRemoval} from "./playback.js";
import type {Track} from "./music.js";
import {h,Fragment} from '../vendor/preact/index.js';
import {useState,useRef,useEffect} from '../vendor/preact/hooks.js';
import {del,get,post} from './api.js';
import {ErrorLine,duration,useLoad} from './ui.js';
import {Icon} from './shellparts.js';
import {Video} from './posts.js';
import {LibraryViewer,DetailedPhoto} from './libraryviewer.js';
const tabs=[['music','music','Музыка'],['photos','photo','Фото'],['videos','video','Видео'],['albums','photo','Альбомы'],['clips','clips','Клипы'],['articles','file','Статьи']];
interface Item {id:string|number;title?:string;artist?:string;url?:string;thumb_url?:string;cover_url?:string;cover_thumb_url?:string;cover_large_url?:string;in_my_music?:boolean;explicit?:boolean;hls_url?:string;mp4_url?:string;poster_url?:string;status?:string;duration_sec?:number;width?:number;height?:number;count?:number;album_id?:number|null;archived?:boolean}
type TrackDialog="actions"|"playlist"|"remove";
function ProfileTrack({item,items,onRemoved,onPlaylistChange}:{item:Item;items:Item[];onRemoved:(id:string)=>void;onPlaylistChange:()=>void}) {
 const playback=usePlayback();
 const current=playback?.id===String(item.id);
 const playing=current&&!playback.paused;
 const elapsed=current?playback.elapsed:0;
 const length=current?(playback.length||item.duration_sec||0):(item.duration_sec||0);
 const [broken,setBroken]=useState(false);
 const cover=item.cover_thumb_url||item.cover_url||item.thumb_url||item.cover_large_url;
 useEffect(()=>setBroken(false),[cover]);
 const modal=useRef<HTMLDialogElement>(null);
 const [mode,setMode]=useState<TrackDialog>("actions"),[busy,setBusy]=useState(false);
 const choose=mode==="playlist";
 const removing=mode==="remove";
 const [playlists,setPlaylists]=useState<{id:number;title:string}[]>([]);
 const [error,setError]=useState<unknown>(null),[notice,setNotice]=useState("");
 useEffect(()=>{
  if(!notice)return;
  const timer=setTimeout(()=>setNotice(""),4500);
  return ()=>clearTimeout(timer);
 },[notice]);
 const tracks:Track[]=items.filter(x=>!!x.url).map(x=>({id:String(x.id),title:x.title||'',artist:x.artist||'',duration_sec:x.duration_sec||0,url:x.url!,cover_url:x.cover_url||x.cover_thumb_url,cover_thumb_url:x.cover_thumb_url,in_my_music:x.in_my_music??true}));
 const index=tracks.findIndex(x=>x.id===String(item.id));
 const track=tracks[index];
 const disabled=busy||!track;
 function open(next:TrackDialog){
  if(disabled)return;
  setError(null); setNotice(""); setMode(next);
  if(!modal.current?.open)modal.current?.showModal();
  if(next!=="playlist")return;
  const user=me();
  if(!user)return;
  setPlaylists([]);setBusy(true);
  get<{items:{id:number;title:string}[]}>(`/users/${user.id}/playlists`).then(r=>setPlaylists(r.items||[]),setError).finally(()=>setBusy(false));
 }
 async function add(id:number){
  if(busy||!track)return;
  setBusy(true);setError(null);
  try{
   await post(`/playlists/${id}/tracks`,{track_id:track.id});
   notifyPlaylistChange();onPlaylistChange();modal.current?.close();setNotice("Добавлено в плейлист");
  }catch(e){setError(e)}finally{setBusy(false)}
 }
 async function mix(){
  if(disabled)return;
  setBusy(true);setNotice("");
  try{if(!await startProfileMix(track))setNotice("Не удалось включить микс. Повторите попытку.");}
  finally{setBusy(false)}
 }
 async function remove(){
  if(disabled)return;
  setBusy(true);setError(null);
  try{
   await del(`/tracks/${encodeURIComponent(track.id)}/my-music`);
   modal.current?.close();
   notifyLibraryRemoval(track.id);
   onRemoved(track.id);
  }catch(e){setError(e)}finally{setBusy(false)}
 }
 const toggle=()=>togglePlayback(tracks,index);
 const action=(playing?"Пауза":"Слушать")+": "+item.title;
 const hasCover=!!cover&&!broken;
 const version=item.title?.match(/\s+(?:Radio Edit|Original(?: Mix)?|Extended Mix|Radio Mix)$/i)?.[0];
 return <div class={"profile-track"+(current?" is-current":"")}>
   <button type="button" class="profile-track-play" disabled={!track} aria-label={action} onClick={toggle}>
    {hasCover&&<img loading="lazy" src={cover} alt="" onError={()=>setBroken(true)}/>}
    <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={playing?'M6 4h4v16H6zM14 4h4v16h-4z':'M7 4v16l14-8z'}/></svg>
   </button>
   <button type="button" class="profile-track-info" disabled={!track} tabIndex={-1} onClick={toggle}
     title={[item.title,item.artist].filter(Boolean).join(" — ")}>
    <span class="profile-track-title">
     <strong>{version?<>{item.title?.slice(0,-version.length)}<span class="profile-track-version">{version}</span></>:item.title}</strong>
     {item.explicit&&<span class="profile-track-explicit" role="img" aria-label="Ненормативная лексика" title="Ненормативная лексика">!</span>}
    </span>
    <span class="muted" role={notice?"status":undefined} title={notice||item.artist}>
     {notice||item.artist||'Неизвестный исполнитель'}
    </span>
   </button>
   <span class="profile-track-duration">{duration(length)}</span>
   <div class="sn-track-tools">
    <button type="button" class="profile-track-remove" aria-haspopup="dialog" disabled={disabled} title="Убрать из моей музыки"
      aria-label={`Убрать из моей музыки: ${item.title}`} onClick={()=>open("remove")}><Icon name="close"/></button>
    <button type="button" class="profile-track-more" disabled={disabled} title="Ещё"
      aria-label={`Действия: ${item.title}`} aria-haspopup="dialog" onClick={()=>open("actions")}><Icon name="more"/></button>
   </div>
   {current&&<div class="profile-track-progress">
    <input aria-label="Позиция трека" type="range" min="0" max={length||1} step="1" value={elapsed}
     aria-valuetext={duration(elapsed)+" из "+duration(length)} title={duration(elapsed)}
     style={{"--played":Math.min(100,elapsed*100/(length||1))+"%"}} onInput={e=>seekPlayback(Number(e.currentTarget.value))}/>
   </div>}
   <dialog ref={modal} class="music-dialog" aria-label={removing?"Убрать из моей музыки":choose?"Добавить в плейлист":"Действия с треком"}>
     <button class="music-dialog-close" aria-label="Закрыть окно" onClick={()=>modal.current?.close()}>×</button>
     <h2>{removing?"Убрать из моей музыки?":choose?"Добавить в плейлист":item.title}</h2>
     <p>{removing?[item.title,item.artist].filter(Boolean).join(" — "):choose?item.title:item.artist}</p>
     <ErrorLine error={error}/>
     {removing ? <div class="profile-track-confirm">
       <button type="button" class="ghost" disabled={busy} onClick={()=>modal.current?.close()}>Отмена</button>
       <button type="button" class="danger" disabled={busy} onClick={()=>void remove()}>Убрать</button>
     </div> : choose ? busy ? <p role="status">Подождите…</p> : playlists.length ? playlists.map(list=>
       <button key={list.id} class="playlist-choice" onClick={()=>void add(list.id)}>{list.title}</button>) :
       !error&&<a href="/music" onClick={()=>modal.current?.close()}>Открыть музыку и создать плейлист</a> :
       <>
        <button class="playlist-choice" onClick={()=>{queueNext(track);modal.current?.close();}}>Воспроизвести следующим</button>
        <button class="playlist-choice" onClick={()=>open("playlist")}>Добавить в плейлист</button>
        <button class="playlist-choice" onClick={()=>{modal.current?.close();void mix();}}>Микс по треку</button>
        <button class="playlist-choice" onClick={()=>open("remove")}>Убрать из моей музыки</button>
       </>}
   </dialog>
 </div>
}
interface ShelfList {id:number; title:string; track_count:number; cover_url?:string}
function ProfilePlaylists({user,version}:{user:number;version:number}){
 const list=useLoad(()=>get<{items:ShelfList[]}>(`/users/${user}/playlists`),[user,version]);
 const [busy,start]=useState<number|null>(null);
 const [error,fail]=useState<unknown>(null);
 const shelf=useRef<HTMLDivElement>(null);
 const [edges,setEdges]=useState({left:false,right:false});
 useEffect(()=>{
  const el=shelf.current;
  if(!el)return;
  function measure(){
   if(el)setEdges({left:el.scrollLeft>1,right:el.scrollWidth-el.clientWidth-el.scrollLeft>1});
  }
  const observer=new ResizeObserver(measure);observer.observe(el);
  el.addEventListener("scroll",measure);measure();
  return ()=>{observer.disconnect();el.removeEventListener("scroll",measure)};
 },[list.data]);
 async function play(id:number){
  if(busy!==null)return;
  start(id);fail(null);
  try{
   const result=await get<{tracks?:Track[]}>(`/playlists/${id}`);
   const items=result.tracks?.filter(track=>track.url)??[];
   if(items.length)togglePlayback(items,0);
   else fail(new Error("В плейлисте нет доступных треков."));
  }catch(e){fail(e)}finally{start(null)}
 }
 if(!list.data?.items?.length)return <ErrorLine error={list.error}/>;
 return <section class="profile-shelf" aria-label="Плейлисты">
  <div class="profile-shelf-scroll" ref={shelf}>
   {list.data.items.map((pl,i)=><div key={pl.id} class={`profile-album tone-${i%5}`}>
    <a href={`/music?playlist=${pl.id}`} title={pl.title}>
     <PlaylistArt user={user} list={pl.id} cover={pl.cover_url}/>
     <span class="profile-album-title">{pl.title}</span>
    </a>
    {pl.track_count>0&&<button class="profile-album-play" disabled={busy!==null} aria-label={`Слушать плейлист: ${pl.title}`} onClick={()=>void play(pl.id)}>
     <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4v16l14-8z"/></svg>
    </button>}
    <span class="profile-album-count" aria-label={`Треков: ${pl.track_count}`}><Icon name="music"/>{pl.track_count}</span>
   </div>)}
  </div>
  {(["left","right"] as const).map(side=>edges[side]&&<button key={side} class={"profile-shelf-arrow "+side}
    aria-label={side==="left"?"Предыдущие плейлисты":"Следующие плейлисты"}
    onClick={()=>{const el=shelf.current;if(el)el.scrollBy({left:(side==="left"?-1:1)*el.clientWidth*.83,behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"})}}>
     <Icon name="chevron"/>
  </button>)}
  <ErrorLine error={error}/>
 </section>;
}

function ProfileVideo({item}:{item:Item}) {
 const dialog=useRef<HTMLDialogElement>(null);
 const [opened,setOpened]=useState(false);
 const [error,setError]=useState<unknown>(null);
 return <><button class="profile-video-card" onClick={()=>{setOpened(true);dialog.current?.showModal();}}><span class="profile-video-thumb">{item.poster_url?<img loading="lazy" src={item.poster_url} alt=""/>:<Icon name="video"/>}<span class="profile-video-play" aria-hidden="true">▶</span><span class="profile-video-duration">{duration(item.duration_sec??0)}</span></span><strong>{item.title||'Видео'}</strong></button><dialog ref={dialog} class="profile-video-dialog" onClose={()=>setOpened(false)}><header><strong>{item.title||'Видео'}</strong><button class="ghost" aria-label="Закрыть видео" onClick={()=>dialog.current?.close()}>×</button></header>{opened&&<Video src={item.hls_url??''} mp4={item.mp4_url} poster={item.poster_url??''} title={item.title} onPlay={()=>{void post(`/videos/${item.id}/view`).catch(setError);}}/>}<ErrorLine error={error}/></dialog></>;
}
type MediaData={items:Item[]};
type MediaCache=Map<string,{data?:MediaData;time:number;pending?:Promise<MediaData>}>;
function mediaPath(id:number,tab:string){return tab==='music'?`/users/${id}/music?limit=4`:tab==='photos'?'/photos?view=profile':tab==='albums'?'/photo-albums':tab==='articles'?'/articles/mine':`/users/${id}/videos`;}
function readMedia(cache:MediaCache,path:string,force=false):Promise<MediaData>{
 const old=cache.get(path);if(old?.pending)return old.pending;if(!force&&old?.data&&Date.now()-old.time<60000)return Promise.resolve(old.data);
 const entry=old||{time:0};const pending=get<MediaData>(path).then(data=>{entry.data={items:data.items||[]};entry.time=Date.now();return entry.data}).finally(()=>{entry.pending=undefined});entry.pending=pending;cache.set(path,entry);return pending;
}
export function ProfileMedia({id}:{id:number}){
 const [tab,setTab]=useState('music');const cache=useRef<MediaCache>(new Map());
 const [photoVersion,refreshPhotos]=useState(0);
 useEffect(()=>{
  const uploaded=()=>{
   cache.current.delete(mediaPath(id,"photos"));
   refreshPhotos(v=>v+1);
  };
  window.addEventListener(photoUploaded,uploaded);
  return ()=>window.removeEventListener(photoUploaded,uploaded);
 },[id]);
 useEffect(()=>{let stopped=false;const connection=(navigator as Navigator&{connection?:{saveData?:boolean;effectiveType?:string}}).connection;if(connection?.saveData||connection?.effectiveType?.includes('2g'))return;
  const timer=setTimeout(()=>{const paths=[...new Set(tabs.filter(([key])=>key!=="photos").map(([key])=>mediaPath(id,key)))];async function warm(){while(paths.length&&!stopped){const path=paths.shift()!;await readMedia(cache.current,path).catch(()=>{});}}void Promise.all([warm(),warm()]);},300);
  return()=>{stopped=true;clearTimeout(timer)};
 },[id]);
 const warm=(key:string)=>{void readMedia(cache.current,mediaPath(id,key)).catch(()=>{})};
 return <section class="profile-media"><div class="profile-media-tabs" role="tablist" aria-label="Материалы профиля">{tabs.map(([key,icon,label])=><button id={`profile-tab-${key}`} role="tab" aria-label={label} title={label} aria-selected={tab===key} aria-controls="profile-media-content" class={tab===key?'active':''} onPointerEnter={()=>warm(key)} onFocus={()=>warm(key)} onClick={()=>setTab(key)}><Icon name={icon}/><span>{label}</span></button>)}</div><div id="profile-media-content" role="tabpanel" aria-labelledby={`profile-tab-${tab}`}><MediaContent key={`${id}-${tab}`} id={id} tab={tab} cache={cache.current} revision={tab==="photos"?photoVersion:0}/></div></section>
}
function MediaContent({id,tab,cache,revision}:{id:number;tab:string;cache:MediaCache;revision:number}){
 const [current,setCurrent]=useState<string|null>(null);const path=mediaPath(id,tab);
 const [data,setData]=useState<MediaData|undefined>(()=>cache.get(path)?.data),[error,setError]=useState<unknown>(null),[version,setVersion]=useState(0),[busy,setBusy]=useState(false);
 useEffect(()=>{let active=true;setError(null);setBusy(true);readMedia(cache,path,version>0).then(d=>{if(active)setData(d)},e=>{if(active)setError(e)}).finally(()=>{if(active)setBusy(false)});return()=>{active=false}},[path,version,revision]);
 const [playlistVersion,refreshPlaylists]=useState(0);
 const load={data,reload:()=>setVersion(v=>v+1)};
 function trackRemoved(trackId:string){
  cache.delete(path);
  setData(old=>old&&{items:old.items.filter(item=>String(item.id)!==trackId)});
  load.reload();
 }
 if(!load.data)return error?<div><ErrorLine error={error}/><button class="ghost" onClick={load.reload}>Повторить загрузку</button></div>:<div class="profile-media-loading" role="status" aria-label="Загружаем материалы"><span/><span/><span/></div>;
 let hidden:number[]=[];
 if(tab==="photos"){
  try{const ids=JSON.parse(localStorage.getItem("sn-photo-albums-"+id)??"[]");if(Array.isArray(ids))hidden=ids;}catch{}
 }
 const items=load.data.items.filter(x=>tab==="photos"?!x.archived&&!hidden.includes(x.album_id??0):tab==='clips'?x.status==='ready'&&!!x.width&&!!x.height&&x.height>x.width&&(x.duration_sec??Infinity)<=60:tab==='videos'?x.status==='ready':true).slice(0,tab==="music"?4:6);
 const link=tab==='music'?'/music?section=mine':tab==='photos'?'/photos':tab==='albums'?'/photos?tab=albums':tab==='articles'?'/articles/new':'/videos';
 return <div class="profile-media-body"><ErrorLine error={error}/><button type="button" class={"ghost profile-media-refresh"+(tab==="music"?" sn-refresh":"")} disabled={busy} onClick={load.reload}>{tab==="music"?<span title="Обновить" aria-label={busy?"Обновляем…":"Обновить"}>↻</span>:busy?"Обновляем…":"Обновить"}</button>{tab==="music"&&<ProfilePlaylists user={id} version={version+playlistVersion}/>}{tab==='clips'&&<p class="muted">Вертикальные видео длительностью до минуты</p>}{!items.length?<div class="profile-media-empty"><p class="muted">{tab==='articles'?'Вы ещё не добавили статью':'Здесь пока нет материалов'}</p><a class="button ghost" href={link}>{tab==='articles'?'Создать статью':tab==='albums'?'Создать альбом':tab==='music'?'Добавить музыку':tab==='photos'?'Загрузить фото':'Загрузить видео'}</a></div>:<><div class={`profile-media-items ${tab}`}>{items.map(x=><article key={x.id}>{tab==='music'?<ProfileTrack item={x} items={items} onRemoved={trackRemoved} onPlaylistChange={()=>refreshPlaylists(n=>n+1)}/>:tab==='photos'?<button class="profile-photo-card" onClick={()=>setCurrent(String(x.id))}><img src={x.thumb_url||x.url} alt="Фотография"/></button>:tab==='albums'?<a href="/photos?tab=albums">{x.cover_url&&<img src={x.cover_url} alt=""/>}<strong>{x.title}</strong><p class="muted">{x.count??0} фото</p></a>:tab==='articles'?<a href={`/articles/${x.id}`}><strong>{x.title}</strong></a>:<ProfileVideo item={x}/>}</article>)}</div><a class="profile-media-all" href={tab==='articles'?'/articles':link}>Показать всё</a></>}{tab==='photos'&&current&&items.some(x=>String(x.id)===current)&&<LibraryViewer photos={items as DetailedPhoto[]} photo={items.find(x=>String(x.id)===current) as DetailedPhoto} index={items.findIndex(x=>String(x.id)===current)} total={items.length} album="Мои фотографии" onStep={n=>setCurrent(String(items[(items.findIndex(x=>String(x.id)===current)+n+items.length)%items.length].id))} onClose={()=>setCurrent(null)} onChanged={load.reload}/>}</div>
}

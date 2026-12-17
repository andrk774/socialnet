import { MediaTransfer } from "./loaders.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { fetchBlob, fileSize } from "./api.js";
import { ErrorLine, Loading, duration } from "./ui.js";
import { OfflineLyrics } from "./musiclyrics.js";

interface Track { id:string; title:string; artist:string; url:string; duration_sec:number }
interface Saved { track:Track; cache:string; size:number }
const prefix="sn-offline-music-";
const key=(id:string)=>`/offline/music/${encodeURIComponent(id)}`;
const identity=(s:Saved)=>s.cache+":"+s.track.id;
const changed="offline-music-change";

function download(blob:Blob,t:Track){
 const url=URL.createObjectURL(blob);
 const a=document.createElement("a");
 a.href=url;
 a.download=`${t.artist} - ${t.title}`.replace(/[\\/:*?"<>|]/g,"_")+".mp3";
 a.click();
 setTimeout(()=>URL.revokeObjectURL(url),60000);
}

export function MusicDownloads({track:t,userId}:{track:Track;userId:number}){
 const [saved,setSaved]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const [progress,setProgress]=useState<number|null>(null),[notice,setNotice]=useState("");
 const [removing,setRemoving]=useState(false);
 const name=prefix+userId;
 useEffect(()=>{
  let alive=true;
  setSaved(false);
  if(typeof caches!=="undefined")void caches.open(name).then(c=>c.match(key(t.id))).then(r=>{
   if(alive)setSaved(!!r);
  }).catch(()=>{});
  const onChange=(e:Event)=>{
   const data=(e as CustomEvent).detail;
   if(data?.name===name&&data.id===t.id)setSaved(data.saved);
  };
  window.addEventListener(changed,onChange);
  return ()=>{alive=false;window.removeEventListener(changed,onChange)};
 },[t.id,name]);
 async function run(save:boolean){
  if(busy)return;
  setBusy(true);setError(null);setNotice("");setProgress(null);setRemoving(save&&saved);
  try{
   if(save&&typeof caches==="undefined")throw new Error("Сохранение офлайн доступно по HTTPS или на localhost.");
   const cache=typeof caches!=="undefined"?await caches.open(name):null;
   const path=key(t.id);
   if(save&&saved){
    await cache!.delete(path+"/lyrics");
    await cache!.delete(path);
   }else{
    const hit=await cache?.match(path);
    const blob=hit?await hit.blob():await fetchBlob(t.url,true,setProgress);
    if(!blob.size||!blob.type.startsWith("audio/"))throw new Error("Не удалось получить аудиофайл.");
    if(!save){download(blob,t);setNotice("Файл передан браузеру");return}
    await cache!.put(path,new Response(blob,{headers:{
     "Content-Type":blob.type,"X-Track":encodeURIComponent(JSON.stringify(t)),"X-Track-Size":String(blob.size)
    }}));
   }
   setNotice(saved?"Офлайн-копия удалена":"Сохранено на устройстве");
   setSaved(!saved);
   window.dispatchEvent(new CustomEvent(changed,{detail:{name,id:t.id,saved:!saved}}));
  }catch(e){setError(e)}finally{setBusy(false)}
 }
 return <div class="music-download-actions">
  <button class="link" disabled={busy} onClick={()=>void run(false)}>Скачать файл</button>
  <button class="link" disabled={busy} aria-pressed={saved} onClick={()=>void run(true)}>
   {saved?"Удалить офлайн":"Сохранить офлайн"}
  </button>
  {busy&&(saved&&removing?<span role="status">Удаляем копию…</span>:<MediaTransfer percent={progress}/>)}
  {notice&&!error&&<span role="status" class="mango-done">{notice}</span>}
  <ErrorLine error={error}/>
 </div>;
}

async function library(userId:number){
 const result:Saved[]=[];
 if(!userId||typeof caches==="undefined")return result;
 const name=prefix+userId;
 const cache=await caches.open(name);
 for(const req of await cache.keys()){
  if(new URL(req.url).pathname.endsWith("/lyrics"))continue;
  const r=await cache.match(req);
  const value=r?.headers.get("X-Track");
  if(!r||!value)continue;
  let track:Track;
  try{track=JSON.parse(decodeURIComponent(value))}catch{continue}
  if(!track||typeof track.id!=="string"||key(track.id)!==new URL(req.url).pathname)continue;
  // Read the full blob only for copies saved by older app versions.
  const size=Number(r.headers.get("X-Track-Size"))||(await r.blob()).size;
  result.push({track,cache:name,size});
 }
 return result;
}

function OfflinePlayer({item,previous,next,choose}:{item:Saved;previous?:Saved;next?:Saved;choose:(s:Saved)=>void}){
 const audio=useRef<HTMLAudioElement>(null);
 const [url,setUrl]=useState(""),[elapsed,setElapsed]=useState(0),[error,setError]=useState<unknown>(null);
 const path=key(item.track.id);
 useEffect(()=>{
  let live=true,src="";
  const player=audio.current;
  async function load(){
   const hit=await (await caches.open(item.cache)).match(path);
   if(!hit)throw new Error("Копия удалена. Сохраните трек заново при подключении к сети.");
   const blob=await hit.blob();
   if(live){src=URL.createObjectURL(blob);setUrl(src)}
  }
  void load().catch(e=>{if(live)setError(e)});
  return ()=>{live=false;player?.pause();if(src)URL.revokeObjectURL(src)};
 },[path,item.cache]);
 return <section class="offline-music-player">
  <strong>{item.track.artist} — {item.track.title}</strong>
  <audio ref={audio} src={url||undefined} controls autoPlay style="width:100%"
   onTimeUpdate={e=>setElapsed(e.currentTarget.currentTime)}
   onEnded={()=>{if(next)choose(next)}}
   onError={()=>{if(url)setError(new Error("Не удалось воспроизвести копию. Сохраните трек повторно."))}}/>
  <div class="network-line">
   <button class="ghost" disabled={!previous} onClick={()=>previous&&choose(previous)}>Предыдущий</button>
   <button class="ghost" disabled={!next} onClick={()=>next&&choose(next)}>Следующий</button>
  </div>
  <ErrorLine error={error}/>
  <OfflineLyrics cache={item.cache} path={path} id={item.track.id} elapsed={elapsed}
    seek={seconds=>{if(audio.current)audio.current.currentTime=seconds}}/>
 </section>;
}

export function OfflineMusic({userId}:{userId:number}){
 const [items,setItems]=useState<Saved[]>([]),[loading,setLoading]=useState(true);
 const [error,setError]=useState<unknown>(null),[playing,setPlaying]=useState("");
 useEffect(()=>{
  let version=0;
  async function load(){
   const seq=++version;
   try{
    const result=await library(userId);
    if(seq===version){
     setError(null);setItems(result);
     setPlaying(old=>result.some(s=>identity(s)===old)?old:"");
    }
   }catch(e){if(seq===version)setError(e)}
   finally{if(seq===version)setLoading(false)}
  }
  setPlaying("");setItems([]);setLoading(true);
  void load();
  window.addEventListener(changed,load);
  return()=>{version++;window.removeEventListener(changed,load)};
 },[userId]);
 const index=items.findIndex(s=>identity(s)===playing);
 const choose=(s:Saved)=>setPlaying(identity(s));
 return <section class="music-panel">
  <h2>Музыка офлайн · {items.length}</h2>
  <p class="muted">Копии доступны на этом устройстве в разделе <a href="/offline">Офлайн</a>. Они удаляются при выходе из аккаунта или очистке данных браузера. Браузер также может освободить место автоматически.</p>
  <ErrorLine error={error}/>
  {loading?<Loading/>:!items.length?<p>Нажмите «Сохранить офлайн» рядом с треком при подключении к интернету.</p>:
    index>=0?<OfflinePlayer key={playing} item={items[index]} previous={items[index-1]} next={items[index+1]} choose={choose}/>:
    <button class="primary" onClick={()=>choose(items[0])}>Слушать всё · {fileSize(items.reduce((total,s)=>total+s.size,0))}</button>}
  <ul class="plain-list">{items.map(s=><li key={identity(s)} class="offline-music-row">
   <button class="link" aria-current={identity(s)===playing?"true":undefined} onClick={()=>choose(s)}>▶ {s.track.artist} — {s.track.title}</button>
   <small class="muted">{duration(s.track.duration_sec)} · {fileSize(s.size)}</small>
   <MusicDownloads track={s.track} userId={Number(s.cache.slice(prefix.length))}/>
  </li>)}</ul>
 </section>;
}

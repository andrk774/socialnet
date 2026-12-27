import {Artwork,CoverCarousel} from "./musiccovers.js";
import { animateTargets } from "./socialmotion.js";
import {QueueGrip,animateRemoval,MangoStatus} from "./mango-ui.js";
import {FragmentLink,MotionCover,presets} from "./musicextras.js";
import {patch} from "./api.js";
import {TvOutput} from "./tvoutput.js";
import {h,Fragment,RefObject} from "../vendor/preact/index.js";
import {useEffect,useRef,useState,useMemo} from "../vendor/preact/hooks.js";
import type {Track} from "./music.js";
import {ArtistLink} from "./musicartist.js";
import {MusicEngine,EngineState} from "./musicengine.js";
import {MusicTimeline,MusicAnimationPicker} from "./musictimeline.js";
import {ChatDialog} from "./chatdialog.js";
import {Icon} from "./shellparts.js";
import {MusicDownloads} from "./offlinemusic.js";
import {duration} from "./ui.js";
import {MusicLyrics} from "./musiclyrics.js";
import {get} from "./api.js";
export type RepeatMode="off"|"track"|"queue";
const playerPaths={play:"M8 5l11 7-11 7z",pause:"M8 5v14M16 5v14",previous:"M6 5v14M19 5L8 12l11 7z",next:"M18 5v14M5 5l11 7-11 7z",shuffle:"M3 6h3c5 0 7 12 12 12h3M17 14l4 4-4 4M3 18h3c2 0 3-2 4-4M14 9c1-2 2-3 4-3h3M17 2l4 4-4 4",repeat:"M4 10V8a3 3 0 0 1 3-3h13M16 1l4 4-4 4M20 14v2a3 3 0 0 1-3 3H4M8 15l-4 4 4 4"};
function PlayerGlyph({name}:{name:keyof typeof playerPaths}){return <svg class={"deck-glyph deck-glyph-"+name} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d={playerPaths[name]}/></svg>}

type Props={userId:number;onPlaylist:()=>void;onArtist:()=>void;onMix:()=>void;track:Track;queue:Track[];position:number;audioRef:RefObject<HTMLAudioElement>;repeat:RepeatMode;shuffle:boolean;autoplay:boolean;resumeAt:number;onState:(s:EngineState)=>void;onHeard:(t:Track)=>void;onListen:(t:Track)=>void;next:()=>void;previous:()=>void;choose:(index:number)=>void;move:(index:number,offset:number)=>void;remove:(index:number)=>void;setRepeat:(v:RepeatMode)=>void;toggleShuffle:()=>void;retry:()=>Promise<void>;onTransfer:()=>void};
function LiveSpectrum({engine,paused}:{engine:RefObject<MusicEngine>;paused:boolean}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const [enabled,setEnabled]=useState(false),[unavailable,failed]=useState(false);
 const tap=useRef<ReturnType<MusicEngine["spectrum"]>>(null);
 useEffect(()=>()=>tap.current?.close(),[]);
 useEffect(()=>{
  const ctx=canvas.current?.getContext("2d"),node=tap.current?.analyser;
  if(!ctx||!node||paused||!enabled)return;
  const data=new Uint8Array(node.frequencyBinCount);
  const gradient=ctx.createLinearGradient(0,0,0,100);
  gradient.addColorStop(0,"#ffc46f");gradient.addColorStop(1,"#44dcb8");
  const frame=()=>{
   if(document.hidden)return;
   node.getByteFrequencyData(data);ctx.clearRect(0,0,640,100);ctx.fillStyle=gradient;
   for(let i=0;i<64;i++){
    const from=Math.floor(Math.pow(i/64,2)*data.length);
    const to=Math.max(from+1,Math.floor(Math.pow((i+1)/64,2)*data.length));
    let peak=0;
    for(let j=from;j<to;j++)peak=Math.max(peak,data[j]);
    ctx.fillRect(i*10,100,7,-peak*100/255);
   }
  };
  frame();
  const id=window.setInterval(frame,matchMedia("(prefers-reduced-motion: reduce)").matches?300:50);
  return ()=>clearInterval(id);
 },[enabled,paused]);
 return <div style={{width:"100%"}}>
  <button class="ghost" type="button" aria-pressed={enabled} onClick={()=>{
    if(enabled){tap.current?.close();tap.current=null;setEnabled(false);return}
    try{tap.current=engine.current?.spectrum()??null}catch{tap.current=null}
    failed(!tap.current);setEnabled(!!tap.current)
  }}>Живой спектр</button>
  {enabled&&<canvas width="640" height="100" aria-label="Спектр текущего трека" ref={canvas} style={{width:"100%",display:"block"}}/>}
  {unavailable&&<small role="status">Спектр недоступен для этого источника или браузера.</small>}
 </div>
}
export function MusicDeck(p:Props){
 useEffect(()=>animateTargets("music",".deck-cover,.deck-large-cover,.deck-track-open"),[p.track.id]);
 const engine=useRef<MusicEngine|null>(null),latest=useRef(p);latest.current=p;
 const [state,setState]=useState<EngineState>({paused:true,elapsed:0,length:p.track.duration_sec,status:"paused",message:""});
 const [queueFilter,searchQueue]=useState("");
 const remaining=useMemo(()=>p.queue.slice(p.position).reduce((s,t)=>s+(t.duration_sec||0),0),[p.queue,p.position]);
 const matching=useMemo(()=>{
  const q=queueFilter.trim().toLowerCase();
  return p.queue.map((t,i)=>({t,i})).filter(({t})=>!q||(t.title+" "+t.artist).toLowerCase().includes(q));
 },[p.queue,queueFilter]);
 useEffect(()=>searchQueue(""),[p.userId]);
 const [panel,setPanel]=useState<"queue"|"settings"|"full"|"more"|"animation"|"download"|"share"|"lyrics"|null>(null),[volume,setVolume]=useState(1),[crossfade,setCrossfade]=useState(0),[gains,setGains]=useState([0,0,0]),[eq,setEQ]=useState(false),[sleep,setSleep]=useState(0),[retrying,setRetrying]=useState(false);
 const [leveling,setLeveling]=useState(false),[publishing,setPublishing]=useState(false),[status,setStatus]=useState("");
 async function musicStatus(){
  const line=Array.from("♫ "+p.track.artist+" — "+p.track.title).slice(0,140).join("");
  if(publishing||!confirm("Заменить статус профиля на «"+line+"»? Он останется до следующего изменения."))return;
  setPublishing(true);
  try{await patch("/users/me",{status_text:line});setStatus("Статус профиля обновлён.")}
  catch{setStatus("Не удалось обновить статус. Попробуйте ещё раз.")}
  finally{setPublishing(false)}
 }
 const [freshArtwork,setFreshArtwork]=useState<Track|null>(null);
 const artwork=freshArtwork?.id===p.track.id?freshArtwork:p.track;
 useEffect(()=>{let active=true;void get<Track>(`/tracks/${p.track.id}`).then(t=>{if(active)setFreshArtwork(t)}).catch(()=>{});return()=>{active=false}},[p.track.id,panel==="full"]);
 useEffect(()=>{
  if(!document.getElementById("music-deck-styles")){const link=document.createElement("link");link.id="music-deck-styles";link.rel="stylesheet";link.href="/static/music-player.css";document.head.append(link)}
  const e=new MusicEngine();engine.current=e;e.onState=s=>{setState(s);latest.current.onState(s);if(!e.sleepUntil)setSleep(0)};
  e.onAudio=a=>{p.audioRef.current=a};e.onHeard=t=>latest.current.onHeard(t as Track);e.onListen=t=>latest.current.onListen(t as Track);
  return()=>{e.destroy();engine.current=null}
 },[]);
 useEffect(()=>{engine.current?.begin(p.track,p.autoplay,p.resumeAt)},[p.track.id,p.track.url]);
 useEffect(()=>{const next=p.queue[p.position+1]??(p.repeat==="queue"?p.queue[0]:null);engine.current?.configure(next,()=>latest.current.next(),volume,crossfade,p.repeat==="track"||(p.repeat==="queue"&&p.queue.length===1))},[p.queue,p.position,p.repeat,volume,crossfade]);
 useEffect(()=>{if(!("mediaSession" in navigator))return;const media=navigator.mediaSession;media.metadata=new MediaMetadata({title:p.track.title,artist:p.track.artist,artwork:p.track.cover_url?[{src:new URL(p.track.cover_url,location.href).href}]:[]});for(const [action,handler] of [["play",()=>{if(engine.current?.state.paused)engine.current.toggle()}],["pause",()=>{if(!engine.current?.state.paused)engine.current?.toggle()}],["previoustrack",()=>latest.current.previous()],["nexttrack",()=>latest.current.next()],["seekto",(d:MediaSessionActionDetails)=>{if(d.seekTime!==undefined)engine.current?.seek(d.seekTime)}]] as [MediaSessionAction,MediaSessionActionHandler][]){try{media.setActionHandler(action,handler)}catch{}}return()=>{for(const action of ["play","pause","previoustrack","nexttrack","seekto"] as MediaSessionAction[])try{media.setActionHandler(action,null)}catch{}}},[p.track.id]);
 useEffect(()=>{if("mediaSession" in navigator){navigator.mediaSession.playbackState=state.paused?"paused":"playing";if(state.length>0)try{navigator.mediaSession.setPositionState({duration:state.length,position:Math.min(state.length,state.elapsed),playbackRate:1})}catch{}}},[state.paused,Math.floor(state.elapsed),state.length]);
 async function retry(){if(retrying)return;setRetrying(true);try{await p.retry();engine.current?.retry()}finally{setRetrying(false)}}
 const repeatLabel={off:"Повтор выключен",track:"Повтор одного трека",queue:"Повтор всей очереди"}[p.repeat];
 const transport=<div class="deck-transport"><button type="button" class="icon-btn" aria-label="Предыдущий трек" title="Предыдущий трек" disabled={p.position===0} onClick={p.previous}><PlayerGlyph name="previous"/></button><button type="button" class="primary deck-play" aria-label={state.paused?"Воспроизвести":"Пауза"} title={state.paused?"Воспроизвести":"Пауза"} onClick={()=>engine.current?.toggle()}><PlayerGlyph name={state.paused?"play":"pause"}/></button><button type="button" class="icon-btn" aria-label="Следующий трек" title="Следующий трек" disabled={p.position+1>=p.queue.length&&p.repeat!=="queue"} onClick={p.next}><PlayerGlyph name="next"/></button><button type="button" class="icon-btn" aria-label="Вперемешку" title="Вперемешку" aria-pressed={p.shuffle} onClick={p.toggleShuffle}><PlayerGlyph name="shuffle"/></button><button type="button" class="icon-btn deck-repeat" aria-label={repeatLabel} title={repeatLabel} aria-pressed={p.repeat!=="off"} onClick={()=>p.setRepeat(p.repeat==="off"?"queue":p.repeat==="queue"?"track":"off")}><PlayerGlyph name="repeat"/>{p.repeat==="track"&&<span class="deck-repeat-one" aria-hidden="true">1</span>}</button></div>;
 const [keepLyrics,setKeepLyrics]=useState(false);
 useEffect(()=>{
  if(panel==="lyrics")setKeepLyrics(true);
  else if(panel!=="queue")setKeepLyrics(false);
 },[panel]);
 const playback={elapsed:state.elapsed,length:state.length,paused:state.paused||state.status!=="playing",seek:(t:number)=>engine.current?.seek(t)};
 const timeline=<MusicTimeline {...playback} showStyleControl={false}/>;
 const cover=<Artwork url={artwork.cover_thumb_url||artwork.cover_url} title={p.track.title}/>;

 return <><section class="music-player-dock music-deck" aria-label="Музыкальный плеер">
 <div class="deck-heading"><div class="deck-now"><span class="deck-cover">{cover}</span><span><button type="button" class="deck-track-open" aria-label="Открыть полноэкранный плеер" onClick={()=>setPanel("full")}><strong>{p.track.title}</strong></button><small><ArtistLink name={p.track.artist}/></small></span></div><button class="icon-btn" aria-label="Очередь воспроизведения" onClick={()=>setPanel("queue")}><Icon name="feeds"/><small>{p.position+1}/{p.queue.length}</small></button><button class="icon-btn" aria-label="Настройки плеера" onClick={()=>setPanel("settings")}><Icon name="settings"/></button><button type="button" class="icon-btn" aria-label="Перенос из других сервисов" title="Перенос из других сервисов" aria-haspopup="dialog" aria-controls="music-transfer-dialog" onClick={p.onTransfer}><Icon name="download"/></button><button type="button" class="icon-btn" aria-label="Ещё в плеере" title="Ещё" onClick={()=>setPanel("more")}><svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button></div>
 <div class="deck-controls">{transport}{timeline}<span class="playback-time">{duration(state.elapsed)} / {duration(state.length)}</span></div>
 {state.status==="error"?<MangoStatus kind="music" compact detail={retrying?"Обновляем ссылку…":state.message} retry={()=>{if(!retrying)void retry()}}/>:(state.status==="loading"||state.message)&&<div class="deck-status" role="status">{state.status==="loading"?"Загружаем трек…":state.message}</div>}
 {sleep===-1&&<small class="deck-sleep">Пауза после трека</small>}{sleep>0&&<small class="deck-sleep">Таймер сна включён · {sleep} мин</small>}
 </section>
 {panel&&<ChatDialog title={panel==="queue"?"Очередь воспроизведения":panel==="settings"?"Настройки плеера":panel==="more"?"Ещё в плеере":panel==="animation"?"Анимация":panel==="download"?"Скачать трек":panel==="lyrics"?"Текст песни":panel==="share"?"Поделиться треком":"Сейчас играет"} close={()=>setPanel(null)}>
 {panel==="lyrics"||panel==="queue"?<div class="deck-lyrics-panel">
   {transport}
   <div class="deck-lyrics-scroll" hidden={panel!=="lyrics"}>{(panel==="lyrics"||keepLyrics)&&<MusicLyrics elapsed={state.elapsed} seek={t=>engine.current?.seek(t)} key={p.track.id} id={p.track.id} title={p.track.title} artist={p.track.artist}/>}</div>
   <div class="deck-lyrics-scroll" hidden={panel!=="queue"}>
    {panel==="queue"&&<div class="deck-queue">
 <div class="deck-queue-search">
  <input type="search" placeholder="Трек или исполнитель" aria-label="Поиск в очереди" value={queueFilter} onInput={e=>searchQueue(e.currentTarget.value)}/>
  <button type="button" onClick={()=>{searchQueue("");requestAnimationFrame(()=>document.querySelector(".deck-queue .current")?.scrollIntoView({block:"nearest"}))}}>К текущему</button>
 </div>
 <output>В очереди · {p.queue.length} · до конца списка {duration(Math.max(0,remaining-state.elapsed))}</output>
 <p class="muted">Порядок ниже — порядок воспроизведения. Изменения не удаляют музыку из библиотеки.</p>{queueFilter.trim()&&!matching.length&&<p role="status">В очереди совпадений нет</p>}
 {matching.map(({t,i})=><article key={i} data-position={i} class={i===p.position?"current":""}><QueueGrip index={i} move={p.move}/><button class="deck-queue-title" onClick={()=>p.choose(i)}><small>{i+1}{i===p.position?" · Сейчас играет":""}</small><strong>{t.title}</strong><span>{t.artist}</span></button><div><button aria-label={"Поднять трек "+(i+1)} disabled={i===0} onClick={()=>p.move(i,-1)}>↑</button><button aria-label={"Опустить трек "+(i+1)} disabled={i===p.queue.length-1} onClick={()=>p.move(i,1)}>↓</button><button aria-label={"Убрать из очереди трек "+(i+1)} onClick={e=>animateRemoval(e.currentTarget,()=>p.remove(i))}><Icon name="close"/></button></div></article>)}</div>}
   </div>
   <MusicTimeline {...playback} showTimes/>
   <div class="deck-panel-tabs" role="group" aria-label="Нижняя панель">
    <button type="button" aria-pressed={panel==="queue"} onClick={()=>setPanel("queue")}>Очередь · {p.queue.length}</button>
    <button type="button" aria-pressed={panel==="lyrics"} onClick={()=>setPanel("lyrics")}>Текст</button>
   </div>
 </div>:panel==="download"?<MusicDownloads key={p.track.id} track={p.track} userId={p.userId}/>:panel==="share"?<FragmentLink key={p.track.id} track={p.track} elapsed={state.elapsed}/>:panel==="more"?<div class="deck-more-menu"><div class="deck-menu-track"><span class="deck-cover">{cover}</span><div><strong>{p.track.title}</strong><small>{p.track.artist}</small></div></div>
 <TvOutput key={p.track.id} queue={p.queue} position={p.position} element={()=>p.audioRef.current}/>
 <button type="button" onClick={()=>{setPanel(null);p.onMix()}}><Icon name="music"/><span>Микс по треку</span></button>
 <button type="button" onClick={()=>{setPanel(null);p.onPlaylist()}}><Icon name="plus"/><span>Добавить в плейлист</span></button>
 <button type="button" onClick={()=>setPanel("lyrics")}><Icon name="file"/><span>Текст песни</span></button>
 <button type="button" onClick={()=>setPanel("download")}><Icon name="download"/><span>Скачать и сохранить офлайн</span></button>
 <button type="button" disabled={publishing} onClick={()=>void musicStatus()}><Icon name="music"/><span>Поставить трек в статус</span></button>
 {status&&<small role="status">{status}</small>}
 <button type="button" onClick={()=>setPanel("share")}><Icon name="upload"/><span>Поделиться треком</span></button>
 <button type="button" onClick={()=>{setPanel(null);p.onArtist()}}><Icon name="profile"/><span>Треки исполнителя</span></button>
 <button type="button" onClick={()=>setPanel("queue")}><Icon name="feeds"/><span>Очередь воспроизведения</span></button>
 <button type="button" onClick={()=>setPanel("settings")}><Icon name="settings"/><span>Настройки воспроизведения</span></button>
 <button type="button" onClick={()=>setPanel("animation")}><Icon name="music"/><span>Анимация</span><span aria-hidden="true">›</span></button></div>:panel==="animation"?<MusicAnimationPicker/>
 :panel==="settings"?<div class="deck-settings">
 <label>Громкость<input aria-label="Громкость" type="range" min="0" max="1" step=".05" value={volume} onInput={e=>setVolume(+e.currentTarget.value)}/></label>
 <label>Таймер сна<select aria-label="Таймер сна" value={sleep} onChange={e=>{const n=+e.currentTarget.value;setSleep(n);engine.current?.setSleep(n)}}><option value={-1}>До конца трека</option>{[0,15,30,45,60,90].map(n=><option value={n}>{n?n+" минут":"Выключен"}</option>)}</select></label>
 <button type="button" class="ghost" aria-pressed={leveling} onClick={()=>setLeveling(engine.current?.setLeveling(!leveling)??false)}>Выравнивание громкости · {leveling?"вкл.":"выкл."}</button>
 <small class="muted">Адаптивно выравнивает громкость треков SocialNet по среднему уровню сигнала.</small>
 <label>Плавный переход<select aria-label="Плавный переход" value={crossfade} onChange={e=>setCrossfade(+e.currentTarget.value)}>{[0,2,4,6,8,12].map(n=><option value={n}>{n?n+" с":"Выключен"}</option>)}</select></label><small class="muted">Два соседних трека плавно перекрываются в конце. При повторе одного трека переход отключён.</small>
 <div class="deck-eq"><button class="ghost" aria-pressed={eq} onClick={()=>{const next=!eq;setEQ(next);engine.current?.setEQ(next,gains)}}>Эквалайзер: {eq?"включён":"выключен"}</button><p class="muted">Работает с файлами SocialNet. Внешние источники воспроизводятся без обработки.</p><label>Пресет эквалайзера<select value={Object.keys(presets).find(k=>eq&&presets[k].every((n,i)=>n===gains[i]))??""} onChange={e=>{
  const values=presets[e.currentTarget.value];if(!values)return;
  setEQ(true);setGains(values);engine.current?.setEQ(true,values)
 }}><option value="" disabled>{eq?"Свой":"Выбрать"}</option>{Object.keys(presets).map(k=><option key={k} value={k}>{k}</option>)}</select></label>{["Низкие","Средние","Высокие"].map((name,i)=><label>{name} · {gains[i]>0?"+":""}{gains[i]} дБ<input type="range" min="-12" max="12" step="1" value={gains[i]} disabled={!eq} aria-label={name} onInput={e=>{const values=gains.map((v,k)=>k===i?+e.currentTarget.value:v);setGains(values);engine.current?.setEQ(eq,values)}}/></label>)}<button class="ghost" onClick={()=>{setGains([0,0,0]);engine.current?.setEQ(eq,[0,0,0])}}>Сбросить эквалайзер</button></div>
 </div>:<div class="deck-full">{artwork.cover_url&&<img key={artwork.cover_url} class="deck-art-backdrop" src={artwork.cover_url} alt="" aria-hidden="true" onError={e=>{e.currentTarget.hidden=true}}/>}<MotionCover frame={art=><CoverCarousel queue={p.queue} position={p.position} choose={p.choose}>{art}</CoverCarousel>} user={p.userId} track={p.track.id} playing={!state.paused} poster={artwork.cover_large_url||artwork.cover_url}><div class="deck-large-cover"><Artwork url={artwork.cover_large_url||artwork.cover_original_url||artwork.cover_url} title={p.track.title}/></div></MotionCover><LiveSpectrum key={p.track.id+p.track.url} engine={engine} paused={state.paused}/><h2>{p.track.title}</h2><p><ArtistLink name={p.track.artist} onOpen={()=>setPanel(null)}/></p>
 <MusicTimeline {...playback} showTimes/>
 {transport}
 <div class="deck-full-actions">
  <button type="button" onClick={()=>setPanel("queue")} aria-label={"Открыть очередь · "+p.queue.length}>Очередь · {p.queue.length}</button>
  <button type="button" onClick={()=>setPanel("more")} aria-label="Действия с треком">⋯</button>
  <button type="button" onClick={()=>setPanel("lyrics")}>Текст</button>
 </div></div>}
 </ChatDialog>}
 </>;
}

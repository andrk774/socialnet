import {ClipWave} from "./clipwave.js";
import {mp4Module} from "./creator-modules.js";
import {h} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {get,post,PostVideo} from "./api.js";
import {mixSound,supportsSoundMix} from "./clipaudio.js";
import {usePath} from "./router.js";
import type {Track} from "./music.js";
import {useLoad,Loading,ErrorLine,duration} from "./ui.js";

type Source=PostVideo&{status:string;owner_id:number};
const layouts=[["portrait","Вертикальный кадр 9:16"],["mono","Чёрно-белый"],["mirror","Зеркальное отражение"],["soundtrack","Музыка из каталога"],["duet","Дуэт рядом"],["reaction","Видеореакция"]];
export function ClipEditor({userId}:{userId:number}){
 const params=new URLSearchParams(usePath().split("?")[1]??"");
 const id=(key:string)=>/^[a-f0-9-]{36}$/i.test(params.get(key)??"")?params.get(key)!:"";
 const remix=id("remix"),track=id("track");
 const [open,show]=useState(!!(remix||track)||params.get("create")==="clip");
 return <details class="clip-workshop" open={open} onToggle={e=>show(e.currentTarget.open)}>
 <summary>Создать клип · Музыка, дуэт или видеореакция</summary>
 {open&&<MixForm userId={userId} remix={remix} initialTrack={track}/>}</details>
}
function MixForm({userId,remix,initialTrack}:{userId:number;remix:string;initialTrack:string}){
 const sources=useLoad(async()=>{
   const [library,catalog,extra]=await Promise.all([
     get<{items:Source[]}>(`/users/${userId}/videos?limit=50`),
     get<{items:Track[]}>("/music/catalog"),
     initialTrack?get<Track>(`/tracks/${initialTrack}`).catch(()=>null):null
   ]);
   if(remix&&!library.items.some(item=>item.id===remix)){
     const clip=await get<Source>(`/videos/${remix}`).catch(()=>null);
     if(clip?.owner_id===userId)library.items.unshift(clip);
   }
   return {library,catalog,extra};
 },[userId,initialTrack,remix]);
 const [layout,choose]=useState(remix?"duet":"soundtrack"),[base,select]=useState(""),[second,pair]=useState(remix),[track,song]=useState(initialTrack);
 const [start,begin]=useState(0),[end,until]=useState(10),[offset,seek]=useState(0);
 const [busy,wait]=useState(false),[error,fail]=useState<unknown>(null),[saved,done]=useState("");
 const main=useRef<HTMLVideoElement>(null),other=useRef<HTMLVideoElement>(null),audio=useRef<HTMLAudioElement>(null);
 const videos=sources.data?.library.items.filter(v=>v.status==="ready"&&!!v.mp4_url&&v.duration_sec>0)??[];
 const catalog=sources.data?.catalog.items??[],extra=sources.data?.extra;
 const tracks=extra?.id&&!catalog.some(t=>t.id===extra.id)?[extra,...catalog]:catalog;
 const local=layout==="original";
 const single=["portrait","mono","mirror"].includes(layout);
 const capabilities=useLoad(()=>get<{auto_captions:boolean}>("/ai/status"),[]);
 const [captions,setCaptions]=useState(false);
 const [progress,report]=useState<number|null>(null);
 const [download,setDownload]=useState<{url:string;name:string}|null>(null),[warning,setWarning]=useState("");
 const recording=useRef<AbortController|null>(null);
 useEffect(()=>()=>{if(download)URL.revokeObjectURL(download.url)},[download]);
 useEffect(()=>()=>{recording.current?.abort()},[]);
 const a=videos.find(v=>v.id===base),b=single||layout==="soundtrack"?null:videos.find(v=>v.id===second),music=local||single?null:tracks.find(t=>t.id===track);
 const length=end-start,max=Math.min(180,(a?.duration_sec??0)-start,b?.duration_sec??180,music?music.duration_sec-offset:180);
 const ready=a&&length>0&&length<=max&&(single||(layout==="soundtrack"?!!music:!!b));
 function stop(){main.current?.pause();other.current?.pause();audio.current?.pause()}
 useEffect(()=>{stop();fail(null);done("");setWarning("");setDownload(null)},[layout,base,second,track,start,end,offset]);
 async function preview(){
  const el=main.current;
  if(!el||!ready)return;
  stop();fail(null);
  try{
   el.currentTime=start;
   if(other.current)other.current.currentTime=0;
   if(audio.current)audio.current.currentTime=offset;
   await Promise.all([el.play(),other.current?.play(),audio.current?.play()]);
  }catch(e){stop();fail(e)}
 }
 async function create(mp4=false){
  if(!ready||busy)return;
  stop();fail(null);wait(true);
  try{
   if(local){
     if(!main.current||!other.current)return;
     const controller=new AbortController();
     recording.current=controller;
     setDownload(null);
     setWarning("");
     try{
       if(mp4)report(0);
       const blob=mp4
         ?await (await mp4Module()).remixMP4(main.current.src,other.current.src,start,end,controller.signal,report)
         :await mixSound(main.current,other.current,start,end,controller.signal);
       if(!controller.signal.aborted)setDownload({url:URL.createObjectURL(blob),name:mp4?"remix.mp4":"remix.webm"});
     }catch(e){
       if(!controller.signal.aborted)setWarning(mp4?
         "Не удалось собрать MP4. Проверьте наличие звука и соединение. Для точной обрезки нужна поддержка H.264 в браузере."+(supportsSoundMix()?" Можно записать WebM.":""):
         e instanceof Error?e.message:"Не удалось записать клип");
     }finally{recording.current=null;report(null)}
     return;
   }
   const result=await post<{id:string}>(`/videos/${base}/edit-media`,{action:"compose",layout,start,end,auto_captions:captions&&!!capabilities.data?.auto_captions,second_video:b?.id??"",track:music?.id??"",music_start:music?offset:0});
   done(result.id);
  }catch(e){fail(e)}finally{wait(false)}
 }
 if(sources.error)return <ErrorLine error={sources.error}/>;
 if(!sources.data)return <Loading/>;
 return <form onSubmit={e=>{e.preventDefault();void create(local)}}>
 <p>Выберите готовые ролики из своей видеотеки. Вторая запись начнётся с нуля. Трек из каталога заменит исходный звук.</p>
 {remix&&!videos.some(v=>v.id===remix)&&<p role="status">Исходный клип недоступен для монтажа в вашей видеотеке. Выберите другой.</p>}
 {initialTrack&&!tracks.some(t=>t.id===initialTrack)&&<p role="status">Исходный трек недоступен. Выберите другой.</p>}
 <button type="button" class="ghost" disabled={busy} onClick={sources.reload}>Обновить список</button>
 {!videos.length?<p>Сначала загрузите видео ниже и дождитесь обработки.</p>:<fieldset disabled={busy}>
 <label>Монтаж<select value={layout} onChange={e=>choose(e.currentTarget.value)}><option value="original">Звук из своего клипа</option>{layouts.map(([id,label])=><option value={id}>{label}</option>)}</select></label>
 <label>Основное видео<select required value={base} onChange={e=>{const id=e.currentTarget.value;select(id);if(second===id)pair("");begin(0);until(Math.min(10,videos.find(v=>v.id===id)?.duration_sec??10,b?.duration_sec??180,music?.duration_sec??180))}}>
 <option value="">Выберите ролик</option>{videos.map(v=><option value={v.id}>{v.title} · {duration(v.duration_sec)}</option>)}</select></label>
 {!single&&layout!=="soundtrack"&&<label>{local?"Клип со звуком":"Второе видео"}<select required value={second} onChange={e=>pair(e.currentTarget.value)}>
 <option value="">Выберите второй ролик</option>{videos.filter(v=>v.id!==base).map(v=><option value={v.id}>{v.title} · {duration(v.duration_sec)}</option>)}</select></label>}
 {!single&&!local&&<label>Музыка<select required={layout==="soundtrack"} value={track} onChange={e=>{song(e.currentTarget.value);seek(0)}}>
 <option value="">{layout==="soundtrack"?"Выберите трек":"Звук двух роликов"}</option>{tracks.map(t=><option value={t.id}>{t.artist} · {t.title} · {duration(t.duration_sec)}</option>)}</select></label>}
 {a&&<div class="row" role="group" aria-label="Длительность фрагмента">
 {[6,15,30,60].map(seconds=><button key={seconds} type="button" disabled={seconds>max} onClick={()=>until(Math.round((start+seconds)*10)/10)}>{seconds} с</button>)}
 <button type="button" onClick={()=>{begin(0);until(Math.min(180,a.duration_sec,b?.duration_sec??180,music?music.duration_sec-offset:180))}}>С начала</button>
 </div>}
 <div class="row"><label>Начало, с<input required type="number" min="0" step=".1" max={a?.duration_sec} value={start} onInput={e=>begin(+e.currentTarget.value)}/></label>
 <label>Конец, с<input required type="number" min=".1" step=".1" max={a?.duration_sec} value={end} onInput={e=>until(+e.currentTarget.value)}/></label>
 {music&&<label>Трек с позиции, с<input required type="number" min="0" step=".1" max={Math.min(1800,music.duration_sec)} value={offset} onInput={e=>seek(+e.currentTarget.value)}/></label>}</div>
 {a&&music&&<ClipWave key={music.url} url={music.url} duration={music.duration_sec} offset={offset} length={length}
   limit={Math.min(180,a.duration_sec-start,b?.duration_sec??180)}
   change={(from,span)=>{seek(from);until(Math.round((start+span)*10)/10)}}/>}
 {a&&<div class={"clip-composition "+layout}>
 <video style={layout==="portrait"?{aspectRatio:"9 / 16",height:"42dvh",objectFit:"cover",margin:"auto"}:layout==="mirror"?{transform:"scaleX(-1)"}:layout==="mono"?{filter:"grayscale(1)"}:{}} playsInline muted={!!music||local} ref={main} preload="none" src={a.mp4_url} poster={a.poster_url} onTimeUpdate={e=>{if(!recording.current&&e.currentTarget.currentTime>=end)stop()}} onEnded={()=>{if(!recording.current)stop()}}/>
 {b&&<video playsInline muted={!!music} ref={other} preload="none" src={b.mp4_url} poster={b.poster_url}/>}
 {music&&<audio ref={audio} preload="none" src={music.url}/>}</div>}
 {a&&(length<=0||length>max)&&<p role="status">Выберите отрезок от 0,1 до {Math.max(0,max).toFixed(1)} с. Предел клипа — 180 секунд.</p>}
 <p class="muted">{local?"Звук второго клипа заменит исходный. Соберите MP4 прямо в браузере. Файл останется на устройстве."+(supportsSoundMix()?" Для записи WebM держите вкладку открытой." :""):"Используйте материалы, которые вам разрешено публиковать. Новая копия будет доступна только вам. Изменить аудиторию можно после обработки."}</p>
 {!local&&capabilities.data?.auto_captions&&<label><span><input type="checkbox" checked={captions} onChange={e=>setCaptions(e.currentTarget.checked)}/> Создать субтитры клипа автоматически</span><small>Аудиодорожка готового клипа отправится настроенному провайдеру ИИ для распознавания речи. Будет использована квота аккаунта.</small></label>}
 <div class="row"><button class="ghost" type="button" disabled={!ready} onClick={()=>void preview()}>Просмотр</button>
 <button class="ghost" type="button" onClick={stop}>Стоп</button>
 {local&&supportsSoundMix()&&<button type="button" class="ghost" disabled={!ready} onClick={()=>void create()}>Записать ремикс</button>}
 <button class="primary" disabled={!ready||!!saved}>{busy?"Монтируем…":local?"Собрать MP4":"Создать клип"}</button></div>
 </fieldset>}
 {progress!==null&&<p role="status">Собираем MP4 · {progress}%</p>}
 {busy&&local&&<button class="ghost" type="button" onClick={()=>{recording.current?.abort();stop()}}>Отменить запись</button>}
 {warning&&<p role="alert">{warning}</p>}
 {download&&<a class="primary" href={download.url} download={download.name}>Скачать ремикс</a>}
 {saved&&<p role="status">Клип отправлен на обработку. <a href={`/videos?tab=mine&video=${saved}`}>Открыть после обработки</a></p>}
 <ErrorLine error={error}/></form>;
}

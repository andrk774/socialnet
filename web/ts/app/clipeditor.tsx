import {h} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {get,post,PostVideo} from "./api.js";
import type {Track} from "./music.js";
import {useLoad,Loading,ErrorLine,duration} from "./ui.js";

type Source=PostVideo&{status:string};
const layouts=[["soundtrack","Музыка из каталога"],["duet","Дуэт рядом"],["reaction","Видеореакция"]];
export function ClipEditor({userId}:{userId:number}){
 const [open,show]=useState(false);
 return <details class="clip-workshop" onToggle={e=>show(e.currentTarget.open)}>
 <summary>Создать клип · Музыка, дуэт или видеореакция</summary>
 {open&&<MixForm userId={userId}/>}</details>
}
function MixForm({userId}:{userId:number}){
 const sources=useLoad(()=>Promise.all([get<{items:Source[]}>(`/users/${userId}/videos`),get<{items:Track[]}>("/music/catalog")]),[userId]);
 const [layout,choose]=useState("soundtrack"),[base,select]=useState(""),[second,pair]=useState(""),[track,song]=useState("");
 const [start,begin]=useState(0),[end,until]=useState(10),[offset,seek]=useState(0);
 const [busy,wait]=useState(false),[error,fail]=useState<unknown>(null),[saved,done]=useState("");
 const main=useRef<HTMLVideoElement>(null),other=useRef<HTMLVideoElement>(null),audio=useRef<HTMLAudioElement>(null);
 const videos=sources.data?.[0].items.filter(v=>v.status==="ready"&&!!v.mp4_url&&v.duration_sec>0)??[];
 const tracks=sources.data?.[1].items??[];
 const a=videos.find(v=>v.id===base),b=layout==="soundtrack"?null:videos.find(v=>v.id===second),music=tracks.find(t=>t.id===track);
 const length=end-start,max=Math.min(180,(a?.duration_sec??0)-start,b?.duration_sec??180,(music?.duration_sec??180)-offset);
 const ready=a&&length>0&&length<=max&&(layout==="soundtrack"?!!music:!!b);
 function stop(){main.current?.pause();other.current?.pause();audio.current?.pause()}
 useEffect(()=>{stop();fail(null);done("")},[layout,base,second,track,start,end,offset]);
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
 async function create(){
  if(!ready||busy)return;
  stop();fail(null);wait(true);
  try{
   const result=await post<{id:string}>(`/videos/${base}/edit-media`,{action:"compose",layout,start,end,second_video:b?.id??"",track,music_start:music?offset:0});
   done(result.id);
  }catch(e){fail(e)}finally{wait(false)}
 }
 if(sources.error)return <ErrorLine error={sources.error}/>;
 if(!sources.data)return <Loading/>;
 return <form onSubmit={e=>{e.preventDefault();void create()}}>
 <p>Выберите готовые ролики из своей видеотеки. Вторая запись начнётся с нуля. Трек из каталога заменит исходный звук.</p>
 <button type="button" class="ghost" disabled={busy} onClick={sources.reload}>Обновить список</button>
 {!videos.length?<p>Сначала загрузите видео ниже и дождитесь обработки.</p>:<fieldset disabled={busy}>
 <label>Монтаж<select value={layout} onChange={e=>choose(e.currentTarget.value)}>{layouts.map(([id,label])=><option value={id}>{label}</option>)}</select></label>
 <label>Основное видео<select required value={base} onChange={e=>{const id=e.currentTarget.value;select(id);pair("");begin(0);until(Math.min(10,videos.find(v=>v.id===id)?.duration_sec??10))}}>
 <option value="">Выберите ролик</option>{videos.map(v=><option value={v.id}>{v.title} · {duration(v.duration_sec)}</option>)}</select></label>
 {layout!=="soundtrack"&&<label>Второе видео<select required value={second} onChange={e=>pair(e.currentTarget.value)}>
 <option value="">Выберите второй ролик</option>{videos.filter(v=>v.id!==base).map(v=><option value={v.id}>{v.title} · {duration(v.duration_sec)}</option>)}</select></label>}
 <label>Музыка<select required={layout==="soundtrack"} value={track} onChange={e=>{song(e.currentTarget.value);seek(0)}}>
 <option value="">{layout==="soundtrack"?"Выберите трек":"Звук двух роликов"}</option>{tracks.map(t=><option value={t.id}>{t.artist} · {t.title} · {duration(t.duration_sec)}</option>)}</select></label>
 <div class="row"><label>Начало, с<input required type="number" min="0" step=".1" max={a?.duration_sec} value={start} onInput={e=>begin(+e.currentTarget.value)}/></label>
 <label>Конец, с<input required type="number" min=".1" step=".1" max={a?.duration_sec} value={end} onInput={e=>until(+e.currentTarget.value)}/></label>
 {music&&<label>Трек с позиции, с<input required type="number" min="0" step=".1" max={Math.min(1800,music.duration_sec)} value={offset} onInput={e=>seek(+e.currentTarget.value)}/></label>}</div>
 {a&&<div class={"clip-composition "+layout}>
 <video playsInline muted={!!music} ref={main} preload="none" src={a.mp4_url} poster={a.poster_url} onTimeUpdate={e=>{if(e.currentTarget.currentTime>=end)stop()}} onEnded={stop}/>
 {b&&<video playsInline muted={!!music} ref={other} preload="none" src={b.mp4_url} poster={b.poster_url}/>}
 {music&&<audio ref={audio} preload="none" src={music.url}/>}</div>}
 {a&&(length<=0||length>max)&&<p role="status">Выберите отрезок от 0,1 до {Math.max(0,max).toFixed(1)} с. Предел клипа — 180 секунд.</p>}
 <p class="muted">Используйте материалы, которые вам разрешено публиковать. Новая копия будет доступна только вам. Изменить аудиторию можно после обработки.</p>
 <div class="row"><button class="ghost" type="button" disabled={!ready} onClick={()=>void preview()}>Просмотр</button>
 <button class="ghost" type="button" onClick={stop}>Стоп</button>
 <button class="primary" disabled={!ready||!!saved}>{busy?"Монтируем…":"Создать клип"}</button></div>
 </fieldset>}
 {saved&&<p role="status">Клип отправлен на обработку. <a href={`/videos?tab=mine&video=${saved}`}>Открыть после обработки</a></p>}
 <ErrorLine error={error}/></form>;
}

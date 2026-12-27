import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, put, PostVideo, Photo, Doc, Route } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";

type Audience = "only_me" | "friends" | "everyone";
const labels: Record<Audience,string>={only_me:"Только я", friends:"Друзья", everyone:"Все"};
interface Experience {
  video: PostVideo & {audience: Audience};
  can_edit:boolean;
  captions:string;
  captions_revision:number;
}

// Preview should not register a view or update the user's playback position.
export function StudioVideo({id}: {id:string}) {
  const load=useLoad(()=>get<Experience>(`/videos/${encodeURIComponent(id)}/experience`),[id]);
  if (load.error) return <ErrorLine error={load.error}/>;
  if (!load.data) return <Loading/>;
  if (!load.data.can_edit || load.data.video.id!==id) return <p>Выберите видео из своей медиатеки.</p>;
  return <TrackPreview key={id} data={load.data}/>;
}

function TrackPreview({data}: {data:Experience}) {
  const v=data.video;
  const [captions,setCaptions]=useState(data.captions);
  const [saved,setSaved]=useState(data.captions);
  const [revision,setRevision]=useState(data.captions_revision);
  const [src,setSrc]=useState("");
  const [busy,setBusy]=useState(false);
  const [note,setNote]=useState("");
  const [error,setError]=useState<unknown>(null);
  const [audience,setAudience]=useState(v.audience);
  const [current,setCurrent]=useState(v.audience);
  useEffect(()=>{
    if(!captions){setSrc("");return;}
    const url=URL.createObjectURL(new Blob([captions],{type:"text/vtt"}));
    setSrc(url);
    return ()=>URL.revokeObjectURL(url);
  },[captions]);
  const dirty=captions!==saved;
  const valid=!captions || (/^WEBVTT(?:[ \t].*)?(?:\r?\n|$)/.test(captions) && new Blob([captions]).size<=200000);
  async function read(file?:File) {
    if(!file) return;
    setError(null);setBusy(true);setNote("");
    try {
      if(file.size>200000) throw new Error("Размер WebVTT ограничен 200 000 байтами.");
      const text=await file.text();
      if(!text.trim()) throw new Error("Файл пуст. Выберите файл с субтитрами.");
      setCaptions(text);
    }catch(e){setError(e)}finally{setBusy(false)}
  }
  async function save(kind:"captions"|"audience") {
    if(busy) return;
    if(kind==="captions" && !captions && !confirm("Удалить дорожку субтитров у этого видео?"))return;
    setError(null);setBusy(true);setNote("");
    try {
      if(kind==="captions"){
        const result=await put<{revision:number}>(`/videos/${v.id}/captions`,{content:captions,revision});
        setRevision(result.revision);setSaved(captions);
        setNote("Субтитры сохранены. Адрес видео остался прежним.");
      }else{
        await put(`/videos/${v.id}/audience`,{audience});
        setCurrent(audience);setNote("Настройки видео сохранены.");
      }
    }catch(e){setError(e)}finally{setBusy(false)}
  }
  const hls=!!document.createElement("video").canPlayType("application/vnd.apple.mpegurl");
  return <section class="studio-media">
    <h3>{v.title}</h3>
    {v.mp4_url || (hls&&v.hls_url) ? <video controls preload="metadata" playsInline poster={v.poster_url} src={v.mp4_url||v.hls_url}>
      {valid&&src&&<track key={src} kind="subtitles" src={src} label="Субтитры" default/>}
    </video> : <p>В этом браузере просмотр будет доступен после подготовки MP4.</p>}
    <p>Видимость в медиатеке · {labels[current]}. Изменения видео сразу применяются ко всем его публикациям.</p>
    <div class="row">
      <label>Кому доступно видео
        <select disabled={busy} value={audience} onChange={e=>setAudience(e.currentTarget.value as Audience)}>
          {(Object.keys(labels) as Audience[]).map(a=><option key={a} value={a}>{labels[a]}</option>)}
        </select>
      </label>
      <button class="ghost" type="button" disabled={busy||current===audience} onClick={()=>save("audience")}>Сохранить доступ</button>
    </div>
    <details>
      <summary>Субтитры · {saved?"Заменить дорожку":"Добавить дорожку"}</summary>
      <label>Файл WebVTT до 200 КБ
        <input type="file" accept=".vtt,text/vtt" disabled={busy} onChange={e=>{
          const file=e.currentTarget.files?.[0];e.currentTarget.value="";void read(file);
        }}/>
      </label>
      <label>Субтитры WebVTT
        <textarea rows={5} disabled={busy} value={captions} onInput={e=>{setCaptions(e.currentTarget.value);setNote("");}}/>
      </label>
      {!valid&&<p role="alert">Нужна строка WEBVTT в начале и не более 200 000 байт.</p>}
      <div class="row">
        <button type="button" class="primary" disabled={busy||!valid||!dirty} onClick={()=>save("captions")}>Сохранить субтитры</button>
        <button type="button" class="ghost" disabled={busy||!dirty} onClick={()=>{setCaptions(saved);setNote("");setError(null);}}>Отменить правки</button>
      </div>
    </details>
    {dirty&&<p role="status">Новая дорожка пока видна только в предпросмотре. Сохраните её отдельно перед закрытием редактора.</p>}
    {note&&<p role="status">{note}</p>}
    <ErrorLine error={error}/>
  </section>;
}

interface PreviewProps {
  audience:string; text:string; photos:Photo[]; docs:Doc[]; routes:Route[];
  videos:PostVideo[]; when:string|null; poll:{question:string;options:string[]}|null;
}

export function StudioPreview({audience,text,photos,docs,routes,videos,when,poll}:PreviewProps) {
  return <details class="studio-preview">
    <summary>Предпросмотр записи · {audience}</summary>
    {when&&<time dateTime={when}>{new Date(when).toLocaleString("ru-RU")}</time>}
    {text&&<p class="studio-copy">{text}</p>}
    {photos.map(p=><img key={p.id} src={p.thumb_url} alt="Фото к записи"/>)}
    {docs.map(d=><p key={d.id}>Файл · {d.title}</p>)}
    {routes.map(r=><p key={r.id}>Маршрут · {r.title}</p>)}
    {poll&&<div><strong>{poll.question}</strong><ul>{poll.options.filter(o=>o.trim()).map(o=><li>{o}</li>)}</ul></div>}
    {videos.length>0&&<p>После публикации прямая ссылка на видео учитывает ограничения профиля, медиатеки и каждой записи студии с этим видео. До публикации действуют прежние ограничения.</p>}
    {videos.map(v=><StudioVideo key={v.id} id={v.id}/>)}
  </details>;
}

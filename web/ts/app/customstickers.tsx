import {MotionList} from "./creator-surfaces.js";
import { LiveStudio, QueueLiveFile } from "./live-chat.js";
import {stampFile, stampLabels} from "./emoji-catalog.js";
import { animateSocial } from "./socialmotion.js";
import { AISticker } from "./ai.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, post, upload, Photo } from "./api.js";
import { ErrorLine } from "./ui.js";
import { Icon } from "./shellparts.js";
import { useChatDesign } from "./chatdialog.js";
interface CustomSticker extends Photo {title:string}
export function CustomStickers({select,attach}:{attach?:QueueLiveFile;select:(sticker:CustomSticker)=>void}){
 useChatDesign();
 const [items,setItems]=useState<CustomSticker[]>([]),[title,setTitle]=useState(""),[file,setFile]=useState<File>(),[preview,setPreview]=useState("");
 const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState<unknown>(null),[notice,setNotice]=useState("");
 const input=useRef<HTMLInputElement>(null);
 async function load(){setLoading(true);try{setItems((await get<{items:CustomSticker[]}>("/stickers")).items)}finally{setLoading(false)}}
 useEffect(()=>{void load().catch(setError)},[]);
 useEffect(()=>{if(!file){setPreview("");return;}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file]);
 function choose(f?:File){setError(null);setNotice("");if(!f)return;if(!["image/png","image/jpeg","image/gif"].includes(f.type)||f.size>10*1024*1024){setError(new ApiError(400,"local_validation","Выберите PNG, JPEG или GIF размером до 10 МБ."));if(input.current)input.current.value="";return;}setFile(f);if(!title.trim())setTitle(f.name.replace(/\.[^.]+$/,"").slice(0,64))}
 async function create(){if(!file||!title.trim()||busy)return;setBusy(true);setError(null);try{const photo=await upload<Photo>("/media",file,{purpose:"sticker"});await post("/stickers",{id:photo.id,title:title.trim()});setTitle("");setFile(undefined);if(input.current)input.current.value="";await load();setNotice("Стикер добавлен. Нажмите на него, чтобы прикрепить к сообщению.")}catch(e){setError(e)}finally{setBusy(false)}}
 return <section class="custom-stickers">
 {attach&&<LiveStudio attach={attach}/>}
 <div class="chat-section-heading"><span class="chat-tool-symbol"><Icon name="photo"/></span><div><h3>Мои стикеры</h3><p class="muted">Ваш набор для любого настроения</p></div><span class="sticker-count">{items.length}</span></div>
 <ErrorLine error={error}/>{notice&&<p class="chat-feedback" role="status">{notice}</p>}
 {loading?<p role="status" class="muted">Загружаем ваш набор…</p>:items.length?<MotionList as="div" class="sticker-library">{items.map(x=><article key={x.id}>
 <button type="button" class="sticker-pick" disabled={busy} onPointerEnter={e=>{if(e.pointerType==="mouse")animateSocial(e.currentTarget.querySelector("img"),"messages")}} onFocus={e=>{if(e.currentTarget.matches(":focus-visible"))animateSocial(e.currentTarget.querySelector("img"),"messages")}} aria-label={`Выбрать: ${x.title}`} onClick={()=>select(x)}><img src={x.thumb_url} alt=""/><span>{x.title}</span></button>
 <button type="button" class="sticker-remove" disabled={busy} aria-label={`Удалить стикер ${x.title}`} onClick={async()=>{if(!confirm(`Удалить стикер «${x.title}» из вашего набора?`))return;setBusy(true);setError(null);try{await post("/stickers/remove",{id:x.id});await load()}catch(e){setError(e)}finally{setBusy(false)}}}><Icon name="trash"/></button>
 </article>)}</MotionList>:!error&&<div class="chat-empty"><Icon name="photo"/><strong>Здесь будет ваш первый стикер</strong><p>Выберите картинку ниже и добавьте её в набор.</p></div>}
 <form class="sticker-create" onSubmit={e=>{e.preventDefault();void create()}}>
 <h4>Добавить стикер</h4>
 {file?.type==="image/gif"&&<p class="muted">Здесь GIF сохранится одним кадром.{attach&&" Для анимации выберите GIF в студии выше."}</p>}
 <div class="mango-stamps">{Object.entries(stampLabels).map(([icon,label])=>
  <button type="button" key={icon} disabled={busy} onClick={async()=>{
    setBusy(true);try{choose(await stampFile(icon,label));setTitle(label)}catch(e){setError(e)}finally{setBusy(false)}
  }}>{icon} {label}</button>)}</div>
 <label class="sticker-upload">{preview?<img src={preview} alt="Предпросмотр стикера"/>:<Icon name="upload"/>}<strong>{file?file.name:"Выбрать картинку"}</strong><span>{file?`${(file.size/1024/1024).toFixed(2)} МБ · Нажмите, чтобы заменить`:"PNG, JPEG или GIF · до 10 МБ"}</span><input ref={input} type="file" accept="image/png,image/jpeg,image/gif" aria-label="Картинка стикера" disabled={busy} onChange={e=>choose(e.currentTarget.files?.[0])}/></label>
 <label>Название стикера<input required maxLength={64} disabled={busy} value={title} placeholder="Например, отличное настроение" onInput={e=>setTitle(e.currentTarget.value)}/></label>
 <button class="primary" type="submit" disabled={busy||!file||!title.trim()}>{busy?"Добавляем…":"Добавить в мои стикеры"}</button>
 <small class="muted">В чат ничего не отправится до нажатия «Отправить».</small>
 </form><div key="ai-editor" class="sticker-ai"><AISticker attach={attach} created={async p=>{await post("/stickers",{id:p.id,title:title.trim()||"Стикер с ИИ"});await load()}}/></div></section>;
}

import { fileDrop } from "./file-drop.js";
import { documentAccept, isPhotoFile, uploadAttachment } from "./attachment-files.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, Doc, Page, del, fileSize, get, patch, saveFile } from "./api.js";
import { Empty, ErrorLine, Loading, Time, useLoad } from "./ui.js";

import { useCloudBox } from "./cloudbox.js";
import { useMe } from "./session.js";
export function DocumentsPage(){
 const cloudBox=useCloudBox();
 const limit=useMe()?.plus?100:50;
 const [q,setQ]=useState(""),[search,setSearch]=useState(""),[kind,setKind]=useState("all"),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[loading,setLoading]=useState(false);
 useEffect(()=>{const timer=setTimeout(()=>setSearch(q.trim()),250);return()=>clearTimeout(timer);},[q]);
 const key=`${kind}:${search}`;
 const currentKey=useRef(key);currentKey.current=key;
 const url=`/documents?limit=50&kind=${kind}&q=${encodeURIComponent(search)}`;
 const list=useLoad(async()=>({...await get<Page<Doc>&{total:number}>(url),key}),[key]);
 const data=list.data?.key===key?list.data:undefined;
 async function add(files:FileList|File[]|null){if(!files||busy)return;setBusy(true);setError(null);try{for(const f of Array.from(files)){if(isPhotoFile(f))throw new ApiError(415,"unsupported_type","Для JPG и PNG откройте раздел «Фото».");if(f.size>limit*1024*1024)throw new ApiError(413,"too_large",`Файл «${f.name}» превышает ${limit} МБ.`);await uploadAttachment<Doc>("document",f);}}catch(e){setError(e);}finally{setBusy(false);list.reload();}}
 async function more(){if(!data?.next_cursor||loading)return;setLoading(true);try{const page=await get<Page<Doc>&{total:number}>(url+`&before=${data.next_cursor}`);if(currentKey.current===key)list.set({...page,key,items:[...data.items,...page.items]});}catch(e){if(currentKey.current===key)setError(e);}finally{setLoading(false);}}
 async function rename(d:Doc){const title=prompt("Новое название",d.title);if(!title?.trim())return;try{await patch(`/documents/${d.id}`,{title});list.reload();}catch(e){setError(e);}}
 async function remove(d:Doc){if(!confirm(`Удалить «${d.title}»? Файл пропадёт из записей и сообщений.`))return;try{await del(`/documents/${d.id}`);list.reload();}catch(e){setError(e);}}
 return <div class="files-layout"><section class="library-panel files-main" {...fileDrop(add,busy)}><header class="files-heading"><h1>Файлы {data&&<small class="muted">{data.total}</small>}</h1>{cloudBox&&<a class="link" href={cloudBox.href} target="_blank" rel="noopener noreferrer">Открыть CloudBox ↗</a>}<label class="primary file-btn">{busy?"Загружаем…":"Загрузить файл"}<input type="file" multiple class="sr-only" disabled={busy} aria-label="Загрузить файл" accept={documentAccept} onChange={e=>{void add(e.currentTarget.files);e.currentTarget.value="";}}/></label></header>
 <small class="muted">Документы, книги, GIF и архивы до {limit} МБ. <a href="/photos">Загрузить JPG или PNG в «Фото»</a></small>
 <input class="files-search" type="search" aria-label="Поиск файлов" placeholder="Поиск файлов" maxLength={120} value={q} onInput={e=>setQ(e.currentTarget.value)}/>
 <ErrorLine error={error||list.error}/>{!data&&!list.error?<Loading/>:data&&!data.items.length?<Empty>{search?"Файлы не найдены. Измените запрос или категорию.":"В этой категории файлов пока нет."}</Empty>:data&&<ul class="files-list">{data.items.map(d=><li key={d.id}><span class={`file-icon ${d.ext==="gif"?"file-gif":""}`} aria-hidden="true">{d.ext.toUpperCase()}</span><div class="file-info"><button class="link file-name" onClick={()=>saveFile(d.url,`${d.title}.${d.ext}`).catch(setError)}>{d.title}.{d.ext}</button><p class="muted">{fileSize(d.size)} · <Time iso={d.created_at}/></p></div><details class="file-menu"><summary aria-label={`Действия с файлом ${d.title}`}>•••</summary><div><button onClick={()=>rename(d)}>Переименовать</button><button class="danger" onClick={()=>remove(d)}>Удалить</button></div></details></li>)}</ul>}
 {data?.next_cursor&&<button class="ghost" disabled={loading} onClick={more}>Показать ещё</button>}<p class="muted files-note">Документы, GIF и архивы — до {limit} МБ. Скачать файл могут только пользователи, которым доступна запись или сообщение с ним.</p></section>
 <nav class="settings-navigation" aria-label="Категории файлов">{[["all","Все файлы"],["text","Текстовые"],["gif","GIF-изображения"],["archive","Архивы"]].map(([id,label])=><button class={kind===id?"active":""} aria-pressed={kind===id} onClick={()=>setKind(id)}>{label}</button>)}</nav></div>;
}

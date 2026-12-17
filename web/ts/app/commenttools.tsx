import { Icon } from "./shellparts.js";
import { attachmentAccept, isPhotoFile, uploadAttachment } from "./attachment-files.js";
import { CommentStickers } from "./commentstickers.js";
import {tr,translate} from "./i18n.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { Comment, Doc, Photo, PostTrack, PostVideo, get, saveFile } from "./api.js";
import { me } from "./session.js";
import { ErrorLine, Loading, useLoad, duration } from "./ui.js";
import { MediaUpload } from "./uploads.js";

export const stickers = [["hello","👋","Привет!"],["thanks","🌟","Спасибо!"],["hug","🤗","Обнимаю"],["wow","🚀","Вот это да!"],["yes","🐱","Всё получится!"],["sad","🌧️","Грустно"]];
export type CommentDraft = {photos:Photo[];tracks:PostTrack[];videos:PostVideo[];documents:Doc[];sticker:string;personal?:Photo};
export const emptyDraft=():CommentDraft=>({photos:[],tracks:[],videos:[],documents:[],sticker:""});
export function Sticker({id}:{id:string}){const s=stickers.find(s=>s[0]===id);return s?<span class={`comment-sticker sticker-${s[0]}`} role="img" aria-label={s[2]}><span aria-hidden="true">{s[1]}</span><strong>{s[2]}</strong></span>:null;}
export function CommentMedia({c}:{c:Comment}){const [error,setError]=useState<unknown>(null);return <div class="comment-media">
 {c.sticker&&<Sticker id={c.sticker}/>}
 {!!c.photos?.length&&<div class="comment-photo-grid">{c.photos.map(p=><a key={p.id} href={p.url} target="_blank" rel="noopener" data-external><img src={p.thumb_url} alt={tr("Фото в комментарии")} loading="lazy"/></a>)}</div>}
 {c.tracks?.map(t=><div key={t.id}><p>{t.artist} — {t.title}</p><audio controls preload="none" src={t.url}/></div>)}
 {c.videos?.map(v=><div key={v.id}><p>{v.title}</p><video controls playsInline preload="none" poster={v.poster_url}><source src={v.mp4_url||v.hls_url} type={v.mp4_url?"video/mp4":"application/vnd.apple.mpegurl"}/></video></div>)}
 {c.documents?.map(d=><button key={d.id} class="link" onClick={()=>saveFile(d.url,`${d.title}.${d.ext}`).catch(setError)}>📎 {d.title}.{d.ext}</button>)}<ErrorLine error={error}/>
 </div>;}

type Choice=(Photo|Doc|PostTrack|PostVideo)&{cover_thumb_url?:string;cover_url?:string;album_id?:number;status?:string};
const attachmentIcons={photos:"photo",tracks:"music",videos:"video",documents:"file",stickers:"sticker"};
type Kind="photos"|"tracks"|"videos"|"documents"|"stickers";
export function CommentExtras({value,onChange,disabled=false}:{value:CommentDraft;onChange:(v:CommentDraft)=>void;disabled?:boolean}){
 const [kind,setKind]=useState<Kind|null>(null),[error,setError]=useState<unknown>(null),[busy,setBusy]=useState(false),[query,setQuery]=useState(""),[album,setAlbum]=useState("");
 const dialog=useRef<HTMLDialogElement>(null);
 const [preview,setPreview]=useState("");
 useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview)},[preview]);
 const total=value.photos.length+value.tracks.length+value.videos.length+value.documents.length+(value.personal?1:0);
 const urls={photos:"/photos?limit=50",tracks:`/users/${me()?.id}/music?limit=50`,videos:`/users/${me()?.id}/videos?limit=50`,documents:"/documents?limit=50"};
 const library=useLoad(async()=>{if(!kind||kind==="stickers")return {items:[] as Choice[],next_cursor:null as string|number|null};const page=await get<{items:Choice[];next_cursor:string|number|null}>(urls[kind]);return {...page,items:page.items??[]};},[kind]);
 const albums=useLoad(()=>get<{items:{id:number;title:string}[]}>("/photo-albums"),[]);
 useEffect(()=>{if(kind){setQuery("");setAlbum("");dialog.current?.showModal();}},[kind]);
 const close=()=>{if(busy)return;dialog.current?.close();setKind(null);setError(null);};
 function select(item:Choice, target=kind){if(!target||target==="stickers"||total>=10)return;const current=value[target] as Choice[];if((target==="photos"&&item.id===value.personal?.id)||current.some(x=>x.id===item.id))return;onChange({...value,[target]:[...current,item]});}
 async function more(){if(!kind||kind==="stickers"||!library.data?.next_cursor||busy)return;setBusy(true);try{const old=library.data;const page=await get<{items:Choice[];next_cursor:string|number|null}>(urls[kind]+`&${kind==="photos"?"after":"before"}=${old.next_cursor}`);library.set({...page,items:[...old.items,...page.items]});}catch(e){setError(e)}finally{setBusy(false)}}
 async function add(file:File|undefined){
  if(!file||busy||(kind!=="photos"&&kind!=="documents")||total>=10)return;
  setBusy(true);setError(null);
  const photo=kind==="photos"||isPhotoFile(file);
  try{
   if(photo)setPreview(URL.createObjectURL(file));
   const item=await uploadAttachment<Choice>(photo?"photo":"document",file);
   select(item,photo?"photos":"documents");
   if(photo&&kind==="documents")setKind("photos");
   else library.reload();
  }catch(e){setError(e)}finally{setPreview("");setBusy(false)}
 }
 return <div class="comment-extras">
 <div class="comment-attachment-toolbar" role="group" aria-label={tr("Вложения к комментарию")}>{([["photos",tr("Фото")],["tracks",tr("Музыка")],["videos",tr("Видео")],["documents",tr("Файл")],["stickers",tr("Стикеры")]] as [Kind,string][]).map(([id,label])=><button type="button" class="chip" key={id} aria-label={label} title={label} aria-haspopup="dialog" disabled={disabled} onClick={()=>setKind(id)}><Icon name={attachmentIcons[id]}/></button>)}</div>
 <div class="comment-draft">{(["photos","tracks","videos","documents"] as const).flatMap(k=>value[k].map(x=><span class="chip" key={x.id}>{"thumb_url" in x?<img src={x.thumb_url} alt={tr("Выбранное фото")}/>:"title" in x?x.title:k}<button type="button" disabled={disabled} aria-label={tr("Убрать вложение")} onClick={()=>onChange({...value,[k]:value[k].filter(y=>y.id!==x.id)})}>×</button></span>))}{value.personal&&<span class="chip"><img src={value.personal.thumb_url||value.personal.url} alt={tr("Предпросмотр стикера")}/><button type="button" disabled={disabled} aria-label={tr("Убрать стикер")} onClick={()=>onChange({...value,personal:undefined})}>×</button></span>}{value.sticker&&<span><Sticker id={value.sticker}/><button type="button" disabled={disabled} onClick={()=>onChange({...value,sticker:""})}>{tr("Убрать стикер")}</button></span>}</div>
 <dialog class="comment-attachment-dialog" ref={dialog} aria-label={tr("Вложения к комментарию")} onCancel={e=>{e.preventDefault();close();}}><header><h2>{kind==="stickers"?tr("Стикеры socialnet"):tr("Прикрепить к комментарию")}</h2><button type="button" disabled={busy} aria-label={tr("Закрыть вложения")} onClick={close}>×</button></header>
 <ErrorLine error={error||library.error}/>
 {kind==="stickers"?<CommentStickers busy={busy} working={setBusy} full={total>=10&&!value.personal}
   attach={photo=>{if(value.photos.some(p=>p.id===photo.id)){setError(new Error(tr("Это вложение уже выбрано")));return;}
     onChange({...value,personal:photo,sticker:""});close();}}>
   <div class="comment-sticker-grid">{stickers.map(([id,,label])=><button type="button" key={id} aria-label={label} onClick={()=>{onChange({...value,sticker:id,personal:undefined});close();}}><Sticker id={id}/></button>)}</div></CommentStickers>:<>
 <input type="search" aria-label={tr("Поиск вложений")} placeholder={tr("Поиск по загруженным файлам")} value={query} onInput={e=>setQuery(e.currentTarget.value)}/>
 {kind==="photos"&&<label>{tr("Альбом")}<select value={album} onChange={e=>setAlbum(e.currentTarget.value)}><option value="">{tr("Все фотографии")}</option>{albums.data?.items?.map(a=><option value={a.id}>{a.title}</option>)}</select></label>}
 {(kind==="photos"||kind==="documents")&&<label class="file-btn">{tr("Загрузить с устройства")}<input type="file" aria-label={tr("Файл для комментария")} disabled={busy||total>=10} accept={kind==="photos"?"image/jpeg,image/png,image/gif":attachmentAccept} onChange={e=>{void add(e.currentTarget.files?.[0]);e.currentTarget.value="";}}/></label>}
 {kind==="documents"&&<small class="muted">{translate("upload.hint")}</small>}
 {(kind==="tracks"||kind==="videos")&&<details><summary>{tr("Загрузить с устройства")}</summary><MediaUpload kind={kind==="tracks"?"music":"video"} onUploaded={library.reload}/></details>}
 {kind==="videos"&&<p class="muted">{tr("Выбрать можно обработанные видео.")}<button type="button" class="link" onClick={library.reload}>{tr("Обновить список")}</button></p>}
 {preview&&<div class="sn-inline-preview" role="status"><img src={preview} width="72" height="72" alt="" />Загрузка фото…</div>}
 {!library.data?<Loading/>:<div class={kind==="tracks"?"comment-library sn-audio-list":"comment-library"}>{library.data.items.filter(x=>(!("status" in x)||x.status==="ready")&&(!album||x.album_id===Number(album))&&(!query||[("title" in x?x.title:""),("artist" in x?x.artist:"")].join(" ").toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))).map(x=><button type="button" key={x.id} disabled={total>=10||busy||(kind!==null&&(value[kind] as Choice[]).some(y=>y.id===x.id))} onClick={()=>select(x)}>{kind==="tracks"&&"artist" in x?<Fragment>
   {x.cover_thumb_url||x.cover_url?<img src={x.cover_thumb_url||x.cover_url} loading="lazy" alt=""/>:<span class="sn-note">♫</span>}
   <span class="sn-audio-label"><strong>{x.title}</strong><small>{x.artist}</small></span>
   <small>{duration(x.duration_sec)}</small>
   <span aria-hidden="true">{value.tracks.some(y=>y.id===x.id)?"✓":"＋"}</span>
 </Fragment>:<Fragment>{"thumb_url" in x?<img src={x.thumb_url} alt={tr("Фотография")}/>:"poster_url" in x?<img src={x.poster_url} alt=""/>:null}<span>{"title" in x?x.title:tr("Фотография")}</span></Fragment>}</button>)}{!library.data.items.length&&<p>{tr("В этой библиотеке пока ничего нет. Загрузите файл с устройства.")}</p>}</div>}
 {library.data?.next_cursor&&<button type="button" disabled={busy} onClick={more}>{tr("Показать ещё")}</button>}<p class="muted">{translate("comments.selected",{count:total})}</p>
 </>}
 <button type="button" class="primary" disabled={busy} onClick={close}>{tr("Готово")}</button></dialog>
 </div>;
}

import { h } from "../vendor/preact/index.js";
import { useState,useEffect } from "../vendor/preact/hooks.js";
import { get, post, patch, del, Post } from "./api.js";
import { useMe } from "./session.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
import { PostView, Video } from "./posts.js";
interface Collection { id:number; owner_id:number; title:string; visibility:string }
interface Item { id:number; kind:string; target:string; content:Post & {url:string;thumb_url:string;hls_url:string;mp4_url:string;poster_url:string;title:string} }
export function CollectionsPage({id}:{id?:number}) {
 const me=useMe();
 const mine=useLoad(()=>get<{items:Collection[]}>("/collections"),[]);
 const detail=useLoad(()=>id?get<{collection:Collection;items:Item[]}>(`/collections/${id}`):Promise.resolve(null),[id]);
 const [title,setTitle]=useState("");const [visibility,setVisibility]=useState("private");
 const [kind,setKind]=useState("post");const [target,setTarget]=useState("");const [error,setError]=useState<unknown>(null);const [busy,setBusy]=useState(false);
 async function act(fn:()=>Promise<unknown>){setBusy(true);setError(null);try{await fn();mine.reload();detail.reload();}catch(e){setError(e)}finally{setBusy(false)}}
 useEffect(()=>{
   if(!id)return;
   const recheck=()=>{
     if(document.visibilityState==="visible"){detail.set(null);detail.reload();}
   };
   window.addEventListener("focus",recheck);
   document.addEventListener("visibilitychange",recheck);
   return ()=>{
     window.removeEventListener("focus",recheck);
     document.removeEventListener("visibilitychange",recheck);
   };
 },[id]);
 const c=detail.error?undefined:detail.data?.collection;const owner=c?.owner_id===me?.id;
 return <section style={{overflowWrap:"anywhere",minWidth:0}}><h1>{c?.title??"Коллекции"}</h1>{!id&&<p><a href="/profile-preview">Проверить видимость коллекций</a></p>}<ErrorLine error={error??mine.error??detail.error}/>
 {!id&&<form class="stack" onSubmit={e=>{e.preventDefault();void act(async()=>{await post("/collections",{title,visibility});setTitle("")})}}>
 <label>Название<input required maxLength={100} value={title} onInput={e=>setTitle(e.currentTarget.value)}/></label>
 <label>Доступ<select value={visibility} onChange={e=>setVisibility(e.currentTarget.value)}><option value="private">Только я</option><option value="public">По ссылке для пользователей сайта</option></select></label><button disabled={busy}>Создать коллекцию</button></form>}
 {!id&&mine.data?.items.map(x=><p key={x.id}><a href={`/collections/${x.id}`}>{x.title}</a> · {x.visibility==="private"?"Личная":"Публичная"}</p>)}
 {id&&!detail.data&&!detail.error&&<Loading/>}
 {c&&<div><p><a href="/collections">Все коллекции</a></p><p>{c.visibility==="public"?"Можно поделиться ссылкой. Закрытые материалы доступны только тем, у кого уже есть к ним доступ.":"Личная коллекция"}</p>
 {c.visibility==="public"&&<input aria-label="Ссылка на коллекцию" readOnly value={`${location.origin}/collections/${c.id}`} onFocus={e=>e.currentTarget.select()}/>}
 {owner&&<div class="stack"><button disabled={busy} onClick={()=>act(()=>patch(`/collections/${id}`,{title:c.title,visibility:c.visibility==="public"?"private":"public"}))}>{c.visibility==="public"?"Сделать личной":"Разрешить просмотр по ссылке"}</button>
 <form class="stack" onSubmit={e=>{e.preventDefault();void act(async()=>{let value=target.trim();if(kind==="post"){const m=value.match(/\/p\/(\d+)/);if(m)value=m[1]}await post(`/collections/${id}/items`,{kind,target:value});setTarget("")})}}>
 <select aria-label="Тип материала" value={kind} onChange={e=>setKind(e.currentTarget.value)}><option value="post">Запись</option><option value="photo">Фото</option><option value="video">Видео</option><option value="link">Ссылка</option></select>
 <input aria-label="Материал" required value={target} onInput={e=>setTarget(e.currentTarget.value)} placeholder={kind==="link"?"https://…":kind==="post"?"Ссылка на запись или ID":"ID материала"}/><button disabled={busy}>Добавить</button></form>
 <button disabled={busy} onClick={()=>{if(confirm("Удалить коллекцию?"))void act(async()=>{await del(`/collections/${id}`);location.assign("/collections")})}}>Удалить коллекцию</button></div>}
 {detail.data?.items.length===0&&<p>Нет доступных материалов.</p>}
 {detail.data?.items.map(i=><article class="post" key={i.id}>
 {i.kind==="post"?<PostView initial={i.content}/>:i.kind==="photo"?<a href={i.content.url}><img src={i.content.thumb_url} alt="Фото из коллекции"/></a>:i.kind==="video"?<Video src={i.content.hls_url??""} mp4={i.content.mp4_url} poster={i.content.poster_url??""} title={i.content.title}/>:<a href={i.content.url} rel="noopener noreferrer" target="_blank">{i.target}</a>}
 {owner&&<button disabled={busy} onClick={()=>act(()=>del(`/collections/${id}/items/${i.id}`))}>Убрать</button>}</article>)}
 </div>}</section>;
}

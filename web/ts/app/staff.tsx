import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { del, fetchBlob, get, Page, post, put } from "./api.js";
import { can } from "./session.js";
import { query } from "./router.js";
import { ErrorLine, Loading, Time, useLoad } from "./ui.js";

interface Permission { key:string; label:string; group:string }
interface Grant { user_id:number; permissions:string[]; revision:number }

export function StaffAccessPanel() {
 const catalog=useLoad(()=>get<{items:Permission[];templates:Record<string,string[]>}>("/staff/permissions"),[]);
 const [id,setID]=useState(query("user")||""); const [grant,setGrant]=useState<Grant|null>(null);
 const [reason,setReason]=useState("");const [error,setError]=useState<unknown>(null);const [busy,setBusy]=useState(false);const [saved,setSaved]=useState(false);
 async function load(){setBusy(true);setError(null);setSaved(false);setGrant(null);try{setGrant(await get<Grant>(`/staff/users/${Number(id)}/permissions`));}catch(e){setError(e);}finally{setBusy(false);}}
 async function save(){if(!grant)return;setBusy(true);setError(null);setSaved(false);try{setGrant(await put<Grant>(`/staff/users/${grant.user_id}/permissions`,{...grant,reason}));setSaved(true);setReason("");}catch(e){setError(e);}finally{setBusy(false);}}
 return <section class="staff-panel"><h2>Полномочия сотрудников</h2><p class="muted">Права действуют только внутри SocialNet. Для каждого вида приватных данных нужно отдельное разрешение. История активности доступна администраторам с правом просмотра карточек.</p>
 <form class="staff-lookup" onSubmit={e=>{e.preventDefault();void load();}}><label>ID сотрудника<input type="number" min="1" step="1" required disabled={busy} value={id} onInput={e=>{setID(e.currentTarget.value);setGrant(null);setSaved(false);}}/></label><button class="ghost" disabled={busy}>Открыть полномочия</button></form>
 <ErrorLine error={error||catalog.error}/>{saved&&<p role="status">Полномочия сохранены. Изменение записано в журнал.</p>}
 {grant&&catalog.data&&<form onSubmit={e=>{e.preventDefault();void save();}}>
 <div class="staff-presets" role="group" aria-label="Наборы прав"><strong>Наборы прав</strong><div>{Object.entries(catalog.data.templates).map(([key,permissions])=><button type="button" key={key} disabled={busy} onClick={()=>setGrant({...grant,permissions})}>{({moderator:"Модерация",support:"Поддержка",translator:"Переводы"} as Record<string,string>)[key]||key}</button>)}<button type="button" class="ghost" disabled={busy} onClick={()=>setGrant({...grant,permissions:[]})}>Снять все</button></div><small class="muted">Набор заменяет выбранные права. Изменения применятся после сохранения.</small></div>
 <p class="staff-selection" role="status">Сотрудник #{grant.user_id} · Выбрано прав: {grant.permissions.length}</p>
 <div class="staff-permission-grid">{[...new Set(catalog.data.items.map(p=>p.group))].map(group=><fieldset class={catalog.data!.items.some(p=>p.group===group&&p.key.startsWith("private."))?"staff-private-permissions":undefined} key={group} disabled={busy}><legend>{group}</legend>{catalog.data!.items.filter(p=>p.group===group).map(p=><label key={p.key}><input type="checkbox" checked={grant.permissions.includes(p.key)} onChange={e=>setGrant({...grant,permissions:e.currentTarget.checked?[...grant.permissions,p.key]:grant.permissions.filter(k=>k!==p.key)})}/><span>{p.label}</span></label>)}</fieldset>)}</div>
 <div class="staff-save"><label>Основание изменения<textarea required minLength={10} maxLength={1000} disabled={busy} placeholder="Укажите причину изменения прав, не менее 10 символов" value={reason} onInput={e=>setReason(e.currentTarget.value)}/></label><button class="primary" disabled={busy||reason.trim().length<10}>Сохранить полномочия</button></div></form>}
 </section>;
}

interface Review { id:string; subject_id:number; scope:"messages"|"photos"; reason:string; expires_at:string }
interface Conversation {id:number;title:string;kind:string;members:number[]}
interface StaffMessage {id:number;sender_id:number;body:string;encrypted:boolean;attachment_count:number;created_at:string}
interface StaffPhoto {id:string;width:number;height:number;created_at:string;purpose:string}

export function PrivateReviewPanel() {
 const [subject,setSubject]=useState(query("user")||"");const [scope,setScope]=useState<Review["scope"]>(can("private.messages.read")?"messages":"photos");
 const [reason,setReason]=useState("");const [review,setReview]=useState<Review|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState<unknown>(null);
 const [conversations,setConversations]=useState<Conversation[]>([]);const [messages,setMessages]=useState<StaffMessage[]>([]);const [photos,setPhotos]=useState<StaffPhoto[]>([]);
 const [conversation,setConversation]=useState<number|null>(null);const [cursor,setCursor]=useState<string|number|null>(null);const [image,setImage]=useState("");
 const version=useRef(0);const active=useRef<Review|null>(null);const conversationCursor=useRef<number|null>(null);
 function clear(){version.current++;active.current=null;conversationCursor.current=null;setReview(null);setConversations([]);setMessages([]);setPhotos([]);setConversation(null);setCursor(null);setImage("");setBusy(false);}
 useEffect(()=>()=>{version.current++;const r=active.current;if(r)void del(`/staff/private/reviews/${r.id}`).catch(()=>{});},[]);
 useEffect(()=>{if(!review)return;const timer=setTimeout(()=>{clear();setError(new Error("Срок служебного просмотра истёк. Укажите новое основание для продолжения."));},Math.max(0,new Date(review.expires_at).getTime()-Date.now()));return()=>clearTimeout(timer);},[review?.id]);
 useEffect(()=>()=>{if(image)URL.revokeObjectURL(image);},[image]);
 async function run(task:(generation:number)=>Promise<void>){const generation=++version.current;setBusy(true);setError(null);try{await task(generation);}catch(e){if(generation===version.current){const r=active.current;clear();setError(e);if(r)void del(`/staff/private/reviews/${r.id}`).catch(()=>{});}}finally{if(generation===version.current)setBusy(false);}}
 async function open(){await run(async generation=>{const r=await post<Review>("/staff/private/reviews",{subject_id:Number(subject),scope,reason});if(generation!==version.current){void del(`/staff/private/reviews/${r.id}`).catch(()=>{});return;}active.current=r;setReview(r);const path=`/staff/private/reviews/${r.id}`;if(scope==="messages"){const result=await get<Page<Conversation>>(path+"/conversations");if(generation===version.current){setConversations(result.items);conversationCursor.current=result.next_cursor;setCursor(result.next_cursor);}}else{const result=await get<{items:StaffPhoto[];next_cursor:string|null}>(path+"/photos");if(generation===version.current){setPhotos(result.items);setCursor(result.next_cursor);}}});}
 async function loadMessages(id:number,more=false){if(!review)return;await run(async generation=>{const result=await get<Page<StaffMessage>>(`/staff/private/reviews/${review.id}/conversations/${id}${more&&cursor?"?before="+cursor:""}`);if(generation===version.current){setConversation(id);setMessages(more?[...messages,...result.items]:result.items);setCursor(result.next_cursor);}});}
 async function more(){if(!review||!cursor)return;if(conversation!==null){await loadMessages(conversation,true);return;}await run(async generation=>{const path=`/staff/private/reviews/${review.id}`;if(review.scope==="photos"){const result=await get<{items:StaffPhoto[];next_cursor:string|null}>(`${path}/photos?before=${cursor}`);if(generation===version.current){setPhotos([...photos,...result.items]);setCursor(result.next_cursor);}}else{const result=await get<Page<Conversation>>(`${path}/conversations?before=${cursor}`);if(generation===version.current){setConversations([...conversations,...result.items]);conversationCursor.current=result.next_cursor;setCursor(result.next_cursor);}}});}
 async function showPhoto(id:string){if(!review)return;await run(async generation=>{const blob=await fetchBlob(`/api/v1/staff/private/reviews/${review.id}/photos/${id}`);if(generation===version.current)setImage(URL.createObjectURL(blob));});}
 async function close(){const r=review;clear();setError(null);if(r)try{await del(`/staff/private/reviews/${r.id}`);}catch(e){setError(e);}}
 return <section class="staff-panel"><h2>Служебный просмотр</h2><p class="muted">Выберите пользователя и основание. Просмотр доступен 30 минут; открытие разделов и фотографий записывается в журнал.</p><ErrorLine error={error}/>
 {!review?<form class="staff-review-form" onSubmit={e=>{e.preventDefault();void open();}}><label>ID пользователя<input required type="number" min="1" value={subject} onInput={e=>setSubject(e.currentTarget.value)}/></label><label>Раздел<select value={scope} onChange={e=>setScope(e.currentTarget.value as Review["scope"])}>{can("private.messages.read")&&<option value="messages">Переписка</option>}{can("private.photos.read")&&<option value="photos">Закрытые фотографии</option>}</select></label><label>Основание просмотра<textarea required minLength={10} maxLength={1000} placeholder="Номер обращения и причина проверки" value={reason} onInput={e=>setReason(e.currentTarget.value)}/></label><button disabled={busy} class="primary">Открыть служебный просмотр</button></form>:<>
 <div class="staff-review-summary"><strong>Пользователь #{review.subject_id} · {review.scope==="messages"?"Переписка":"Фотографии"}</strong><p>{review.reason}</p><small>До {new Date(review.expires_at).toLocaleTimeString("ru")}</small><button onClick={()=>void close()}>Завершить просмотр</button></div>
 {review.scope==="messages"&&conversation===null&&<ul class="staff-records">{conversations.map(c=><li key={c.id}><button disabled={busy} onClick={()=>void loadMessages(c.id)}>{c.title||`Диалог #${c.id}`}<small>Участники: {c.members.map(n=>`#${n}`).join(", ")}</small></button></li>)}</ul>}
 {conversation!==null&&<><button disabled={busy} onClick={()=>{setConversation(null);setMessages([]);setCursor(conversationCursor.current);}}>К диалогам</button><ol class="staff-records">{messages.map(m=><li key={m.id}><strong>#{m.sender_id}</strong> <Time iso={m.created_at}/><p class="staff-message-text">{m.encrypted?"Сквозное шифрование: содержимое недоступно серверу.":m.body}</p>{m.attachment_count>0&&<small>Вложений: {m.attachment_count}. Фотографии пользователя доступны в отдельном просмотре.</small>}</li>)}</ol>{!messages.length&&!busy&&<p>Сообщений нет.</p>}</>}
 {review.scope==="photos"&&<><div class="staff-photo-grid">{photos.map(p=><button key={p.id} disabled={busy} onClick={()=>void showPhoto(p.id)}><span aria-hidden="true">▧</span><strong>{p.width} × {p.height}</strong><Time iso={p.created_at}/><small>{p.purpose==="message"?"Вложение переписки":"Фотография"}</small></button>)}</div>{image&&<div class="staff-photo-preview"><button onClick={()=>setImage("")}>Закрыть фотографию</button><img src={image} alt="Фотография в служебном просмотре"/></div>}</>}
 {cursor&&<button disabled={busy} onClick={()=>void more()}>Загрузить ещё</button>}
 </>}{busy&&<Loading/>}</section>;
}

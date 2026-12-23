import { ChatDialog } from "./chatdialog.js";
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { ApiError, get, post, del, patch } from "./api.js";
import { ErrorLine, RichText, useLoad } from "./ui.js";
interface Topic {id:number;title:string;closed:boolean}
interface Scheduled {id:number;body:string;send_at:string;status:string;error:string}
export function ChatExtensions({id,group}:{id:number;group:boolean}) {
 const path=`/conversations/${id}`;
 const topics=useLoad(()=>group?get<{items:Topic[]}>(`${path}/topics`):Promise.resolve({items:[]}),[id,group]);
 const scheduled=useLoad(()=>get<{items:Scheduled[]}>(`${path}/scheduled-messages`),[id]);
 const [topic,setTopic]=useState(0),[title,setTitle]=useState(""),[body,setBody]=useState(""),[when,setWhen]=useState(""),[error,setError]=useState<unknown>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const messages=useLoad(()=>topic?get<{items:{id:number;body?:string;sender_id:number}[]}>(`${path}/topics/${topic}/messages`):Promise.resolve({items:[]}),[topic,id]);
 async function run(fn:()=>Promise<unknown>){if(busy)return;setBusy(true);setError(null);setNotice("");try{await fn();topics.reload();scheduled.reload();messages.reload()}catch(e){setError(e)}finally{setBusy(false)}}
 const [moving,setMoving]=useState<number>(),[newTime,setNewTime]=useState("");
 const statuses:Record<string,string>={pending:"Ожидает отправки",sent:"Отправлено",failed:"Не отправлено",cancelled:"Отменено"};
 return <section class="chat-extensions"><ErrorLine error={error??topics.error??scheduled.error??messages.error}/>{notice&&<p class="chat-feedback" role="status">{notice}</p>}
 {group&&<div class="chat-settings-card"><h3>Темы беседы</h3><p class="muted">Отдельное пространство для каждого обсуждения.</p>
 <form class="topic-create" onSubmit={e=>{e.preventDefault();void run(async()=>{await post(`${path}/topics`,{title:title.trim()});setTitle("");setNotice("Тема создана")})}}><input aria-label="Новая тема" placeholder="Название новой темы" maxLength={100} required disabled={busy} value={title} onInput={e=>setTitle(e.currentTarget.value)}/><button class="primary" disabled={busy||!title.trim()}>Создать тему</button></form>
 <label>Тема сообщения<select disabled={busy} value={topic} onChange={e=>setTopic(+e.currentTarget.value)}><option value={0}>Общий чат</option>{topics.data?.items.map(t=><option key={t.id} value={t.id} disabled={t.closed}>{t.title}{t.closed?" (закрыта)":""}</option>)}</select></label>
 {topic>0&&<details class="topic-history"><summary>Сообщения темы</summary><button class="ghost" onClick={()=>messages.reload()}>Обновить сообщения темы</button>{messages.data?.items.slice().reverse().map(m=><article key={m.id}><small>Участник {m.sender_id}</small><RichText text={m.body??""}/></article>)}</details>}</div>}
 <form class="chat-settings-card schedule-compose" onSubmit={e=>{e.preventDefault();void run(async()=>{const payload={body:body.trim(),topic_id:topic||null};if(when){const date=new Date(when);validateWhen(date);await post(`${path}/scheduled-messages`,{...payload,send_at:date.toISOString()});setNotice("Сообщение запланировано")}else{await post(`${path}/messages`,payload);setNotice("Сообщение отправлено")}setBody("");setWhen("")})}}>
 <h3>Подготовить сообщение</h3><label>Текст<textarea placeholder="О чём хотите написать?" rows={4} maxLength={4000} required disabled={busy} value={body} onInput={e=>setBody(e.currentTarget.value)}/></label>
 <label>Когда отправить<input type="datetime-local" disabled={busy} value={when} onInput={e=>setWhen(e.currentTarget.value)}/></label><small class="muted">Местное время, от 30 секунд до 365 дней вперёд. Оставьте поле пустым, чтобы отправить сейчас.</small>
 <button class="primary" disabled={busy||!body.trim()}>{busy?"Сохраняем…":when?"Запланировать отправку":"Отправить сейчас"}</button></form>
 <section class="chat-settings-card"><div class="chat-section-heading"><h3>Мои отложенные сообщения</h3><button class="ghost" disabled={busy} onClick={()=>scheduled.reload()}>Обновить</button></div>
 {!scheduled.data&&!scheduled.error&&<p class="muted" role="status">Загружаем сообщения…</p>}
 {scheduled.data?.items.length===0&&<div class="chat-empty"><strong>Пока ничего не запланировано</strong><p>Сообщения с выбранным временем появятся здесь.</p></div>}
 {scheduled.data?.items.map(m=><article key={m.id} class="scheduled-item"><p>{m.body}</p><div><span class="schedule-status">{statuses[m.status]??m.status}</span><time dateTime={m.send_at}>{new Date(m.send_at).toLocaleString("ru-RU")}</time></div>{m.error&&<p>Не удалось доставить: проверьте доступ к беседе и теме.</p>}{m.status==="pending"&&(moving===m.id?
   <form onSubmit={e=>{e.preventDefault();void run(async()=>{
      const date=new Date(newTime);validateWhen(date);
      await patch(`${path}/scheduled-messages/${m.id}`,{send_at:date.toISOString()});
      setNotice("Время отправки изменено");setMoving(undefined)
   })}}>
     <label>Перенести на<input type="datetime-local" required disabled={busy} value={newTime} onInput={e=>setNewTime(e.currentTarget.value)}/></label>
     <button class="primary" disabled={busy}>Изменить время</button>
     <button type="button" disabled={busy} onClick={()=>setMoving(undefined)}>Назад</button>
   </form>:<button type="button" disabled={busy} onClick={()=>{
      const date=new Date(m.send_at);
      setNewTime(new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16));
      setMoving(m.id)
   }}>Перенести</button>)}
   {m.status==="pending"&&<button class="ghost" disabled={busy} onClick={()=>run(()=>del(`${path}/scheduled-messages/${m.id}`))}>Отменить отправку</button>}</article>)}</section>
 </section>;
}

export function validateWhen(date:Date){
 const delay=date.getTime()-Date.now();
 if(!Number.isFinite(delay)||delay<30000||delay>365*86400000)throw new ApiError(400,"local_validation","Выберите время от 30 секунд до 365 дней вперёд.");
}

export function ScheduleDraft({id,body,done}:{id:number;body:string;done:(sent:string,date:Date)=>void}){
 const [draft,setDraft]=useState(""),[when,setWhen]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 function close(){if(!busy)setDraft("")}
 async function schedule(e:Event){
   e.preventDefault();
   if(busy)return;
   setBusy(true);setError(null);
   try{
     const date=new Date(when);
     validateWhen(date);
     await post(`/conversations/${id}/scheduled-messages`,{body:draft,send_at:date.toISOString()});
     setDraft("");setWhen("");done(draft,date);
   }catch(e){setError(e)}finally{setBusy(false)}
 }
 return <div>
   <button type="button" class="chip schedule-draft" aria-label="Отложить" title="Отложить" onClick={()=>{setError(null);setDraft(body)}}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg><span>Отложить</span></button>
   {draft&&<ChatDialog title="Отложить сообщение" close={close}>
     <form class="schedule-compose" onSubmit={schedule}>
       <p class="chat-scheduled-preview">{draft}</p>
       <label>Дата и время отправки
         <input type="datetime-local" disabled={busy} value={when} required onInput={e=>setWhen(e.currentTarget.value)}/>
       </label>
       <p class="muted">Местное время, от 30 секунд до 365 дней вперёд. Перенести или отменить отправку можно в меню беседы.</p>
       <ErrorLine error={error}/>
       <button class="primary" disabled={busy||!when}>Запланировать отправку</button>
     </form>
   </ChatDialog>}
 </div>;
}

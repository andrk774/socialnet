import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { Conversation, fullName, get } from "./api.js";
import { Avatar, ErrorLine, useLoad } from "./ui.js";
import { Icon } from "./shellparts.js";
import { on } from "./realtime.js";

const title = (c:Conversation) => c.peer ? fullName(c.peer) : c.title || "Беседа";
function lastMessage(c:Conversation) {
  const m=c.last_message;
  if (!m) return "Начните разговор";
  if (m.deleted_at) return "Сообщение удалено";
  if (m.encrypted) return "Зашифрованное сообщение";
  return m.body || (m.attachments?.length ? "Вложение" : "Сообщение");
}
function ChatAvatar({c,size=42}:{c:Conversation;size?:number}) {
  return c.peer ? <Avatar user={c.peer} size={size}/> : <span class="avatar avatar-letter quick-group" aria-hidden="true">{title(c).slice(0,1)}</span>;
}
interface ConnectedService {id:string;label:string;url:string}
function safeService(s:ConnectedService) {
  try {const u=new URL(s.url);return ["messenger","cloudbox"].includes(s.id)&&u.protocol==="https:"&&!u.username&&!u.password;}catch{return false;}
}
export function QuickChats({path}:{path:string}) {
  const [collapsed,setCollapsed]=useState(false),[open,setOpen]=useState(false),[query,setQuery]=useState("");
  const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),search=useRef<HTMLInputElement>(null);
  const list=useLoad(()=>get<{items:Conversation[]}>("/conversations"),[path]);
  const services=useLoad(()=>open ? get<{services?:ConnectedService[]}>("/auth/providers") : Promise.resolve(null),[open]);
  const events=useLoad(()=>open ? get<{items:{id:number;title:string;place:string;starts_at:string}[]}>("/hikes") : Promise.resolve(null),[open]);
  useEffect(()=>{setOpen(false);setQuery("");},[path]);
  useEffect(()=>{const stops=[on("message",()=>list.reload()),on("message_updated",()=>list.reload())];return()=>stops.forEach(stop=>stop());},[]);
  useEffect(()=>{if(open){dialog.current?.showModal();list.reload();}else dialog.current?.close();},[open]);
  const close=()=>{dialog.current?.close();setOpen(false);trigger.current?.focus();};
  const items=list.data?.items??[];
  const filtered=items.filter(c=>title(c).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const upcoming=(events.data?.items??[]).filter(e=>Date.parse(e.starts_at)>Date.now()).sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)).slice(0,2);
  const connected=(services.data?.services??[]).filter(safeService);
  const unread=items.reduce((sum,c)=>sum+(c.unread||0),0);
  return <aside class="quick-chats" aria-label="Быстрые чаты">
    <button class="quick-chats-toggle" aria-label={collapsed?"Развернуть чаты":"Свернуть чаты"} aria-expanded={!collapsed} onClick={()=>setCollapsed(!collapsed)}>{collapsed?"»":"«"}</button>
    <div class="quick-chats-list">{!collapsed&&items.slice(0,3).map(c=><a key={c.id} href={`/im/${c.id}`} title={title(c)} aria-label={`${title(c)}${c.unread?`, непрочитанных: ${c.unread}`:""}`}><ChatAvatar c={c}/>{c.unread>0&&<span class="quick-chat-badge">{c.unread>99?"99+":c.unread}</span>}</a>)}
      <button ref={trigger} class="quick-chats-launch" title="Чаты" aria-label="Чаты" aria-haspopup="dialog" aria-expanded={open} aria-controls="quick-chats-dialog" onClick={()=>setOpen(!open)}><Icon name="message"/>{unread>0&&<span class="quick-chat-badge">{unread>99?"99+":unread}</span>}</button>
    </div>
    <dialog id="quick-chats-dialog" ref={dialog} class="quick-chat-window" aria-labelledby="quick-chat-title" onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();close();}}} onCancel={e=>{e.preventDefault();close();}} onClose={()=>setOpen(false)} onClick={e=>{if(e.target===e.currentTarget)close();}}>
      <section class="quick-chat-card"><header><h2 id="quick-chat-title">Чаты</h2><button class="icon-btn" aria-label="Найти чат" onClick={()=>search.current?.focus()}><Icon name="search"/></button><a class="icon-btn" href="/search" title="Найти собеседника" aria-label="Найти собеседника"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M14 4H4v16h16V10M12 12L22 2M16 2h6v6"/></svg></a><button class="icon-btn" aria-label="Закрыть чаты" onClick={close}>×</button></header>
        <input ref={search} type="search" placeholder="Поиск чатов" aria-label="Поиск чатов" value={query} onInput={e=>setQuery(e.currentTarget.value)}/>
        <ErrorLine error={list.error}/>{list.error&&<button class="link" onClick={list.reload}>Повторить загрузку</button>}
        {!list.data&&!list.error&&<p role="status">Загрузка чатов…</p>}
        <div class="quick-chat-results">{filtered.map(c=><a key={c.id} class={c.unread?"quick-chat-row unread":"quick-chat-row"} href={`/im/${c.id}`}><ChatAvatar c={c}/><span class="quick-chat-main"><strong>{title(c)}</strong><span class="quick-chat-preview">{lastMessage(c)}</span>{c.unread>0&&<span class="quick-chat-open">Открыть чат <span aria-hidden="true">›</span></span>}</span><span class="quick-chat-meta">{c.last_message&&<time dateTime={c.last_message.created_at}>{new Date(c.last_message.created_at).toLocaleTimeString("ru",{hour:"2-digit",minute:"2-digit"})}</time>}{c.unread>0&&<b aria-label={`Непрочитанных: ${c.unread}`}>{c.unread>99?"99+":c.unread}</b>}</span></a>)}</div>
        {list.data&&!filtered.length&&<p class="quick-chat-empty">{query?"Чаты не найдены. Попробуйте другое имя.":"Пока нет разговоров. Найдите собеседника, чтобы написать первое сообщение."}</p>}
        <a class="quick-chat-all" href="/im">Все сообщения <span aria-hidden="true">→</span></a>
      </section>
      <section class="quick-chat-card quick-events"><h2>Ближайшие события</h2>{upcoming.map(e=><a key={e.id} href={`/events/${e.id}`}><time dateTime={e.starts_at}><strong>{new Date(e.starts_at).getDate()}</strong><span>{new Date(e.starts_at).toLocaleDateString("ru",{month:"short"})}</span></time><span><strong>{e.title}</strong><small>{e.place||"Открыть событие"}</small></span><span aria-hidden="true">›</span></a>)}{!upcoming.length&&<p class="muted">{events.error?"Не удалось загрузить события.":events.data?"Ближайших событий пока нет.":"Загрузка событий…"}</p>}<a class="quick-chat-all" href="/hikes">Все события →</a></section>
      {connected.length>0&&<section class="quick-chat-card quick-mango"><span class="quick-mango-fruit" aria-hidden="true">🥭</span><h2>Ваше пространство Mango</h2><p>Подключённые сервисы</p>{connected.map(s=><a key={s.id} href={s.url} target="_blank" rel="noopener"><Icon name={s.id==="messenger"?"message":"file"}/><span>{s.label}</span><span aria-hidden="true">›</span></a>)}</section>}
    </dialog>
  </aside>;
}

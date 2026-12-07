import { NotificationActions } from "./notificationactions.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { Page, get, post } from "./api.js";
import { Notification, notifText } from "./pages.js";
import { Avatar, Empty, ErrorLine, Loading, Time, UserLink } from "./ui.js";
import { Icon } from "./shellparts.js";
import { usePath } from "./router.js";

export function NotificationMenu({unread,onRead}:{unread:number;onRead:()=>void}) {
  const root=useRef<HTMLDivElement>(null);const trigger=useRef<HTMLButtonElement>(null);const path=usePath();
  const [open,setOpen]=useState(false);const [items,setItems]=useState<Notification[]|null>(null);const [error,setError]=useState<unknown>(null);const [filter,setFilter]=useState("all");const [busy,setBusy]=useState(false);
  useEffect(()=>setOpen(false),[path]);
  useEffect(()=>{if(!open)return;let live=true;setError(null);get<Page<Notification>>("/notifications?limit=50").then(r=>{if(live)setItems(r.items);},e=>{if(live)setError(e);});return()=>{live=false;};},[open,unread]);
  useEffect(()=>{const close=(e:PointerEvent)=>{if(root.current&&!root.current.contains(e.target as Node))setOpen(false);};const esc=(e:KeyboardEvent)=>{if(e.key==="Escape"&&open){setOpen(false);trigger.current?.focus();}};document.addEventListener("pointerdown",close);document.addEventListener("keydown",esc);return()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("keydown",esc);};},[open]);
  async function read(){if(!items||busy)return;const ids=items.filter(n=>!n.read).map(n=>n.id);if(!ids.length)return;setBusy(true);try{await post("/notifications/read",{ids});setItems(items.map(n=>({...n,read:true})));onRead();}catch(e){setError(e);}finally{setBusy(false);}}
  const visible=(items??[]).filter(n=>filter==="all"||filter==="social"&&["like","comment","reply","mention","friend_request","friend_accept"].includes(n.type)||filter==="other"&&!["like","comment","reply","mention","friend_request","friend_accept"].includes(n.type));
  const href=(n:Notification)=>n.ticket_id?(n.ticket_staff?`/admin?tab=tickets&ticket=${n.ticket_id}`:`/support?ticket=${n.ticket_id}`):n.conversation_id?`/im/${n.conversation_id}`:n.post_id?`/p/${n.post_id}`:n.event_id?`/events/${n.event_id}`:n.ride_id?`/rides#ride-${n.ride_id}`:n.type==="video_ready"?"/videos":n.actor?`/u/${n.actor.username}`:"/notifications";
  return <div class="notification-menu" ref={root}><button ref={trigger} class="header-action" aria-label="Открыть уведомления" aria-expanded={open} aria-controls="notification-popover" onClick={()=>setOpen(!open)}><Icon name="bell"/>{unread>0&&<span class="badge">{unread}</span>}</button>
    {open&&<section class="notification-popover" id="notification-popover" aria-label="Панель уведомлений">
      <header><div><strong>Уведомления</strong><small>Ваш профиль и события</small></div><a class="notification-settings" href="/settings?tab=notifications"><Icon name="settings"/><span>Настройки</span></a></header>
      <div class="notification-filters"><label>Источники <select aria-label="Источники уведомлений" value={filter} onChange={e=>setFilter(e.currentTarget.value)}><option value="all">Все события</option><option value="social">Общение</option><option value="other">Другие источники</option></select></label><button class="link" disabled={busy||!items?.some(n=>!n.read)} onClick={read}>{busy?"Сохранение…":"Прочитать все"}</button></div>
      <div class="notification-scroll"><ErrorLine error={error}/>{!items&&!error?<Loading/>:visible.length===0?<Empty>Нет уведомлений по выбранному фильтру.</Empty>:[false,true].map(read=>visible.some(n=>n.read===read)&&<section key={String(read)} aria-label={read?"Просмотренные":"Новые"}>
        <h2>{read?"Просмотренные":"Новые"}</h2><ul>{visible.filter(n=>n.read===read).map(n=><li key={n.id} class={n.read?"":"unread"}>
          {n.actor?<Avatar user={n.actor} size={44}/>:<span class="notification-system"><Icon name="bell"/></span>}
          <div><div class="notification-title">{n.actor?<UserLink user={n.actor}/>:<strong>SocialNet</strong>}<Time iso={n.created_at}/></div><p class="notification-event">{notifText[n.type]??"Новое событие"}</p>{n.body&&<p class="admin-notification-body">{n.body}</p>}<a class="notification-cta" href={href(n)}>{n.ticket_id?"Открыть обращение":n.conversation_id?"Открыть сообщение":n.post_id?"Открыть запись":n.event_id?"К мероприятию":n.ride_id?"К поездке":n.type==="video_ready"?"Смотреть видео":n.actor?"Открыть профиль":"Подробнее"}<span aria-hidden="true"> →</span></a></div>
          <NotificationActions id={n.id} onChanged={()=>{void get<Page<Notification>>("/notifications?limit=50").then(r=>setItems(r.items),setError);onRead()}}/>{!n.read&&<span class="notification-dot" aria-label="Не прочитано"/>}
        </li>)}</ul>
      </section>)}</div><footer><a href="/notifications" onClick={()=>setOpen(false)}>Показать все уведомления <span aria-hidden="true">→</span></a></footer>
    </section>}
  </div>;
}

import { h, ComponentChildren } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";

export class VideoFailure extends Error {
  constructor(public retry:()=>void){super("Не удалось загрузить видео. Выберите другое качество или повторите позже.")}
}

const screens = {
  404: ["404", "PAGE_NOT_FOUND", "Страница не найдена", "Проверьте адрес или найдите нужную страницу через поиск.", "search"],
  403: ["403", "ACCESS_DENIED", "Доступ ограничен", "Посмотреть этот раздел могут только пользователи с разрешением.", "help"],
  500: ["500", "SERVER_ERROR", "Не удалось загрузить страницу", "На сервере произошла ошибка. Попробуйте ещё раз чуть позже.", "retry"],
  503: ["503", "UNAVAILABLE", "Сервис временно недоступен", "Подождите немного и повторите попытку.", "retry"],
  offline: ["Wi-Fi", "OFFLINE", "Нет подключения к сети", "Проверьте соединение. Сохранённые материалы доступны без интернета.", "offline"],
  post: ["404", "POST_MISSING", "Запись недоступна", "Возможно, автор удалил запись или изменил настройки доступа.", "search"],
  music: ["♪", "TRACK_MISSING", "Трек недоступен", "Попробуйте включить трек снова или выберите другую композицию.", "retry"],
  video: ["▶", "VIDEO_MISSING", "Видео недоступно", "Проверьте подключение или выберите другое видео.", "retry"],
} as const;
export type ScreenKind = keyof typeof screens;
type Resource = "music" | "video" | "post";
export function screenFor(status: number, online: boolean, resource?: Resource): ScreenKind | null {
  if (status === 403) return 403;
  if (status === 404 || status === 410) return resource ?? 404;
  if (!online && !status) return "offline";
  if (status === 503 || status === 502 || status === 504) return 503;
  return status >= 500 ? 500 : null;
}

export function MangoStatus({kind,retry,compact=false,detail}:{kind:ScreenKind;retry?:()=>void;compact?:boolean;detail?:string}) {
  const [number,code,title,description,action] = screens[kind];
  const again = retry ?? (()=>location.reload());
  const target = action==="search"?"/search":action==="help"?"/help":action==="offline"?"/offline":"/";
  return <section class={"mango-status"+(compact?" mango-compact":"")} data-kind={kind} role="alert">
    {!compact && <div class="mango-scene" aria-hidden="true">
      <div class="mango-number" data-number={number}><span>● {action==="offline"?"БЕЗ СЕТИ":"СИСТЕМНОЕ СООБЩЕНИЕ"}</span><b>{number}</b></div>
      <div class="mango-console" dir="ltr">
        <div><i/><i/><i/><small>›_ SOCIALNET</small></div>
        <code><em>const</em> status = <strong>"{code}"</strong>;<br/><em>const</em> next = <mark>"{action}()"</mark>;</code>
        <img width="96" height="96" src="/static/link-bengal.webp" alt=""/>
      </div>
    </div>}
    {compact && <img width="52" height="52" src="/static/link-bengal.webp" alt=""/>}
    <h2>{title}</h2><p>{detail || description}</p>
    <div class="mango-actions">
      {action==="retry"||action==="offline"?<button type="button" onClick={again}>Повторить</button>:<a href="/">В ленту</a>}
      {!compact&&<a href={target}>{action==="offline"?"Открыть сохранённое":action==="help"?"Помощь":action==="search"?"Поиск":"В ленту"}</a>}
    </div>
  </section>;
}

export function MangoDock({children}:{children:ComponentChildren}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const show = () => dialog.current?.showModal();
  useEffect(()=>{
    const key = (e:KeyboardEvent)=>{
      if (!(e.ctrlKey||e.metaKey) || e.code!=="KeyK" || e.defaultPrevented || e.altKey || e.shiftKey ||
          document.querySelector("dialog[open]") || (e.target as HTMLElement)?.closest?.("input,textarea,[contenteditable=true]")) return;
      e.preventDefault(); show();
    };
    document.addEventListener("keydown",key);
    return ()=>document.removeEventListener("keydown",key);
  },[]);
  return <div class="mango-launch">
    <dialog class="mango-dock" ref={dialog} aria-label="Быстрый доступ" onClick={e=>{
      if (e.target===dialog.current || (e.target as Element).closest("a")) dialog.current?.close();
    }}>
      <div><header><strong>Быстрый доступ</strong><button type="button" aria-label="Закрыть" onClick={()=>dialog.current?.close()}>×</button></header>
      <nav>{children}</nav></div>
    </dialog>
  </div>;
}

export function MangoToast({count}:{count:number}) {
  const [shown,setShown]=useState(false);
  useEffect(()=>{
    if (!count) return;
    setShown(true);
    const timer = setTimeout(()=>setShown(false),5300);
    return ()=>clearTimeout(timer);
  },[count]);
  return shown ? <div role="status" class="mango-toast" key={count}>
    <a href="/notifications" onClick={()=>setShown(false)}>Новое уведомление <span>Открыть →</span></a>
    <button type="button" aria-label="Скрыть уведомление" onClick={()=>setShown(false)}>×</button>
  </div>:null;
}

export function reorder<T>(rows:T[],from:number,to:number,current:number) {
  if(from===to || from<0 || to<0 || from>=rows.length || to>=rows.length) return {rows,current};
  const list=rows.slice();
  list.splice(to,0,...list.splice(from,1));
  if(current===from) current=to;
  else if(from<current && current<=to) current--;
  else if(from>current && current>=to) current++;
  return {rows:list,current};
}

// Capture only the handle so normal scrolling still works everywhere else in the list.
export function QueueGrip({index,move}:{index:number;move:(index:number,delta:number)=>void}) {
  const drag=useRef<{id:number;row:HTMLElement;over:HTMLElement|null}|null>(null);
  function end(commit:boolean) {
    const d=drag.current;
    if(!d)return;
    drag.current=null;
    d.row.classList.remove("mango-moving");
    d.over?.classList.remove("mango-target");
    if(commit && d.over && d.over.parentElement===d.row.parentElement && d.over!==d.row)
      move(index,Number(d.over.dataset.position)-index);
  }
  useEffect(()=>()=>end(false),[index]);
  return <span class="mango-grip" title="Перетащите трек" aria-hidden="true"
    onPointerDown={e=>{
      const row=e.currentTarget.closest<HTMLElement>("article");
      if(!e.isPrimary||e.button!==0||!row)return;
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current={id:e.pointerId,row,over:null};
      row.classList.add("mango-moving");
    }}
    onPointerMove={e=>{
      const d=drag.current;
      if(!d||d.id!==e.pointerId)return;
      const over=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("article[data-position]");
      d.over?.classList.remove("mango-target");
      d.over=over && over.parentElement===d.row.parentElement ? over : null;
      d.over?.classList.add("mango-target");
      if(d.over)d.over.scrollIntoView({block:"nearest"});
    }}
    onLostPointerCapture={()=>end(false)} onPointerCancel={()=>end(false)} onPointerUp={()=>end(true)}>⠿</span>;
}

export function animateRemoval(button:HTMLElement,remove:()=>void) {
  const item=button.closest("article");
  if(item && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const ghost=item.cloneNode(true) as HTMLElement;
    const rect=item.getBoundingClientRect();
    ghost.inert=true;
    ghost.setAttribute("aria-hidden","true");
    ghost.className="mango-removed";
    Object.assign(ghost.style,{position:"fixed",top:rect.top+"px",left:rect.left+"px",width:rect.width+"px",height:rect.height+"px"});
    (item.closest("dialog")??document.body).append(ghost);
    setTimeout(()=>ghost.remove(),260);
  }
  remove();
}

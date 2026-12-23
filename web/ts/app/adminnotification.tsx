import {translate as t} from "./i18n.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { UserCard, fullName, post, get } from "./api.js";
import { Avatar, ErrorLine } from "./ui.js";
import { Icon } from "./shellparts.js";

interface Batch {send_email:boolean;email_queued:number;request_id:string;total:number;processed:number;skipped:number;status:string}
export function AdminNotificationDialog({ users, selection, onClose, onSent }: {
  users: UserCard[]; selection:{user_ids:number[];all:boolean;total:number;scope?:{cities:string[];filter:string;q:string}}; onClose: () => void; onSent: (id:string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const sending = useRef(false);
  const request = useRef<{ payload: string; id: string } | null>(null);
  const [sendEmail,setSendEmail]=useState(false);
  const [kind, setKind] = useState("service");
  const [body, setBody] = useState("");
  const [title, setTitle] = useState("");
  const [period, setPeriod] = useState("");
  const message = [title.trim(), period.trim(), body.trim()].filter(Boolean).join("\n\n");
  const size = Array.from(message).length;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const sender = kind === "team" ? "Команда SocialNet" : "Сервис SocialNet";
  useLayoutEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); previous?.focus(); };
  }, []);
  function trapFocus(e: KeyboardEvent) {
    if (e.key !== "Tab") return;
    const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), select:not(:disabled), textarea:not(:disabled), input:not(:disabled), a[href], [tabindex="0"]'
    ) ?? []).filter(el => el.getClientRects().length > 0);
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (!first) { e.preventDefault(); dialog.current?.focus(); return; }
    if (e.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  }
  async function send(e: Event) {
    e.preventDefault();
    if (sending.current || !body.trim() || size > 4000) return;
    sending.current = true; setBusy(true); setError(null);
    try {
      const payload = JSON.stringify({ kind, send_email:sendEmail, body: message, ...selection });
      if (request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
      const batch=await post<Batch>("/admin/notifications", { kind, send_email:sendEmail, body: message, user_ids:selection.user_ids, all:selection.all, scope:selection.scope, request_id: request.current.id });
      onSent(batch.request_id);
    } catch (e) { setError(e); }
    finally { sending.current = false; setBusy(false); }
  }
  return <dialog ref={dialog} class="admin-edit-dialog admin-notify-dialog" aria-labelledby="admin-notify-title" onKeyDown={trapFocus} onCancel={e => { e.preventDefault(); if (!sending.current) onClose(); }}>
    <form onSubmit={send}>
      <header><div><span class="admin-eyebrow">От команды пользователям</span><h2 id="admin-notify-title">Отправить уведомление</h2></div><button type="button" class="icon-btn" aria-label="Закрыть уведомление" disabled={busy} onClick={onClose}>×</button></header>
      <div class="admin-notify-content">
        <div class="admin-notify-recipient">{users.length===1&&!selection.all?<Avatar user={users[0]} size={48}/>:<Icon name="bell"/>}<div><small>Получатели · {selection.total}</small><strong>{selection.scope?"По выбранным городам":selection.all?"Все доступные пользователи":selection.total===1&&users[0]?fullName(users[0]):`Выбранные пользователи (${selection.total})`}</strong><span class="muted">{selection.scope?[selection.scope.cities.map(v=>v||"Город не указан или скрыт").join(", "),selection.scope.q&&"Поиск «"+selection.scope.q+"»",selection.scope.filter==="staff"?"Модераторы и админы":selection.scope.filter==="unverified"?"Почта не подтверждена":""].filter(Boolean).join(" · "):selection.all?"Весь сайт, включая другие страницы":users.slice(0,4).map(u=>`@${u.username}`).join(", ")}</span></div></div>
        <label>Тип уведомления<select aria-label="Тип уведомления" value={kind} disabled={busy} onChange={e => setKind(e.currentTarget.value)}><option value="service">Служебное уведомление</option><option value="team">Личное от команды SocialNet</option></select></label>
        <details class="announcement-builder">
          <summary>Конструктор объявления</summary>
          <div class="row">
            {["Плановые работы", "Обновление SocialNet", "Работа сервиса восстановлена"].map(text =>
              <button type="button" key={text} class="ghost" disabled={busy} onClick={() => setTitle(text)}>{text}</button>)}
          </div>
          <label>Заголовок<input disabled={busy} maxLength={120} value={title} onInput={e => setTitle(e.currentTarget.value)}/></label>
          <label>Сроки и часовой пояс<input disabled={busy} maxLength={120} placeholder="Например, 15 января, 02:00–03:00 МСК"
            value={period} onInput={e => setPeriod(e.currentTarget.value)}/></label>
          <small class="muted">Эти строки добавятся к тексту. Отправка начинается сразу после нажатия кнопки.</small>
        </details>
        <label>Текст уведомления<textarea rows={6} maxLength={4000} required disabled={busy} value={body} placeholder="Напишите сообщение пользователю…" onInput={e => setBody(e.currentTarget.value)} aria-describedby="admin-notify-help"/></label>
        <div class="admin-notify-counter">{size} / 4000</div>
        <label class="row"><input type="checkbox" checked={sendEmail} disabled={busy} onChange={e=>setSendEmail(e.currentTarget.checked)} aria-describedby="admin-email-help"/>{t("notice.email")}</label>
        <small class="muted" id="admin-email-help">{t("notice.emailHint")}</small>
        <div class="admin-notify-preview"><Icon name="bell"/><div><strong>{sender}</strong><p class="admin-notification-body">{message || "Здесь появится текст уведомления"}</p></div></div>
        <p class="muted" id="admin-notify-help">Текст появится в уведомлениях и в диалоге с отправителем на сайте и Android. Push придёт, если пользователь разрешил уведомления.</p>
        <ErrorLine error={error}/>
        {error != null && <p class="muted">Отправка не подтверждена. Повторите с тем же текстом — повторный запрос не создаст копию.</p>}
      </div>
      <footer><button type="button" class="ghost" disabled={busy} onClick={onClose}>Отмена</button><button class="primary" disabled={busy || !body.trim() || size > 4000}>{busy ? "Отправляю…" : `Отправить (${selection.total})`}</button></footer>
    </form>
  </dialog>;
}

export function AdminNotificationProgress({requestId,onDismiss}:{requestId:string;onDismiss:()=>void}){
 const [batch,setBatch]=useState<Batch|null>(null);const [error,setError]=useState<unknown>(null);
 useEffect(()=>{let live=true;let timer:ReturnType<typeof setTimeout>;
  async function poll(){try{const b=await get<Batch>(`/admin/notifications/${requestId}`);if(!live)return;setBatch(b);setError(null);if(b.status!=="queued")return;}catch(e){if(live)setError(e);}if(live)timer=setTimeout(poll,2000);}
  void poll();return()=>{live=false;clearTimeout(timer);};
 },[requestId]);
 return <section class="admin-batch-progress" aria-label="Рассылка уведомлений"><strong>{batch?.status==="completed"?"Рассылка завершена":batch?.status==="cancelled"?"Рассылка остановлена: права отправителя изменились":"Отправка уведомлений"}</strong><p role="status">{batch?`Сохранено в уведомлениях и сообщениях: ${batch.processed-batch.skipped} из ${batch.total}. Пропущено недоступных аккаунтов: ${batch.skipped}.`:"Загрузка состояния…"}</p>{batch?.send_email&&<p>{t("notice.emailStatus",{count:batch.email_queued})}</p>}{batch&&<progress value={batch.processed} max={batch.total}/>}<p class="muted">Рассылка продолжится на сервере после закрытия страницы. Получение push зависит от настроек устройства.</p><ErrorLine error={error}/>{batch?.status!=="queued"&&batch&&<button class="ghost" onClick={onDismiss}>Закрыть результат</button>}</section>;
}

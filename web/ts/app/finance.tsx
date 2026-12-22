import { Fragment, h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { coins, rubles } from "./coins.js";
import { ErrorLine, Loading } from "./ui.js";

interface Order {
  id: string;
  provider_id: string;
  user_id: number;
  username: string;
  amount_kopecks: number;
  refunded_kopecks: number;
  coins: number;
  status: string;
  created_at: string;
  receipt: string;
  refund_state: string;
}
interface Point { period: string; gross: number; refunds: number; count: number }
interface Entry { payment_id: string; kind: string; status: string; observed_at: string }
interface Report { orders: Order[]; total: number; series: Point[]; events: Entry[]; can_refund: boolean }
interface Filters { q: string; status: string; page: number }

const endpoint = "/admin/finance";
const periods = [[1, "Сутки"], [7, "7 дней"], [30, "30 дней"], [365, "12 месяцев"]] as const;
const paymentStates: Record<string, string> = {
  created: "Создан", pending: "Ожидает оплаты", succeeded: "Оплачен", canceled: "Отменён",
  error: "Ошибка оплаты", partially_refunded: "Частичный возврат", refunded: "Возвращён полностью",
};
const eventStates: Record<string, string> = {
  pending: "В обработке", submitting: "Отправляется", succeeded: "Успешно", canceled: "Отменено",
  error: "Ошибка", mismatch: "Расхождение", unavailable: "Нет данных",
};
const kinds: Record<string, string> = { payment: "Платёж", receipt: "Чек", refund: "Возврат" };
const moscow = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Moscow", year: "numeric", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
});
const initialFilters: Filters = { q: "", status: "", page: 1 };
const number = (n: number) => n.toLocaleString("ru-RU");
const stamp = (date: string) => <time dateTime={date}>{moscow.format(new Date(date))}</time>;

function State({ value, payment = false }: { value: string; payment?: boolean }) {
  const tone = value === "succeeded" ? "good" : ["error", "mismatch"].includes(value) ? "bad" :
    ["pending", "submitting"].includes(value) ? "wait" : "neutral";
  return <span class={"fin-state fin-" + tone}>{(payment ? paymentStates : eventStates)[value] || value || "—"}</span>;
}

function periodLabel(period: string) {
  const [date, hour] = period.split(" ");
  const [year, month, day] = date.split("-");
  return month ? (day ? day + "." : "") + month + "." + year + (hour ? " " + hour : "") : period;
}

function Revenue({ points, days }: { points: Point[]; days: number }) {
  const [selection, select] = useState<number | null>(null);
  const sum = points.reduce((s, p) => ({
    count: s.count + p.count, gross: s.gross + p.gross, refunds: s.refunds + p.refunds,
  }), {count: 0, gross: 0, refunds: 0});
  const peak = Math.max(1, ...points.map(p => Math.max(p.gross, p.refunds)));
  const index = selection === null || !points[selection] ? points.length - 1 : selection;
  const focus = points[index];
  const measures = [
    ["После возвратов", rubles(sum.gross - sum.refunds)], ["Поступления", rubles(sum.gross)],
    ["Возвраты", rubles(sum.refunds)], ["Платежи", number(sum.count)],
  ];
  const unit = days === 1 ? "часам" : days === 365 ? "месяцам" : "дням";
  return <section class="fin-revenue" aria-label="Итоги за период">
    <dl class="fin-measures">
      {measures.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
    <div class="fin-row">
      <h3>Динамика по {unit}</h3>
      <div class="fin-legend"><span>Поступления</span><span>Возвраты</span></div>
    </div>
    {focus && (sum.count || sum.gross || sum.refunds) ? <>
      <div class="fin-chart" role="group" aria-label="Выберите период, чтобы увидеть суммы. Для переключения используйте стрелки.">
        {points.map((p, i) => {
          const title = periodLabel(p.period) + " · Поступления " + rubles(p.gross) + " · Возвраты " + rubles(p.refunds) + " · Платежей " + number(p.count);
          return <button type="button" class="fin-bar" key={p.period} aria-label={title} title={title}
            aria-pressed={i === index} tabIndex={i === index ? 0 : -1}
            onClick={() => select(i)} onFocus={() => select(i)}
            onKeyDown={e => {
              const offset = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
              if (!offset && e.key !== "Home" && e.key !== "End") return;
              e.preventDefault();
              const next = e.key === "Home" ? 0 : e.key === "End" ? points.length - 1 : (i + offset + points.length) % points.length;
              e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(".fin-bar")[next]?.focus();
            }}>
            <span style={{height: (p.gross / peak * 100) + "%"}} />
            <span style={{height: (p.refunds / peak * 100) + "%"}} />
          </button>;
        })}
      </div>
      <div class="fin-row fin-axis"><span>{periodLabel(points[0].period)}</span>{points.length > 1 && <span>{periodLabel(points[points.length - 1].period)}</span>}</div>
      <div class="fin-readout" role="status">
        <button type="button" class="ghost fin-screen" aria-label="Предыдущая точка графика" disabled={index === 0} onClick={() => select(index - 1)}>←</button>
        <button type="button" class="ghost fin-screen" aria-label="Следующая точка графика" disabled={index === points.length - 1} onClick={() => select(index + 1)}>→</button>
        <strong>{periodLabel(focus.period)}</strong>
        <span>Поступления {rubles(focus.gross)}</span>
        <span>Возвраты {rubles(focus.refunds)}</span>
        <span>Платежей {number(focus.count)}</span>
      </div>
    </> : <p>За этот период данных нет.</p>}
    <p class="muted">Поступления и возвраты в рублях по дате операции. Время московское. Фильтры заказов не меняют итоги и график.</p>
  </section>;
}

const remainder = (order: Order) => order.amount_kopecks - order.refunded_kopecks;
function refundable(order: Order) {
  return (order.status === "succeeded" || order.status === "partially_refunded") &&
    order.refund_state !== "pending" && order.refund_state !== "submitting" &&
    Number.isSafeInteger(remainder(order)) && remainder(order) > 0 && order.refunded_kopecks >= 0;
}

function RefundDialog({ order, busy, close, submit }: {
  order: Order; busy: boolean; close: () => void; submit: (confirmID: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const [review, setReview] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const exact = typed === order.id && typed.length > 0;
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => { if (review) cancel.current?.focus(); }, [review]);
  return <dialog class="fin-dialog" ref={dialog} aria-labelledby="fin-refund-title"
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}>
    <p class="muted">Возврат · Шаг {review ? 2 : 1} из 2</p>
    <h3 id="fin-refund-title">{review ? "Подтвердите возврат" : "Проверьте заказ и сумму"}</h3>
    <p>Покупатель @{order.username} · {stamp(order.created_at)}</p>
    <p>Номер заказа <strong class="fin-id">{order.id}</strong></p>
    <p>Оплачено {rubles(order.amount_kopecks)} · Уже возвращено {rubles(order.refunded_kopecks)}</p>
    <p class="fin-warning">К возврату весь остаток <strong>{rubles(remainder(order))}</strong>. После подтверждения возврата монеты спишутся с баланса покупателя. При нехватке монет возникнет долг.</p>
    {!review ? <>
      <label>Введите полный номер заказа<input autoComplete="off" spellcheck={false} value={typed} onInput={e => setTyped(e.currentTarget.value)} /></label>
      {typed && !exact && <p class="muted">Номер должен совпадать полностью, включая регистр.</p>}
    </> : <p>Запрос на возврат уйдёт в ЮKassa. Отменить его здесь будет нельзя.</p>}
    <div class="fin-actions">
      <button type="button" class="ghost" ref={cancel} onClick={close} disabled={busy}>Отмена</button>
      {review ?
        <button key="send" type="button" class="fin-danger" disabled={!exact || busy} onClick={() => submit(typed)}>
          {busy ? "Отправляем…" : "Вернуть " + rubles(remainder(order))}
        </button> :
        <button key="review" type="button" class="primary" disabled={!exact} onClick={() => setReview(true)}>Подтвердить сумму</button>}
    </div>
  </dialog>;
}

function Journal({ events, find }: { events: Entry[]; find: (id: string) => void }) {
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("");
  const [q, setQ] = useState("");
  const filtered = events.filter(e => (!kind || kind === e.kind) && (!status || status === e.status) &&
    e.payment_id.toLowerCase().includes(q.trim().toLowerCase()));
  return <section aria-label="Журнал событий">
    <h3>Журнал платежей, чеков и возвратов</h3>
    <p class="muted">До 100 последних событий за выбранный период. Указано время проверки. Фильтры заказов здесь не действуют.</p>
    <div class="fin-filters fin-screen">
      <label>Номер заказа<input placeholder="Найти в журнале" type="search" value={q} onInput={e => setQ(e.currentTarget.value)}/></label>
      <label>Событие<select aria-label="Событие" value={kind} onChange={e => setKind(e.currentTarget.value)}>
        <option value="">Все события</option>{Object.entries(kinds).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></label>
      <label>Статус события<select aria-label="Статус события" value={status} onChange={e => setStatus(e.currentTarget.value)}>
        <option value="">Все статусы</option>{Object.entries(eventStates).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></label>
    </div>
    <p class="muted" role="status">Показано {filtered.length} из {events.length} · {kinds[kind] || "Все события"} · {eventStates[status] || "Все статусы"} {q && " · " + q}</p>
    {!filtered.length && <p>Нет событий по заданным условиям.</p>}
    <ol class="fin-list">
      {filtered.map((event, i) => <li key={i} class="fin-entry">
        {stamp(event.observed_at)}
        <strong>{kinds[event.kind] || event.kind}</strong>
        <State value={event.status}/>
        <button type="button" class="link fin-id" title="Найти заказ" onClick={() => find(event.payment_id)}>{event.payment_id}</button>
      </li>)}
    </ol>
  </section>;
}

function downloadWorkbook(encoded: string, days: number) {
  const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], {type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}));
  const link = document.createElement("a");
  link.href = url;
  link.download = `socialnet-finance-${days}d-${new Date().toISOString().slice(0, 10)}.xlsx`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function reportURL(days: number, filters: Filters, exportFile = false) {
  const params = new URLSearchParams({
    days: String(days), q: filters.q, status: filters.status, page: exportFile ? "1" : String(filters.page),
  });
  if (exportFile) params.set("export", "xlsx");
  return endpoint + "?" + params;
}

function OrderList({ report, filters, busy, held, select, check, refund }: {
  report: Report; filters: Filters; busy: string; held: Set<string>;
  select: (next: Filters) => void; check: (item: Order) => void; refund: (item: Order) => void;
}) {
  const [draft, setDraft] = useState(filters.q);
  const pages = Math.max(1, Math.ceil(report.total / 25));
  const active = !!(filters.q || filters.status);
  return <section aria-label="Заказы">
    <div class="fin-row"><h3>Заказы</h3><span class="muted" role="status">Найдено {number(report.total)}</span></div>
    <form class="fin-filters fin-screen" onSubmit={e => {
      e.preventDefault();
      select({q: draft.trim(), status: filters.status, page: 1});
    }}>
      <label>Поиск заказов<input type="search" placeholder="Заказ, платёж или пользователь" title="Номер заказа, ID платежа ЮKassa, логин или ID пользователя" value={draft}
        maxLength={100} onInput={e => setDraft(e.currentTarget.value)} disabled={!!busy} /></label>
      <label>Статус заказа<select value={filters.status} disabled={!!busy}
        onChange={e => select({q: draft.trim(), status: e.currentTarget.value, page: 1})}>
        <option value="">Все статусы</option>
        {Object.entries(paymentStates).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></label>
      <button type="submit" class="primary" disabled={!!busy}>Найти</button>
      {(active || draft) && <button type="button" class="ghost" disabled={!!busy} onClick={() => { setDraft(""); select(initialFilters); }}>Сбросить</button>}
    </form>
    <p class="muted">По дате создания · Страница {filters.page} из {pages} · {paymentStates[filters.status] || "Все статусы"}
      {filters.q && " · Поиск «" + filters.q + "»"}
    </p>
    {!report.orders.length && <p>Заказов по заданным условиям нет. Попробуйте увеличить период поиска.</p>}
    <ol class="fin-list">
      {report.orders.map(item => <li key={item.id} class="fin-order">
        <div class="fin-order-main">
          <strong>@{item.username} · ID {item.user_id}</strong>
          {stamp(item.created_at)}
          <span>Заказ <span class="fin-id">{item.id}</span></span>
          {item.provider_id && <span>ЮKassa <span class="fin-id">{item.provider_id}</span></span>}
        </div>
        <div class="fin-money">
          <strong>{rubles(item.amount_kopecks)}</strong>
          <span>{coins(item.coins)}</span>
          {item.refunded_kopecks > 0 && <span>Возвращено {rubles(item.refunded_kopecks)}</span>}
        </div>
        <div class="fin-statuses">
          <State value={item.status} payment />
          <span>Чек <State value={item.receipt} /></span>
          {item.refund_state && <span>Возврат <State value={item.refund_state} /></span>}
        </div>
        <div class="fin-actions fin-screen">
          <button type="button" class="ghost" disabled={!!busy} onClick={() => check(item)}>
            {busy === "sync:" + item.id ? "Проверяем…" : "Проверить статус"}
          </button>
          {report.can_refund && refundable(item) && !held.has(item.id) &&
            <button type="button" class="ghost danger" disabled={!!busy} onClick={() => refund(item)}>Оформить возврат</button>}
          {held.has(item.id) && refundable(item) && <span class="muted">Перед повторным запросом проверьте статус.</span>}
        </div>
      </li>)}
    </ol>
    {pages > 1 && <nav class="fin-row fin-screen" aria-label="Страницы заказов">
      <button type="button" class="ghost" disabled={filters.page <= 1 || !!busy} onClick={() => select({...filters, page: filters.page - 1})}>← Назад</button>
      <span>{filters.page} / {pages}</span>
      <button type="button" class="ghost" disabled={filters.page >= pages || !!busy} onClick={() => select({...filters, page: filters.page + 1})}>Далее →</button>
    </nav>}
  </section>;
}

export function FinanceTab() {
  const [days, setDays] = useState(30);
  const [filters, setFilters] = useState(initialFilters);
  const [journal, setJournal] = useState(false);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{key: string; data?: Report; error?: unknown}>();
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [order, setOrder] = useState<Order | null>(null);
  const [held, setHeld] = useState(new Set<string>());
  const lock = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  const scroll = useRef(false);
  const url = reportURL(days, filters);
  const key = url + "#" + revision;
  const ready = result?.key === key;
  const report = ready ? result.data : undefined;

  useEffect(() => {
    const controller = new AbortController();
    get<Report>(url, controller.signal).then(data => {
      if (!controller.signal.aborted) {
        const last = Math.max(1, Math.ceil(data.total / 25));
        if (filters.page > last) {
          setFilters({...filters, page: last});
          return;
        }
        setResult({key, data: {...data, orders: data.orders || [], series: data.series || [], events: data.events || []}});
      }
    }, reason => { if (!controller.signal.aborted) setResult({key, error: reason}); });
    return () => controller.abort();
  }, [key]);
  useEffect(() => {
    if (ready && scroll.current) {
      scroll.current = false;
      list.current?.scrollIntoView({block: "start"});
    }
  }, [ready, key]);

  function resetFeedback() { setNote(""); setError(null); }
  function update(filters: Filters) {
    resetFeedback();
    setJournal(false);
    setFilters(filters);
    scroll.current = true;
    setRevision(n => n + 1);
  }
  async function exportFile() {
    if (lock.current || !report) return;
    lock.current = true;
    setBusy("xlsx");
    resetFeedback();
    try {
      const {xlsx} = await get<{xlsx: string}>(reportURL(days, filters, true));
      downloadWorkbook(xlsx, days);
      setNote("Отчёт XLSX подготовлен.");
    } catch (e) { setError(e); }
    finally { lock.current = false; setBusy(""); }
  }
  const pendingOrders = (report?.orders || []).filter(item => item.status === "pending" && item.provider_id);
  async function comparePending() {
    if (lock.current || !pendingOrders.length) return;
    lock.current = true;
    setBusy("compare");
    resetFeedback();
    try {
      const ids = pendingOrders.slice(0, 10).map(item => item.id);
      const counts = await post<Record<string, number>>(endpoint + "/compare", { ids });
      setNote(`Сверено с ЮKassa на этой странице · ${ids.length}. Оплачено · ${counts.paid}. Ожидают · ${counts.pending}. Отменено · ${counts.canceled}. Расхождения · ${counts.mismatch}. Уже изменены · ${counts.changed}. Нет ответа · ${counts.unknown}. Балансы не менялись.`);
    } catch (e) {
      setError(e);
    } finally {
      lock.current = false;
      setBusy("");
    }
  }
  async function change(item: Order, action: "sync" | "refund", confirmID = "") {
    if (lock.current || !report) return;
    const refund = action === "refund";
    if (refund && (!report.can_refund || held.has(item.id) || item !== order || !refundable(item) || confirmID !== item.id)) return;
    lock.current = true;
    setBusy(action + ":" + item.id);
    resetFeedback();
    if (refund) setHeld(prev => new Set(prev).add(item.id));
    try {
      await post(endpoint + "/" + encodeURIComponent(item.id) + "/" + action,
        refund ? {amount_kopecks: remainder(item), confirm_id: confirmID} : {});
      if (!refund) setHeld(prev => { const copy = new Set(prev); copy.delete(item.id); return copy; });
      setNote((refund ? "Запрос на возврат принят. Проверьте результат в журнале. " : "Статус проверен. ") + "Заказ " + item.id);
      scroll.current = true;
      setRevision(n => n + 1);
    } catch (e) {
      setError(e);
      if (refund) setNote("Статус возврата не подтверждён. Проверьте заказ " + item.id + " перед повторной отправкой.");
      list.current?.scrollIntoView({block: "start"});
    } finally {
      setOrder(null);
      setBusy("");
      lock.current = false;
    }
  }

  return <div class="sn-finance" aria-busy={!ready || !!busy}>
    <header class="fin-row">
      <div><h2>Финансы</h2><span class="muted">Продажи монет SocialNet · {periods.find(([n]) => n === days)?.[1]}</span></div>
      <div class="fin-actions fin-screen">
        <label><span class="sr-only">Период отчёта</span>
          <select value={days} disabled={!!busy} onChange={e => {
            resetFeedback();
            setDays(+e.currentTarget.value);
            setFilters({...filters, page: 1});
          }}>
            {periods.map(([n, label]) => <option value={n} key={n}>{label}</option>)}
          </select>
        </label>
        <button type="button" class="ghost" disabled={!ready || !!busy} onClick={() => { resetFeedback(); setRevision(n => n + 1); }}>Обновить</button>
        {pendingOrders.length > 0 && <button type="button" class="ghost" disabled={!!busy} onClick={comparePending}
          title="Сравнить первые 10 ожидающих заказов на странице с ЮKassa без изменения балансов">
          {busy === "compare" ? "Сверяем…" : "Сверить с ЮKassa · " + Math.min(10, pendingOrders.length)}
        </button>}
        <button type="button" class="ghost" disabled={!report || !!busy} onClick={() => window.print()}>Печать / PDF</button>
      </div>
    </header>
    {!ready && <Loading />}
    {ready && <ErrorLine error={result.error} />}
    {report && <Revenue key={days} days={days} points={report.series} />}
    <div class="fin-results" ref={list}>
      <div class="fin-actions fin-view fin-screen">
        <button type="button" class="ghost" aria-pressed={!journal} disabled={!!busy} onClick={() => setJournal(false)}>Заказы</button>
        <button type="button" class="ghost" aria-pressed={journal} disabled={!!busy} onClick={() => setJournal(true)}>Журнал операций</button>
      </div>
      {note && <p class="note" role="status">{note}</p>}
      <ErrorLine error={error}/>
      {report && (journal ? <Journal events={report.events} find={id => update({...initialFilters, q: id})} /> : <>
        <div class="fin-export fin-screen">
          <p class="muted">XLSX включает итоги периода, последние события и до 5 000 заказов по применённым фильтрам. На печать выводится текущая страница.</p>
          <button type="button" class="ghost" disabled={!!busy || report.total > 5000} onClick={exportFile}>{busy === "xlsx" ? "Готовим файл…" : "Скачать XLSX"}</button>
        </div>
        {report.total > 5000 && <p class="fin-warning fin-screen">Найдено больше 5 000 заказов. Уточните фильтры для выгрузки.</p>}
        <OrderList report={report} filters={filters} busy={busy} held={held} select={update} check={item => change(item, "sync")} refund={setOrder}/>
      </>)}
    </div>
    {order && report && <RefundDialog order={order} busy={!!busy} close={() => setOrder(null)} submit={typed => change(order, "refund", typed)} />}
  </div>;
}

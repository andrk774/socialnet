// Подписка «Плюс» за монеты.
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, patch, post } from "./api.js";
import { calendarEvent } from "./calendar-event.js";
import { coins } from "./coins.js";
import { loadMe, useMe } from "./session.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";

interface Plus { active: boolean; expires_at: string | null; auto_renew: boolean; price: number; days: number; limits: Record<string, [number, number]> }

const limitNames: Record<string, string> = {
  antennas: "Своих лент", companion_ads: "Открытых объявлений о попутчиках", articles_day: "Статей в сутки",
  offline_tiles: "Тайлов карты на офлайн-маршрут", club_emoji: "Эмодзи в вашем сообществе",
};
const dateFmt = new Intl.DateTimeFormat("ru", { day: "numeric", month: "long", year: "numeric" });
const newKey = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

export function premiumCalendar(expiresAt:string){
  const when=Date.parse(expiresAt);
  if(!Number.isFinite(when)||when<=Date.now())return;
  const body=calendarEvent({
    category:"premium",id:when,title:"Проверить подписку SocialNet Premium",
    starts_at:expiresAt,ends_at:new Date(when+15*60000).toISOString(),
    notifyDayBefore:when-Date.now()>86400000,
  },location.hostname);
  const url=URL.createObjectURL(new Blob([body],{type:"text/calendar;charset=utf-8"}));
  const link=document.createElement("a");
  link.href=url; link.download="socialnet-premium.ics"; link.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

export function PlusPage() {
  const me = useMe();
  const wallet = useLoad(() => get<{balance: number; debt: number}>("/wallet?limit=1"), []);
  const [receipt,setReceipt] = useState("");
  const st = useLoad(() => get<Plus>("/plus"), []);
  const [key, setKey] = useState(newKey); // один ключ на одну покупку: повтор не спишет дважды
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (st.error) return <ErrorLine error={st.error} />;
  if (!st.data) return <Loading />;
  const p = st.data;
  const terms = p.auto_renew ? "Автопродление включено." : "Без автоматических списаний.";
  const buy = async () => {
    if (busy || !confirm(`Списать ${coins(p.price)} за SocialNet Premium на ${p.days} дней? ${terms}`)) return;
    setBusy(true); setError(null); setReceipt("");
    try {
      const result = await post<Plus & {balance: number}>("/plus/buy", { price: p.price, idempotency_key: key });
      setKey(newKey());
      st.set(result);
      wallet.reload();
      setReceipt("Подписка оплачена. На балансе " + coins(result.balance) + ".");
      await loadMe();
    } catch (e) { setError(e); } finally { setBusy(false); }
  };
  const renew = async (on: boolean) => {
    if (busy || (on && !confirm(`Автоматически списывать ${coins(p.price)} за каждые ${p.days} дней SocialNet Premium? Отключить продление можно здесь.`))) return;
    setBusy(true); setError(null); setReceipt("");
    try { st.set(await patch<Plus>("/plus", {auto_renew: on})); }
    catch (e) { setError(e); } finally { setBusy(false); }
  };
  const insufficient = wallet.data && (wallet.data.debt > 0 || wallet.data.balance < p.price);
  return (
    <section class="plus-page">
      <header class="premium-intro">
        <h1>SocialNet Premium</h1>
        <p>Подписка «Плюс» · {coins(p.price)} за {p.days} дней</p>
        {p.active && <strong>Действует до {dateFmt.format(new Date(p.expires_at!))}</strong>}
        <p>{terms}</p>
        {p.active && p.expires_at && Date.parse(p.expires_at)>Date.now() &&
          <button class="ghost" type="button" onClick={()=>premiumCalendar(p.expires_at!)}>
            Сохранить дату окончания в календарь (.ics)
          </button>}
        {p.expires_at && (p.active || p.auto_renew) && <button class="ghost" disabled={busy} onClick={() => renew(!p.auto_renew)}>
          {p.auto_renew ? "Отключить автопродление" : "Включить автопродление"}
        </button>}
      </header>
      <table class="plus-table">
        <thead><tr><th>Возможности</th><th>Обычно</th><th>Premium</th></tr></thead>
        <tbody>
          {Object.entries(p.limits).map(([k, [a, b]]) => <tr key={k}><td>{limitNames[k] ?? k}</td><td>{a}</td><td><strong>{b}</strong></td></tr>)}
          <tr><td>Общение, звонки и музыка</td><td>✓</td><td>✓</td></tr>
          <tr><td>Размер одного документа</td><td>50 МБ</td><td>100 МБ</td></tr>
          <tr><td>Видеоаватар</td><td>—</td><td>✓</td></tr>
          <tr><td>Без рекламных объявлений платформы</td><td>—</td><td>✓</td></tr>
          <tr><td>Значок в профиле</td><td>—</td><td><span class="plus-badge">Плюс</span></td></tr>
          <tr><td>Список группы CSV для регистрации в МЧС</td><td>—</td><td>✓</td></tr>
        </tbody>
      </table>
      <ErrorLine error={error || wallet.error} />
      {receipt && <p class="note" role="status">{receipt}</p>}
      {wallet.data && <p><a href="/wallet">В кошельке · {coins(wallet.data.balance)}</a></p>}
      {!me?.email_verified && <p>Для подключения <a href="/settings">подтвердите почту</a>.</p>}
      {insufficient && <p>{wallet.data?.debt ? "Погасите долг в кошельке, чтобы оплатить подписку." : "Недостаточно монет для оплаты подписки."}</p>}
      <button class="primary" disabled={busy || insufficient || !me?.email_verified} onClick={buy}>
        {p.active ? "Продлить" : "Подключить"} за {coins(p.price)} на {p.days} дней
      </button>
    </section>
  );
}

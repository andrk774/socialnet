import { celebrate } from "./socialmotion.js";
import { StudioGroup } from "./studio.js";
import { CommunityAnswers } from "./community-answers.js";
import { Calendar } from "./calendar.js";
import {tr} from "./i18n.js";
import { LinkSecuritySetting } from "./link-check.js";
import { FeedWelcome } from "./feedwelcome.js";
import { NotificationActions } from "./notificationactions.js";
import { AdvertisementSlot } from "./advertising.js";
﻿export { CommunitiesPage } from "./communities.js";
import { rememberCommunity } from "./communities.js";
import { sectionState, useMe } from "./session.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { Page, Post, UserCard, del, get, post, upload } from "./api.js";
import { Composer, Emoji, PostList, PostView, communityEmoji } from "./posts.js";
import { query } from "./router.js";
import { Avatar, Empty, ErrorLine, Loading, Time, UserLink, useLoad } from "./ui.js";
import { DeleteAccount } from "./legal.js";
import { CommunitySupport } from "./supportcoins.js";
import { CommunityFundraisers } from "./fundraisers.js";
import { Stories } from "./stories.js";
import { SecurityFactor } from "./securityfactor.js";
import { FeedPreferences } from "./feedprefs.js";
import { FeedNews } from "./news.js";
import { CommunitySections } from "./communitysections.js";
import {CommunityApps} from "./appdirectory.js";
import { Icon } from "./shellparts.js";

// ---------- лента, запись, хэштег ----------

const feedLabels:Record<string,string>={recommendations:"Умная лента", subscriptions:"По времени",interests:"По интересам",friends:"Друзья",communities:"Сообщества"};
export function FeedPage() {
  const appendPost=useRef<(p:Post)=>void>();
  const [mode, changeMode] = useState(sectionState.feed);
  function setMode(next:string){sectionState.feed=next;changeMode(next);}
  const [topicsRevision, setTopicsRevision] = useState(0);
  const [filtersRevision, setFiltersRevision] = useState(0);
  const revision = topicsRevision + filtersRevision;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settings = useRef<HTMLDialogElement>(null);
  const filter = mode === "subscriptions" || mode === "recommendations" ? "Параметры" : feedLabels[mode];
  const [settingsVersion,bumpSettings]=useState(0);
  useEffect(()=>{
    const refresh=()=>bumpSettings(v=>v+1);
    window.addEventListener("feed-preferences-updated",refresh);
    return ()=>window.removeEventListener("feed-preferences-updated",refresh);
  },[]);
  return (
    <section class="feed-page">
      <div class="feed-top-card">
        <header class="feed-heading"><h1>Лента</h1><nav class="feed-view-tabs" aria-label="Вид ленты">
          {[["recommendations", "Для вас"], ["subscriptions", "Подписки"]].map(([value, label]) =>
            <button class={mode === value ? "active" : ""} aria-pressed={mode === value} onClick={() => setMode(value)}>{label}</button>)}
        </nav>
          <button class="feed-options" aria-label="Параметры ленты" aria-haspopup="dialog"
            onClick={() => { setSettingsOpen(true); settings.current?.showModal(); }}>
            <Icon name="settings" /><span>{filter}</span>
          </button>
        </header>
        <dialog class="feed-options-panel" ref={settings} aria-labelledby="feed-settings-title" onClose={() => setSettingsOpen(false)}>
          <header>
            <h2 id="feed-settings-title">Параметры ленты</h2>
            <button type="button" class="icon-btn" aria-label="Закрыть параметры ленты" onClick={() => settings.current?.close()}>×</button>
          </header>
          <label>Источник<select value={mode} onChange={e => setMode(e.currentTarget.value)}>
            <option value="recommendations">Рекомендации</option><option value="subscriptions">Подписки</option><option value="interests">По интересам</option>
            <option value="friends">Друзья</option><option value="communities">Сообщества</option>
          </select></label>
          <p class="muted">{mode === "recommendations" ? "Учитываем интересы, реакции и просмотренные записи." : "Сначала новые записи"}</p>
          {settingsOpen && <>
            <FeedWelcome empty={false} key={`topics-${settingsVersion}-${filtersRevision}`} onSaved={() => setTopicsRevision(n => n + 1)} />
            <details class="feed-preferences">
              <summary>Настроить интересы и скрытые записи</summary>
              <FeedPreferences key={`filters-${settingsVersion}-${topicsRevision}`} onSaved={() => setFiltersRevision(n => n + 1)} />
            </details>
          </>}
        </dialog>
        <Stories />
      </div>
      <Composer compact onPosted={p=>appendPost.current?.(p)}/>
      <PostList appendRef={appendPost} key={`${mode}:${revision}`} path={`/feed?mode=${mode}`} empty={mode === "interests" ? "Нет записей по вашим интересам. Добавьте хештеги в настройках ленты." : "В этой ленте пока нет записей с учётом ваших фильтров."}
        header={(_,isEmpty) => <>{isEmpty && !settingsOpen && <FeedWelcome empty key={settingsVersion} onSaved={() => setTopicsRevision(n => n + 1)} />}<FeedNews /><AdvertisementSlot /></>} />
    </section>
  );
}

export function PostPage({ id }: { id: number }) {
  const p = useLoad(() => get<Post>(`/posts/${id}`), [id]);
  if (p.error) return <ErrorLine page="post" retry={p.reload} error={p.error} />;
  return p.data ? <PostView initial={p.data} /> : <Loading />;
}

export function TagPage({ tag }: { tag: string }) {
  return (
    <section>
      <h1>#{tag}</h1>
      <PostList path={`/hashtags/${encodeURIComponent(tag)}/posts`} empty="С этим хэштегом записей нет." />
    </section>
  );
}

// ---------- уведомления ----------

import { on } from "./realtime.js";

export interface Notification { id: number; type: string; actor?: UserCard; body?: string; conversation_id?: number; ticket_id?: number; ticket_staff?: boolean; post_id?: number; event_id?: number; ride_id?: number; created_at: string; read: boolean }
export const notifText: Record<string, string> = {
  ticket_update: "Обновление обращения", admin_service: "Служебное уведомление", admin_team: "Личное сообщение от команды SocialNet",
  live_reminder: "скоро начнёт эфир — откройте раздел «Эфиры»",
  like: "оценил(а) вашу запись", comment: "прокомментировал(а) запись", reply: "ответил(а) на комментарий",
  mention: "упомянул(а) вас", friend_request: "хочет добавить вас в друзья", friend_accept: "принял(а) заявку в друзья", friend_accepted: "принял(а) заявку в друзья", message: "отправил(а) вам сообщение",
  gift: "отправил(а) вам подарок", transfer: "перевёл(а) вам монеты", donation: "поддержал(а) сообщество", join_request: "просит вступить в сообщество", video_ready: "Видео обработано и опубликовано",
  hike_application: "подал(а) заявку в поход", hike_approved: "принял(а) вашу заявку в поход", hike_rejected: "отклонил(а) заявку в поход",
  hike_removed: "убрал(а) вас из похода", event_seat: "Освободилось место — вы в походе",
  hike_control_soon: "Через час контрольный срок похода — отметьте возвращение", hike_alert_sent: "Контрольный срок прошёл: доверенным контактам отправлены письма",
  hike_returned: "отметил(а), что группа вернулась",
  plus_renewed: "Подписка «Плюс» продлена ещё на 30 дней", plus_renew_failed: "Не хватило монет на продление «Плюса» — автопродление выключено",
  ride_request: "просится в вашу машину", ride_accepted: "берёт вас в поездку", ride_declined: "не сможет взять вас в поездку",
  ride_left: "передумал(а) ехать с вами", ride_canceled: "отменил(а) поездку",
};

export function NotificationsPage({ onRead }: { onRead: () => void }) {
  const list = useLoad(() => get<Page<Notification> & { unread: number }>("/notifications?limit=50"), []);
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState<unknown>(null);
  async function clear() {
    if (clearing || !confirm(tr("Очистить все уведомления? Это действие нельзя отменить."))) return;
    setClearing(true); setClearError(null);
    try { await del("/notifications"); list.reload(); onRead(); }
    catch (e) { setClearError(e); }
    finally { setClearing(false); }
  }
  useEffect(() => on("notification", () => list.reload()), []);
  useEffect(() => { if (list.data?.unread) post("/notifications/read", {}).then(onRead, () => {}); }, [list.data]);
  return (
    <section class="notifications-page">
      <header class="notifications-heading">
        <div class="notifications-heading-main"><span class="notifications-heading-icon"><Icon name="bell" /></span><div><h1>{tr("Уведомления")}</h1><p>{tr("Реакции, ответы и важные события")}</p></div></div>
        <button class="ghost notifications-clear" disabled={clearing || !list.data?.items.length} onClick={clear} title={!list.data?.items.length ? tr("Нет уведомлений для очистки") : tr("Очистить все уведомления")}><Icon name="trash" /><span>{clearing ? tr("Очистка…") : tr("Очистить")}</span></button>
      </header>
      <ErrorLine error={clearError} />
      {list.error ? <ErrorLine error={list.error} /> : !list.data ? <Loading /> : list.data.items.length === 0 ? (
        <div class="notifications-empty" role="status">
          <div class="notifications-empty-art" aria-hidden="true"><Icon name="bell" /><span>✓</span></div>
          <h2>{tr("Пока нет уведомлений")}</h2>
          <p>{tr("Здесь появятся реакции на ваши записи, ответы и другие события SocialNet.")}</p>
          <a class="notifications-feed-link" href="/">{tr("Перейти в ленту")}<span aria-hidden="true">→</span></a>
        </div>
      ) : (
        <ul class="notif-list">
          {list.data.items.map((n) => (
            <li key={n.id} class={n.read ? "" : "unread"}>
              {n.actor ? <Avatar user={n.actor} size={40} /> : <span class="notifications-event-icon"><Icon name="bell" /></span>}
              <span class="notifications-event-copy">
                {n.actor && <UserLink user={n.actor} />} {n.post_id ? <a href={`/p/${n.post_id}`}>{tr(notifText[n.type] ?? n.type)}</a> : n.event_id ? <a href={`/events/${n.event_id}`}>{tr(notifText[n.type] ?? n.type)}</a>
                  : n.ride_id ? <a href={`/rides#ride-${n.ride_id}`}>{tr(notifText[n.type] ?? n.type)}</a> : tr(notifText[n.type] ?? n.type)}
                {n.body&&<p class="admin-notification-body">{n.body}</p>}{n.conversation_id&&<a class="notification-cta" href={`/im/${n.conversation_id}`}>{tr("Открыть сообщение →")}</a>}
                {n.ticket_id&&<a class="notification-cta" href={n.ticket_staff?`/admin?tab=tickets&ticket=${n.ticket_id}`:`/support?ticket=${n.ticket_id}`}>{tr("Открыть обращение →")}</a>}<br /><Time iso={n.created_at} />
              </span>
              <NotificationActions id={n.id} onChanged={()=>{list.reload();onRead()}}/>{!n.read && <span class="notifications-unread-dot" aria-label={tr("Новое уведомление")} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------- сообщества ----------

interface Community { avatar_url?:string;cover_url?:string;id: number; slug: string; name: string; description: string; members_count: number; my_role: string; visibility: "open" | "closed" }

import { me as spaceUser } from "./session.js";
async function communityRooms(community: number) {
    const uid = spaceUser()?.id;
    const path = "/static/spaces.js";
    try {
        const { openSpaces } = await import(path);
        if (uid && spaceUser()?.id === uid)
            await openSpaces({ name: "SocialNet", css: "/static/spaces.css", community, valid: () => spaceUser()?.id === uid,
                request: (body: unknown) => post("/spaces", body), ice: () => get("/calls/config") });
    }
    catch {
        alert("Обновите страницу, чтобы открыть каналы.");
    }
}
export function CommunityPage({ slug }: { slug: string }) {
  const me = useMe();
  const c = useLoad(() => get<Community>(`/communities/by-slug/${encodeURIComponent(slug)}`), [slug]);
  useEffect(() => { if(c.data && me) rememberCommunity(c.data,me.id); },[c.data,me?.id]);
  const [msg, setMsg] = useState("");
  const [error, setError] = useState<unknown>(null);
  if (c.error) return <ErrorLine page="page" retry={c.reload} error={c.error} />;
  if (!c.data) return <Loading />;
  const com = c.data;
  async function toggle() {
    setError(null);
    try {
      if (com.my_role) { await post(`/communities/${com.id}/leave`); setMsg(""); }
      else {
        const r = await post<{ status?: string } | null>(`/communities/${com.id}/join`);celebrate("subscriptions");
        setMsg(r && r.status === "requested" ? "Заявка отправлена. Администраторы рассмотрят её." : "");
      }
      c.reload();
    } catch (e) { setError(e); }
  }
  const canPost = ["editor", "moderator", "admin", "owner"].includes(com.my_role);
  return (
    <section>
      <header class="community-head">
        <div class="community-cover">{com.cover_url&&<img src={com.cover_url} alt=""/>}</div><span class="community-monogram" aria-hidden="true">{com.avatar_url?<img src={com.avatar_url} alt=""/>:com.name[0]}</span><h1>{com.name}</h1>
        <p class="muted">{com.members_count} участников{com.visibility === "closed" ? ", закрытое" : ""}</p>
        {com.description && <p>{com.description}</p>}
        {com.my_role !== "owner" && <button class={com.my_role ? "ghost" : "primary"} onClick={toggle}>{com.my_role ? "Выйти" : com.visibility === "closed" ? "Подать заявку" : "Вступить"}</button>}
        {["owner","admin"].includes(com.my_role)&&<a class="ghost-link" href={`/c/${com.slug}/manage`}>Управление сообществом</a>}
        {canPost && <a class="ghost-link" href={`/scheduled?community=${com.id}`}>Отложенные записи сообщества</a>}
        {msg && <p class="note">{msg}</p>}
        <ErrorLine error={error} />
        {com.my_role && <button class="bot-launch" type="button" onClick={()=>communityRooms(com.id)}>Каналы и голосовые комнаты</button>}
        {["admin", "owner"].includes(com.my_role) && <EmojiManager communityId={com.id} />}
      </header>
      <nav class="community-jump-links" aria-label="Содержимое сообщества"><a href="#community-posts" data-external>Публикации</a><a href="#community-materials" data-external>Материалы</a><a href="#community-apps" data-external>Приложения</a></nav>
      <StudioGroup key={com.id+com.my_role} id={com.id}/>
      {(com.my_role || com.visibility === "open") && <CommunitySupport owner={com.my_role === "owner"} key={com.id} id={com.id} name={com.name} admin={["admin", "owner"].includes(com.my_role)} />}
      <CommunityFundraisers communityId={com.id} admin={["admin", "owner"].includes(com.my_role)} />
      <CommunityAnswers key={com.id} id={com.id}/>
      <Calendar community={com.id}/>
      <div id="community-materials"><CommunitySections id={com.id} role={com.my_role} /></div>
      <div id="community-apps"><CommunityApps id={com.id}/></div><h2 id="community-posts">Публикации</h2>
      <PostList path={`/communities/${com.id}/posts`} empty={com.visibility === "closed" && !com.my_role ? "Записи видят только участники." : "Записей пока нет."}
        header={(add) => (canPost ? <Composer communityId={com.id} onPosted={add} /> : null)} />
    </section>
  );
}

// EmojiManager — свои эмодзи сообщества (администраторам).
function EmojiManager({ communityId }: { communityId: number }) {
  const [list, setList] = useState<Emoji[] | null>(null);
  const [code, setCode] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<unknown>(null);
  const load = (fresh = false) => communityEmoji(communityId, fresh).then(setList);
  useEffect(() => { load(); }, [communityId]);
  const add = async (e: Event) => {
    e.preventDefault();
    if (!file) return;
    setError(null);
    try {
      const m = await upload<{ id: string }>("/media", file);
      await post(`/communities/${communityId}/emoji`, { shortcode: code, media_id: m.id });
      setCode(""); setFile(null); load(true);
    } catch (err) { setError(err); }
  };
  return (
    <details class="create emoji-manager">
      <summary>Эмодзи сообщества{list ? ` (${list.length})` : ""}</summary>
      {list && list.length > 0 && <ul class="emoji-list">
        {list.map((e) => <li key={e.id}><img class="emoji" src={e.url} alt="" width={28} height={28} /> :{e.shortcode}:
          <button class="link" onClick={() => del(`/communities/${communityId}/emoji/${e.id}`).then(() => load(true), setError)}>Удалить</button></li>)}
      </ul>}
      <form class="row" onSubmit={add}>
        <label>Код<input value={code} required pattern="[a-z0-9_]{2,32}" title="2–32 символа: a–z, 0–9, _" onInput={(e) => setCode((e.target as HTMLInputElement).value)} placeholder="gora" /></label>
        <label>Картинка<input type="file" accept="image/png,image/jpeg" required onChange={(e) => setFile((e.target as HTMLInputElement).files?.[0] ?? null)} /></label>
        <button class="primary">Добавить</button>
      </form>
      <p class="hint">Участники смогут реагировать этими эмодзи на записи сообщества.</p>
      <ErrorLine error={error} />
    </details>
  );
}

// ---------- кошелёк ----------

import {productEvent} from "./productevents.js";
import { WalletGuard, receipt } from "./wallet-guard.js";
interface Tx { id: number; kind: string; direction: "in" | "out"; amount: number; counterparty: { name: string }; memo: string; created_at: string }
import { startPurchase, trackPurchase, finishPurchase } from "./purchase-attempt.js";
import { coins, rubles, Purchase, PurchaseHistory, paymentLabel } from "./coins.js";
interface Pack { id: string; coins: number; price_kopecks: number }
const txKind: Record<string, string> = { subscription: "Подписка", transfer: "Перевод", gift: "Подарок", donation: "Пожертвование", reward: "Бонус", mint: "Начисление", purchase: "Покупка", payout: "Выплата из сообщества", refund: "Возврат платежа", debt: "Погашение долга" };

export function WalletPage() {
  useEffect(()=>{productEvent("store_view");},[]);
  const w = useLoad(() => get<{ balance: number; debt: number; transactions: Page<Tx> }>("/wallet"), []);
  const packs = useLoad(() => get<{ enabled: boolean; items: Pack[] }>("/wallet/packages"), []);
  const [error, setError] = useState<unknown>(null);
  const [status, setStatus] = useState("");
  const owner = useMe()?.id;
  const buying=useRef(false);
  const paymentId = query("payment");
  const [pending,setPending]=useState(false);
  const [refresh,setRefresh]=useState(0);
  const purchases=useLoad(()=>get<{items:Purchase[]}>("/wallet/purchases"),[]);

  useEffect(() => {
    if (!paymentId || !packs.data?.enabled) return;
    let active=true;
    setStatus("Проверяем платёж…");
    // вернулись со страницы оплаты: сервер сам сверит статус с ЮKassa
    get<Purchase & {package_id:string}>(`/wallet/purchases/${encodeURIComponent(paymentId)}`).then((p) => {
      if(!active)return;
      if(owner)finishPurchase(owner,p.package_id,p.id,p.status);
      setStatus(paymentLabel(p));
      w.reload(); purchases.reload();
    }, e=>{if(active){setStatus("");setError(e)}});
    return ()=>{active=false};
  }, [paymentId,refresh,packs.data?.enabled,owner]);

  async function buy(id: string) {
    if(pending || buying.current || !owner)return;
    buying.current=true;
    setPending(true);
    setStatus("");
    setError(null);
    try {
      const key=startPurchase(owner,id);
      productEvent("buy_click");
      const p=await post<Purchase & {confirmation_url?:string}>("/wallet/purchases", {
        package_id:id, idempotency_key:key
      });
      trackPurchase(owner,id,key,p.id,p.status);
      if(p.status!=="pending"){
        setStatus(p.status==="created" ? "Заказ уже создаётся. Повторите проверку через несколько секунд." : paymentLabel(p));
        w.reload(); purchases.reload();
        return;
      }
      if(!p.confirmation_url) throw new Error("Страница оплаты недоступна");
      const u=new URL(p.confirmation_url);
      if(u.protocol!=="https:")throw new Error("Страница оплаты недоступна");
      location.assign(u.href);
    } catch (e) { setError(e); purchases.reload(); }
    finally { buying.current=false; setPending(false); }
  }

  async function bonus() {
    setError(null);
    if(pending)return;
    setPending(true);
    try { await post("/wallet/daily-bonus"); setStatus("Бонус получен."); w.reload(); }
    catch (e) { setError(e); } finally {setPending(false)}
  }

  return (
    <section class="wallet-page">
      <h1>Кошелёк</h1>
      <WalletGuard key={owner} owner={owner}>
      <a href="/loyalty?tab=promo">Акции и монеты · демо без начислений</a>
      <div class="wallet-overview">
        <span>Доступно</span>
        {w.data && <p class="balance"><strong>{coins(w.data.balance)}</strong></p>}
        <a href="/coins">Как работают монеты и возвраты →</a>
      </div>
      <nav class="row" aria-label="Покупки за монеты">
        <a href="/plus">SocialNet Premium</a>
        <a href="/digital?library=1">Мои покупки и подписки на авторов</a>
        <a href="/fundraisers">Сборы сообществ</a>
      </nav>
      <ErrorLine error={w.error||packs.error}/>
      {w.data && w.data.debt > 0 && (
        <p class="banner" role="status">
          Долг после возврата покупки — {coins(w.data.debt)}. Часть монет уже была потрачена.
          Пока долг не погашен, переводы и подарки недоступны. Новые монеты сначала идут в счёт долга.
        </p>
      )}
      {status && <p class="note" role="status">{status}</p>}
      <ErrorLine error={error} />
      <div class="row"><button class="ghost" disabled={pending} onClick={bonus}>Забрать ежедневный бонус</button></div>
      <p class="muted">5 монет раз в день по UTC. Нужна подтверждённая почта.</p>
      {packs.data&&!packs.data.enabled&&<p>Покупка монет за рубли сейчас недоступна.</p>}
      {packs.data?.enabled && (
        <Fragment>
          <h2>Купить монеты</h2>
          <ul class="packs">
            {packs.data.items.map((p) => <li key={p.id}><button class="pack" disabled={pending} onClick={() => buy(p.id)}><strong>{coins(p.coins)}</strong> <span>{rubles(p.price_kopecks)}</span></button></li>)}
          </ul>
          <p class="muted">Выберите пакет для перехода к оплате через ЮKassa. Полная цена указана в рублях. <a href="/legal/terms">Условия покупки</a></p>
        </Fragment>
      )}
      <ErrorLine error={purchases.error} />
      {purchases.data && <PurchaseHistory items={purchases.data.items??[]} enabled={!!packs.data?.enabled} reload={()=>{purchases.reload();w.reload();setRefresh(n=>n+1)}}/>}
      <div class="row wallet-history-heading"><h2>История</h2><button class="ghost" disabled={!w.data?.transactions.items.length} onClick={async()=>{if(!confirm("Очистить видимую историю кошелька? Баланс и финансовые записи сохранятся."))return;try{await post("/wallet/history/clear");w.reload()}catch(e){setError(e)}}}>Очистить историю</button></div>
      {!w.data ? (w.error?null:<Loading />) : w.data.transactions.items.length === 0 ? <Empty>История пуста. Новые операции появятся здесь.</Empty> : (
        <table class="tx">
          <thead><tr><th scope="col">Операция</th><th scope="col">С кем</th><th scope="col" class="num">Сумма</th><th scope="col">Когда</th></tr></thead>
          <tbody>
            {w.data.transactions.items.map((t) => (
              <tr key={t.id}>
                <td>{txKind[t.kind] ?? t.kind}{t.memo && <span class="muted"> · {t.memo}</span>}</td>
                <td>{t.counterparty.name}</td>
                <td class={t.direction === "in" ? "num in" : "num out"}>{t.direction === "in" ? "+" : "−"}{t.amount}</td>
                <td><Time iso={t.created_at} /><button class="link sw-receipt" type="button" onClick={()=>receipt(t,txKind[t.kind]??t.kind)}>Квитанция</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      </WalletGuard>
    </section>
  );
}

// ---------- настройки: сеансы и приложения ----------

interface Session { id: string; user_agent: string; ip: string | null; last_active: string; current: boolean }
interface AuthorizedApp { app_id: number; name: string; scopes: string[]; granted_at: string }

export function SettingsPage() {
  const sessions = useLoad(() => get<{ items: Session[] }>("/sessions"), []);
  const apps = useLoad(() => get<{ items: AuthorizedApp[] }>("/users/me/authorized-apps"), []);
  const [error, setError] = useState<unknown>(null);
  const act = (fn: () => Promise<unknown>, then: () => void) => fn().then(then, setError);
  return (
    <section class="settings">
      <h1>Безопасность</h1>
      <LinkSecuritySetting/>
      <SecurityFactor/>
      <ErrorLine error={error} />
      <h2>Где выполнен вход</h2><p class="muted">Очистка завершит сеансы на остальных устройствах. Текущий вход сохранится.</p>
      {!sessions.data ? <Loading /> : (
        <ul class="plain-list">
          {sessions.data.items.map((s) => (
            <li key={s.id}>
              <span>{deviceLabel(s.user_agent)}{s.current && <strong> — это устройство</strong>}<br />
                <span class="muted">{s.ip ?? ""} <Time iso={s.last_active} /></span></span>
              {!s.current && <button class="ghost" onClick={() => act(() => del(`/sessions/${s.id}`), sessions.reload)}>Завершить</button>}
            </li>
          ))}
        </ul>
      )}
      <button class="ghost" onClick={() => confirm("Завершить все остальные сеансы и очистить список устройств?") && act(() => post("/sessions/revoke-others"), sessions.reload)}>Очистить другие устройства</button>
      <h2>Приложения с доступом</h2>
      {!apps.data ? <Loading /> : apps.data.items.length === 0 ? <Empty>Сторонним приложениям доступ не выдавался.</Empty> : (
        <ul class="plain-list">
          {apps.data.items.map((a) => (
            <li key={a.app_id}>
              <span><strong>{a.name}</strong><br /><span class="muted">{a.scopes.join(", ")}</span></span>
              <button class="ghost" onClick={() => act(() => del(`/users/me/authorized-apps/${a.app_id}`), apps.reload)}>Отозвать доступ</button>
            </li>
          ))}
        </ul>
      )}
      <h2>Документы</h2>
      <ul class="plain-list">
        <li><a href="/legal/terms">Пользовательское соглашение</a></li>
        <li><a href="/legal/privacy">Политика обработки персональных данных</a></li>
        <li><a href="/legal/consent">Согласие на обработку персональных данных</a></li>
        <li><a href="/legal/community">Правила сообщества</a></li>
        <li><a href="/legal/moderation">Модерация и обжалование</a></li>
      </ul>
      <DeleteAccount />
    </section>
  );
}

// ---------- согласие OAuth ----------

interface Consent { app: { name: string; client_id: string; developer: string }; scopes: { name: string; description: string }[]; redirect_uri: string }

export function OAuthPage() {
  const params = new URLSearchParams(location.search);
  const info = useLoad(() => get<Consent>(`/oauth/authorize?${params.toString()}`), []);
  const [error, setError] = useState<unknown>(null);
  async function decide(approve: boolean) {
    try {
      const body = Object.fromEntries(["response_type", "client_id", "redirect_uri", "scope", "state", "code_challenge", "code_challenge_method"].map((k) => [k, params.get(k) ?? ""]));
      const r = await post<{ redirect_to: string }>("/oauth/authorize", { ...body, approve });
      location.assign(r.redirect_to); // адрес проверен сервером по списку приложения
    } catch (e) { setError(e); }
  }
  if (info.error) return <section class="consent"><h1>Запрос доступа отклонён</h1><ErrorLine error={info.error} /></section>;
  if (!info.data) return <Loading />;
  const d = info.data;
  const host = (() => { try { return new URL(d.redirect_uri).host || d.redirect_uri; } catch { return d.redirect_uri; } })();
  return (
    <section class="consent">
      <h1>{d.app.name} просит доступ к аккаунту</h1>
      <p class="muted">Разработчик — @{d.app.developer}. После подтверждения вы вернётесь на {host}.</p>
      <ul class="scopes">{d.scopes.map((s) => <li key={s.name}>{s.description}</li>)}</ul>
      <p class="muted">Пароль, почта, сеансы и кошелёк приложению недоступны. Отозвать доступ можно в разделе «Безопасность».</p>
      <ErrorLine error={error} />
      <div class="row">
        <button class="primary" onClick={() => decide(true)}>Разрешить</button>
        <button class="ghost" onClick={() => decide(false)}>Отклонить</button>
      </div>
    </section>
  );
}

// ---------- музыка и поиск ----------


function deviceLabel(agent:string){const browser=agent.includes("Edg/")?"Edge":agent.includes("Firefox/")?"Firefox":agent.includes("Chrome/")?"Chrome":agent.includes("Safari/")?"Safari":"Браузер";const os=agent.includes("Android")?"Android":/iPhone|iPad/.test(agent)?"iOS":agent.includes("Windows")?"Windows":agent.includes("Mac")?"macOS":agent.includes("Linux")?"Linux":"Неизвестное устройство";return browser+" · "+os;}


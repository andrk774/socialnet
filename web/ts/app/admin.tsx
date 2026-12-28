import { registrationSignal } from "./trail.js";
import { AppealQueue } from "./reporthistory.js";
import { StatsTab, RecommendationPanel } from "./admin-workspace.js";
import { AudiencePanel, UserAudience } from "./audience.js";
import { StaffActivity } from "./staffactivity.js";
import { SearchStatistics } from "./searchhistory.js";
import {translate as t} from "./i18n.js";
import { LocalizationPanel } from "./localization.js";
import { StaffAccessPanel, PrivateReviewPanel } from "./staff.js";
import { VerificationAdmin } from "./verification.js";
import { AdvertisingPage } from "./advertising.js";
import { MediaAnalytics } from "./mediaanalytics.js";
import { ReportChat } from "./reportchat.js";
import { LiveAdmin } from "./liveadmin.js";
import { TicketsPage } from "./tickets.js";
import { MapsAdmin } from "./mapsadmin.js";
import { FinanceTab } from "./finance.js";
import { YooKassaTab } from "./yookassa.js";
import { MonetizationTab } from "./monetization.js";
// Админка: сводка, пользователи, жалобы, тревоги, журнал аудита.
// Модератор видит только жалобы. Паролей здесь нет и быть не может:
// сервер хранит лишь необратимый хэш, а помочь со входом можно письмом
// со ссылкой на сброс — её получает владелец почты, не администратор.
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { Page, Post, UserCard, fullName, get, post, put } from "./api.js";
import { navigate, query } from "./router.js";
import { me, can } from "./session.js";
import { Avatar, Empty, ErrorLine, Loading, Time, useLoad } from "./ui.js";
import { NoticesTab } from "./notices.js";
import { AdminNotificationProgress } from "./adminnotification.js";
import { AdminNotificationDialog } from "./adminnotification.js";
import { Icon } from "./shellparts.js";
import { AndroidReleases } from "./androidreleases.js";
import { SystemTab } from "./system.js";
import { ErrorTrackerPage } from "./errortracker.js";

import { ViewCountsAdmin } from "./viewcounts.js";

interface AdminUser extends UserCard {
  public_city?:string; deleted?:boolean;
  email: string; role: "user" | "moderator" | "admin"; email_verified: boolean; is_bot: boolean;
  banned_at?: string; ban_reason?: string; created_at: string; last_seen_at?: string;
}
interface SecEvent { id: number; type: string; ip: string | null; user_agent: string; created_at: string }
interface Card extends AdminUser {
  birthday: string|null;
  subscription: {active:boolean;expires_at:string|null;auto_renew:boolean};
  two_factor_enabled: boolean; active_sessions: number; posts: number; comments: number; friends: number;
  open_reports_against: number; reports_filed: number; balance: number; debt: number; last_login_at?: string;
  recent_security_events: SecEvent[];
}
interface ReportTarget { title: string; snippet: string; author_id: number; author: string; hidden: boolean; ref?: string }
interface Report { review?: { urgent: boolean; advice: string }; automatic?: boolean; submitted_excerpt?:string; id: number; reporter: UserCard; target_type: string; target_id: number; target_uuid?: string; reason: string; status: string; created_at: string; target?: ReportTarget }
interface Alert { id: number; rule: string; subject: string; severity: "low" | "medium" | "high"; details: Record<string, unknown>; created_at: string; acknowledged_by: number | null }
interface Audit { id: number; actor_id: number; actor_role: string; action: string; target: string; status: number; ip: string; created_at: string }

const tabs = [
 ["stats","Сводка","analytics.read"], ["audience","Аудитория","analytics.read"], ["view-counts","Просмотры","system.manage"], ["recommendations","Рекомендации","system.read"], ["users","Пользователи","users.read"],
 ["reports","Жалобы","reports.read"], ["notices","Предупреждения","notices.manage"],
 ["tickets","Поддержка и ошибки","support.read"], ["localization","Переводы","localization.edit|localization.publish"], ["verification","Верификация","verification.manage"],
 ["roles","Полномочия","access.manage"], ["private","Служебный просмотр","private.messages.read|private.photos.read"],
 ["ads","Реклама","ads.read"], ["video-analytics","Видеоаналитика","analytics.read"],
 ["audio-analytics","Аудиоаналитика","analytics.read"], ["live","Эфиры","system.read"],
 ["maps","Карты","system.read"], ["monetization","Монетизация","finance.manage"], ["finance","Финансы","finance.manage"], ["yookassa","ЮKassa","finance.manage"],
 ["system","Система","system.read|system.manage"], ["android-releases","Обновления APK","releases.manage"], ["errors","Ошибки приложения","system.read"], ["security","Журнал безопасности","security.read"],
 ["alerts","Тревоги","security.read"], ["audit","Журнал","audit.read"],
] as const;
type Tab = typeof tabs[number][0];

export function AdminPage() {
  const isAdmin = can("system.manage");
  const available=tabs.filter(([key, , permission]) => (key!=="yookassa"||isAdmin)&&permission.split("|").some(can));
  const requested=query("tab");
  const tab:Tab=available.find(([key])=>key===requested)?.[0] ?? available[0]?.[0];
  const user = query("user");
  const [linkError,setLinkError]=useState("");
  useEffect(()=>{
    if(tab!=="users" || user || !/^#mango=[0-9a-f]{64}$/.test(location.hash))return;
    const link=location.hash.slice(7);
    history.replaceState(history.state,"",location.pathname+location.search);
    let active=true;
    post<{id:number}>("/staff/activity/resolve",{link}).then(row=>{
      if(active && Number.isSafeInteger(row.id) && row.id>0) navigate("/admin?tab=users&user="+row.id,true);
    }).catch(()=>{if(active)setLinkError("Связанный аккаунт не найден или недостаточно полномочий SocialNet.")});
    return ()=>{active=false};
  },[tab,user]);
  if (!available.length) return <section><h1>Нет доступа</h1></section>;
  return (
    <section class="admin">
      {h("mango-projects", {current: "social"})}
      <header class="admin-heading"><div><span class="admin-eyebrow">Управление socialnet</span><h1>{isAdmin ? "Администрирование" : "Модерация"}</h1></div><span class={`admin-role-badge role-${isAdmin?"admin":"moderator"}`}>{isAdmin?"Администратор":"Модератор"}</span></header>
      <div class="tabs admin-navigation" role="tablist" aria-label="Разделы администрирования">
        {available.map(([k, label],index) => (
          <button key={k} id={`admin-tab-${k}`} role="tab" aria-controls="admin-panel" tabIndex={tab===k?0:-1} aria-selected={tab === k} class={tab === k ? "tab on" : "tab"} onClick={() => navigate(`/admin?tab=${k}`)} onKeyDown={e=>{const offset=e.key==="ArrowRight"?1:e.key==="ArrowLeft"?-1:0;if(!offset&&e.key!=="Home"&&e.key!=="End")return;e.preventDefault();const next=e.key==="Home"?0:e.key==="End"?available.length-1:(index+offset+available.length)%available.length;const key=available[next][0];navigate(`/admin?tab=${key}`);document.getElementById(`admin-tab-${key}`)?.focus();}}>{k==="android-releases"?t("apk.tab"):label}</button>
        ))}
      </div>
      <div class="admin-content" id="admin-panel" role="tabpanel" aria-labelledby={`admin-tab-${tab}`}>
      {tab === "verification" && <VerificationAdmin/>}
      {tab === "ads" && <AdvertisingPage staff/>}
      {tab === "tickets" && <TicketsPage staff/>}
      {tab === "localization" && <LocalizationPanel/>}
      {tab === "live" && <LiveAdmin/>}
      {tab === "maps" && <MapsAdmin/>}
      {tab === "monetization" && <MonetizationTab/>}
      {tab === "finance" && <FinanceTab/>}
      {tab === "yookassa" && <YooKassaTab/>}
      {tab === "stats" && <StatsTab key={me()?.id} user={me()!.id} />}
      {tab === "recommendations" && <RecommendationPanel/>}
      {tab === "audience" && <AudiencePanel/>}
      {tab === "view-counts" && <ViewCountsAdmin/>}
      {tab === "video-analytics" && <MediaAnalytics key="video" kind="video"/>}
      {tab === "audio-analytics" && <MediaAnalytics key="audio" kind="audio"/>}
      {tab === "system" && <SystemTab />}
      {tab === "android-releases" && <AndroidReleases/>}
      {tab === "errors" && <ErrorTrackerPage />}
      {tab === "roles" && <StaffAccessPanel/>}
      {tab === "private" && <PrivateReviewPanel/>}
      {tab==="users" && !user && linkError && <p role="alert">{linkError}</p>}
      {tab === "users" && (user ? <UserCardView key={user} id={+user} /> : <UsersTab />)}
      {tab === "reports" && <ReportsTab />}
      {tab === "notices" && <NoticesTab />}
      {tab === "alerts" && <AlertsTab />}
      {tab === "security" && <StaffSecurityTab isAdmin={isAdmin} />}
      {tab === "audit" && <AuditTab />}
      </div>
    </section>
  );
}

const roleLabel = { user: "пользователь", moderator: "модератор", admin: "администратор" };

type UserFilters = {q:string;filter:string;cities:string[]};
const cityName=(name:string)=>name||"Город не указан или скрыт";
export function UsersTab() {
  const [q,setQ]=useState("");
  const [applied,setApplied]=useState<UserFilters>({q:"",filter:"all",cities:[]});
  const [cityQuery,searchCity]=useState("");
  const places=useLoad(()=>get<{items:{name:string;total:number}[]}>("/admin/user-cities"),[]);
  const cities=applied.cities;
  function choose(name:string){
    setApplied({...applied,cities:cities.includes(name)?cities.filter(v=>v!==name):[...cities,name]});
  }
  const choices=(places.data?.items||[]).filter(x=>cityName(x.name).toLocaleLowerCase().includes(cityQuery.trim().toLocaleLowerCase()));
  return <section class="admin-user-panel" aria-label="Управление пользователями">
    <div class="admin-section-heading"><div><h2>Пользователи</h2><p class="muted">Выберите получателей или нажмите на колокольчик для личного уведомления.</p></div></div>
      <SearchStatistics/>
      <form class="row admin-search" onSubmit={(e) => { e.preventDefault(); setApplied({ ...applied, q }); }}>
        <label class="sr-only" for="admin-q">Поиск</label>
        <input id="admin-q" type="search" placeholder="id, почта, имя пользователя или имя" value={q} maxLength={100} onInput={(e) => setQ((e.target as HTMLInputElement).value)} />
        <label class="sr-only" for="admin-filter">Фильтр</label>
        <select id="admin-filter" value={applied.filter} onChange={(e) => { setApplied({ ...applied, filter: (e.target as HTMLSelectElement).value }); }}>
          <option value="all">Все</option><option value="banned">Заблокированные</option>
          <option value="staff">Модераторы и админы</option><option value="unverified">Почта не подтверждена</option>
        </select>
        <button class="primary">Найти</button>
      </form>
    <div class="city-tools">
      <details class="admin-cities" onKeyDown={e=>{if(e.key==="Escape"){e.currentTarget.open=false;e.currentTarget.querySelector("summary")?.focus();}}}>
        <summary>Города · {cities.length||"Все"}</summary>
        <div class="city-menu">
          <input type="search" aria-label="Найти город" placeholder="Найти город" value={cityQuery} onInput={e=>searchCity(e.currentTarget.value)}/>
          <ErrorLine error={places.error}/>
          {!places.data&&!places.error?<Loading/>:null}
          {places.data&&!choices.length?<p class="muted">Города не найдены</p>:null}
          <div class="city-options">{choices.map(({name,total})=><label key={name}>
            <input type="checkbox" checked={cities.includes(name)} disabled={cities.length>=24&&!cities.includes(name)} onChange={()=>choose(name)}/>
            <span>{cityName(name)}</span><small>{total}</small>
          </label>)}</div>
          <small class="muted">До 24 городов. Учитывается открытый город из профиля.</small>
          <button type="button" class="primary" onClick={e=>{const d=e.currentTarget.closest("details")!;d.open=false;d.querySelector("summary")?.focus();}}>Готово</button>
        </div>
      </details>
      {cities.map(name=><button type="button" class="ghost city-chip" key={name} onClick={()=>choose(name)} aria-label={`Убрать город ${cityName(name)}`}>{cityName(name)} ×</button>)}
      {cities.length>0&&<button type="button" class="ghost" onClick={()=>{setApplied({...applied,cities:[]});searchCity("");}}>Все города</button>}
    </div>
    <UserResults key={JSON.stringify(applied)} applied={applied}/>
  </section>;
}

function UserResults({applied}:{applied:UserFilters}){
  const [editing,setEditing] = useState<number|null>(null);
  const [notifying,setNotifying] = useState<AdminUser|null>(null);

  const [selected,setSelected] = useState<number[]>([]);
  const [selectAll,setSelectAll] = useState(false);

  const [bulk,setBulk] = useState(false);
  const batchStorage=`socialnet-admin-notification:${me()?.id}`;
  const [batch,setBatch]=useState(()=>{try{return sessionStorage.getItem(batchStorage)||"";}catch{return "";}});
  const params=new URLSearchParams({q:applied.q,filter:applied.filter});
  for(const name of applied.cities)params.append("city",name);
  const limited=applied.cities.length>0;
  const count=useLoad(()=>get<{total:number}>("/admin/notification-recipients"+(limited?"?"+params:"")),[]);
  const total=count.data?.total??null;
  function queued(id:string){try{sessionStorage.setItem(batchStorage,id);}catch{/* Sending must still succeed when browser storage is unavailable. */}setBatch(id);setBulk(false);setNotifying(null);}

  const [extra, setExtra] = useState<AdminUser[]>([]);
  const list = useLoad(() => {
    setExtra([]);
    return get<Page<AdminUser>>(`/admin/users?limit=50&${params}`);
  }, [applied.q, applied.filter]);
  const [cursor, setCursor] = useState<number | null>(null);
  const next = cursor ?? list.data?.next_cursor ?? null;

  const [moreBusy,setMoreBusy]=useState(false);
  const [moreError,setMoreError]=useState<unknown>(null);
  async function more() {
    if (!next||moreBusy) return;
    setMoreBusy(true);setMoreError(null);try{
    const r = await get<Page<AdminUser>>(`/admin/users?limit=50&${params}&before=${next}`);
    setExtra((xs) => [...xs, ...r.items]); setCursor(r.next_cursor ?? 0);
    }catch(e){setMoreError(e);}finally{setMoreBusy(false);}
  }
  const all = [...(list.data?.items ?? []), ...extra];
  const signal = registrationSignal(all);
  return (
    <>
      {signal && <p class="sn-trail-signal" role="status">{signal}</p>}
      {list.data&&<span class="admin-result-count">Показано: {all.length}{next?"+":""}</span>}
      <ErrorLine error={count.error||moreError}/>
      <div class="admin-bulk-actions" aria-label="Получатели уведомления">
        <button class="ghost" disabled={total===null||total===0} onClick={()=>{setSelectAll(true);setSelected([]);}}>{limited?"Выбрать по фильтрам":"Выбрать всех пользователей"}{total!==null?` (${total})`:""}</button>
        <span role="status">{selectAll?`Выбраны все доступные пользователи (${total})`:`Выбрано: ${selected.length}`}</span>
        <button class="ghost" disabled={!selectAll&&!selected.length} onClick={()=>{setSelectAll(false);setSelected([]);}}>Снять выбор</button>
        <button class="primary" disabled={!can("users.manage")||(!selectAll&&!selected.length)} onClick={()=>setBulk(true)}>Уведомить выбранных</button>
      </div>
      {selectAll&&<p class="muted">{limited?"Получатели из выбранных городов с учётом поиска и фильтра, включая другие страницы.":"Все пользователи сайта, включая другие страницы."} Заблокированные, удалённые и служебные аккаунты исключены. Список фиксируется при отправке.</p>}
      {batch&&<AdminNotificationProgress key={batch} requestId={batch} onDismiss={()=>{setBatch("");try{sessionStorage.removeItem(batchStorage);}catch{}}}/>}
      <ErrorLine error={list.error} />
      {!list.data ? <Loading /> : all.length === 0 ? <Empty>Никого не нашлось.</Empty> : (
        <div class="admin-table-scroll" tabIndex={0} role="region" aria-label="Список пользователей"><table class="tx admin-users">
          <thead><tr><th scope="col"><span class="sr-only">Выбор</span></th><th scope="col">Пользователь</th><th scope="col">Почта</th><th scope="col">Роль</th><th scope="col">Регистрация</th><th scope="col">Управление</th></tr></thead>
          <tbody>
            {all.map((u) => (
              <tr key={u.id}>
                <td><input type="checkbox" aria-label={`Выбрать ${fullName(u)}`} disabled={u.deleted||u.is_bot||!!u.banned_at||selectAll} checked={!u.deleted&&!u.is_bot&&!u.banned_at&&(selectAll||selected.includes(u.id))} onChange={e=>setSelected(ids=>e.currentTarget.checked?[...ids,u.id]:ids.filter(id=>id!==u.id))}/></td>
                <td><div class="admin-person"><Avatar user={u} size={38}/><div><a href={`/admin?tab=users&user=${u.id}`}>{fullName(u)}</a><span class="muted">@{u.username} · #{u.id}</span>{u.public_city&&<small class="muted admin-person-city">{u.public_city}</small>}
                  {u.banned_at && <span class="pill bad">Заблокирован</span>}{u.is_bot && <span class="pill">Бот</span>}</div></div></td>
                <td><span class="admin-email">{u.email}</span>{!u.email_verified && <small class="muted">Не подтверждена</small>}</td>
                <td><span class={`admin-role-badge role-${u.role}`}>{roleLabel[u.role]}</span></td>
                <td><Time iso={u.created_at} /></td>
                <td><div class="admin-user-actions"><button class="icon-btn admin-notify-trigger" disabled={!can("users.manage")||u.deleted||u.is_bot||!!u.banned_at} aria-label={`Отправить уведомление: ${fullName(u)}`} title="Отправить уведомление" onClick={()=>{setNotifying(u);}}><Icon name="bell"/></button><button class="ghost" onClick={()=>setEditing(u.id)}>Редактировать</button></div></td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
      {next ? <button class="ghost more" disabled={moreBusy} onClick={more}>Показать ещё</button> : null}
      {notifying&&<AdminNotificationDialog users={[notifying]} selection={{user_ids:[notifying.id],all:false,total:1}} onClose={()=>setNotifying(null)} onSent={queued}/>}
      {bulk&&<AdminNotificationDialog users={all.filter(u=>selected.includes(u.id))} selection={{user_ids:selectAll?[]:selected,all:selectAll&&!limited,scope:selectAll&&limited?applied:undefined,total:selectAll?total??0:selected.length}} onClose={()=>setBulk(false)} onSent={queued}/>}

      {editing!==null&&<UserEditDialog key={editing} id={editing} onClose={()=>setEditing(null)} onSaved={(id,role)=>{list.set({...list.data!,items:list.data!.items.map(u=>u.id===id?{...u,role}:u)});setExtra(xs=>xs.map(u=>u.id===id?{...u,role}:u));}}/>}
    </>
  );
}

function UserEditDialog({id,onClose,onSaved}:{id:number;onClose:()=>void;onSaved:(id:number,role:AdminUser["role"])=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const card=useLoad(()=>get<Card>(`/admin/users/${id}`),[id]);
  const [role,setRole]=useState<AdminUser["role"]>("user");
  const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[saved,setSaved]=useState(false);
  useEffect(()=>{dialog.current?.showModal();},[]);
  useEffect(()=>{if(card.data)setRole(card.data.role);},[card.data]);
  const u=card.data,locked=!u||u.id===me()?.id||u.is_bot;
  async function save(e:Event){e.preventDefault();if(!u||busy||locked)return;setBusy(true);setError(null);try{await put(`/admin/users/${id}/role`,{role});onSaved(id,role);card.set({...u,role});setSaved(true);}catch(e){setError(e);}finally{setBusy(false);}}
  return <dialog ref={dialog} class="admin-edit-dialog" aria-label="Редактирование пользователя" onCancel={e=>{if(busy)e.preventDefault();}} onClose={onClose}>
    <form onSubmit={save}><header><div><span class="admin-eyebrow">Управление аккаунтом</span><h2>Карточка пользователя</h2></div><button type="button" class="icon-btn" aria-label="Закрыть карточку" disabled={busy} onClick={()=>dialog.current?.close()}>×</button></header>
    <div class="admin-edit-body"><ErrorLine error={card.error||error}/>{!u&&!card.error&&<Loading/>}{u&&<>
      <div class="admin-edit-person"><Avatar user={u} size={96}/><h3>{fullName(u)}</h3><span class="muted">@{u.username} · #{u.id}</span><span class={`admin-role-badge role-${u.role}`}>{roleLabel[u.role]}</span></div>
      <div class="admin-edit-fields"><label>Имя и фамилия<input readOnly value={fullName(u)}/></label><label>Баланс, монеты<input readOnly value={u.balance.toLocaleString("ru")}/></label><label class="wide">Электронная почта<input readOnly value={u.email}/></label><label class="wide">Роль<select value={role} disabled={locked||busy} onChange={e=>{setRole(e.currentTarget.value as AdminUser["role"]);setSaved(false);}}><option value="user">Пользователь</option><option value="moderator">Модератор</option><option value="admin">Администратор</option></select></label></div>
      <p class="muted">{locked?"Роль собственного аккаунта и служебного бота изменить нельзя.":"Изменение роли применяется после сохранения и записывается в журнал."}</p>
      <div class="admin-edit-metrics"><div><strong>{u.posts}</strong><span>Публикаций</span></div><div><strong>{u.friends}</strong><span>Друзей</span></div><div><strong>{u.open_reports_against}</strong><span>Открытых жалоб</span></div></div>
      <AdminSubscription subscription={u.subscription}/>
      <BalanceAdjustment id={id} balance={u.balance} debt={u.debt} onSaved={()=>card.reload()}/>
      <AdminProfileEditor user={u} onSaved={()=>card.reload()}/>{saved&&<p role="status" class="note">Изменения сохранены.</p>}
    </>}</div><footer>{u&&<a href={`/admin?tab=users&user=${id}`}>Полная карточка</a>}<button type="button" class="ghost" disabled={busy} onClick={()=>dialog.current?.close()}>Закрыть</button><button class="primary" disabled={busy||locked||role===u?.role}>{busy?"Сохраняю…":"Сохранить"}</button></footer></form>
  </dialog>;
}

function BalanceAdjustment({id,balance,debt,onSaved}:{id:number;balance:number;debt:number;onSaved:()=>void}){
 const [direction,setDirection]=useState("add"),[amount,setAmount]=useState(""),[memo,setMemo]=useState("");
 const [key,setKey]=useState(()=>crypto.randomUUID()),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[note,setNote]=useState("");
 const change=()=>{setKey(crypto.randomUUID());setNote("");setError(null);};
 const n=Number(amount),valid=Number.isInteger(n)&&n>0&&n<=1000000&&memo.trim().length>0;
 async function apply(){if(!valid||busy)return;setBusy(true);setError(null);try{const r=await post<{balance:number}>(`/admin/users/${id}/balance`,{amount:n,direction,memo: memo.trim(),idempotency_key:key});setNote(`Операция выполнена. Баланс: ${r.balance} монет.`);setKey(crypto.randomUUID());setAmount("");setMemo("");onSaved();}catch(e){setError(e);}finally{setBusy(false);}}
 return <fieldset class="admin-balance" disabled={busy}><legend>Изменить баланс</legend><p class="muted">Сейчас: {balance} монет. {debt>0?`Долг: ${debt} монет. Начисление сначала погасит долг.`:"Корректировка появится в кошельке и журнале администратора."}</p><div class="admin-edit-fields"><label>Операция<select value={direction} onChange={e=>{change();setDirection(e.currentTarget.value);}}><option value="add">Начислить</option><option value="remove">Списать</option></select></label><label>Сумма, монеты<input type="number" min={1} max={1000000} step={1} value={amount} onInput={e=>{change();setAmount(e.currentTarget.value);}}/></label><label class="wide">Причина корректировки<input maxLength={160} value={memo} placeholder="Укажите причину" onInput={e=>{change();setMemo(e.currentTarget.value);}}/></label></div><ErrorLine error={error}/>{note&&<p role="status" class="note">{note}</p>}<button type="button" class="primary" disabled={!valid||busy} onClick={apply}>{busy?"Применяю…":direction==="add"?"Начислить монеты":"Списать монеты"}</button></fieldset>;
}

function AdminSubscription({subscription:s}:{subscription:Card["subscription"]}){
 return <section class="admin-subscription"><div><h3>Подписка «Плюс»</h3><span class={s.active?"pill":"muted"}>{s.active?"Активна":s.expires_at?"Истекла":"Не подключена"}</span></div><dl><div><dt>{s.active?"Действует до":"Дата окончания"}</dt><dd>{s.expires_at?<Time iso={s.expires_at}/>:"—"}</dd></div><div><dt>Автопродление</dt><dd>{s.auto_renew?"Включено":"Выключено"}</dd></div></dl></section>;
}

function AdminProfileEditor({user:u,onSaved}:{user:Card;onSaved:()=>void}){
 const [first,setFirst]=useState(u.first_name),[last,setLast]=useState(u.last_name),[email,setEmail]=useState(u.email),[birthday,setBirthday]=useState(u.birthday||"");
 const localDate=(value:string)=>{const d=new Date(value);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
 const [created,setCreated]=useState(()=>localDate(u.created_at)),[password,setPassword]=useState(""),[repeat,setRepeat]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[note,setNote]=useState("");
 async function save(pass:boolean){setBusy(true);setError(null);setNote("");try{if(pass){await put(`/admin/users/${u.id}/password`,{password});setPassword("");setRepeat("");setNote(t("reset.assigned"));}else{await put(`/admin/users/${u.id}/profile`,{first_name:first,last_name:last,email,birthday:birthday||null,created_at:created===localDate(u.created_at)?u.created_at:new Date(created).toISOString()});setNote("Данные пользователя сохранены.");}onSaved();}catch(e){setError(e);}finally{setBusy(false);}}
 return <fieldset class="admin-balance" disabled={busy}><legend>Данные пользователя</legend><div class="admin-edit-fields"><label>Имя<input value={first} maxLength={64} onInput={e=>setFirst(e.currentTarget.value)}/></label><label>Фамилия<input value={last} maxLength={64} onInput={e=>setLast(e.currentTarget.value)}/></label><label class="wide">Новый email<input type="email" value={email} maxLength={254} onInput={e=>setEmail(e.currentTarget.value)}/></label><label>Дата рождения<input type="date" value={birthday} onInput={e=>setBirthday(e.currentTarget.value)}/></label><label>Дата создания аккаунта<input type="datetime-local" value={created} onInput={e=>setCreated(e.currentTarget.value)}/></label></div><p class="muted">При смене email подтверждение адреса снимается, старые сеансы и ссылки восстановления отзываются. Время регистрации указано в часовом поясе устройства.</p><button type="button" class="primary" disabled={busy||!first.trim()||!email.trim()||!created} onClick={()=>save(false)}>Сохранить данные</button>{!u.is_bot&&me()?.id!==u.id&&!u.banned_at&&<><h3>{t("reset.temporary")}</h3><div class="admin-edit-fields"><label>Новый пароль<input type="password" autoComplete="new-password" value={password} minLength={8} maxLength={128} onInput={e=>setPassword(e.currentTarget.value)}/></label><label>Повторите пароль<input type="password" autoComplete="new-password" value={repeat} onInput={e=>setRepeat(e.currentTarget.value)}/></label></div><p class="muted">{t("reset.explain")}</p><button type="button" class="ghost danger" disabled={busy||password.length<8||password!==repeat} onClick={()=>save(true)}>Установить новый пароль</button></>}<ErrorLine error={error}/>{note&&<p class="note" role="status">{note}</p>}</fieldset>;
}

const eventLabel: Record<string, string> = {
  login_oidc:"Вход через Mango ID", login_mobile:"Вход через Mango ID с телефона",
  register: "Регистрация", login: "Вход", login_new_device: "Вход с нового устройства", login_failed: "Неудачный вход", qr_login_approved: "Подтвердил вход по QR-коду",
  "2fa_failed": "Неверный код 2FA", "2fa_enabled": "Включена 2FA", "2fa_disabled": "Отключена 2FA",
  backup_code_used: "Вход по резервному коду", backup_codes_regenerated: "Новые резервные коды",
  password_changed: "Смена пароля", password_reset: "Пароль сброшен по ссылке", admin_password_reset: "Админ отправил ссылку для сброса пароля",
  email_verified: "Почта подтверждена", session_revoked: "Сеанс завершён", sessions_revoked: "Завершены все сеансы",
  refresh_token_reuse: "Повтор refresh-токена (возможна кража)", app_authorized: "Доступ приложению",
  app_revoked: "Доступ приложения отозван", app_created: "Создано приложение", app_secret_rotated: "Новый секрет приложения",
};

function UserTimeline({ user }: { user: Card }) {
  const [includePosts, setIncludePosts] = useState(false);
  const wall = useLoad(() => includePosts
    ? get<Page<Post>>(`/users/${user.id}/posts?limit=10`)
    : Promise.resolve({ items: [] as Post[], next_cursor: null }), [includePosts, user.id]);
  const entries: { at: string; label: string; href?: string }[] = [
    { at: user.created_at, label: "Регистрация аккаунта" },
    ...user.recent_security_events.filter(e => e.type !== "register")
      .map(e => ({ at: e.created_at, label: eventLabel[e.type] ?? e.type })),
  ];
  if (user.banned_at) entries.push({ at: user.banned_at, label: "Блокировка аккаунта" });
  if (includePosts) for (const post of wall.data?.items ?? []) {
    const kind = post.author.id === user.id ? "Публикация" : "Соавторство";
    entries.push({ at: post.created_at, label: kind + " № " + post.id, href: "/p/" + post.id });
  }
  entries.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return <details class="admin-timeline">
    <summary>Хронология действий</summary>
    <p class="muted">Регистрация, блокировка и последние события безопасности.</p>
    <label class="row">
      <input type="checkbox" checked={includePosts} onChange={e => setIncludePosts(e.currentTarget.checked)}/>
      Добавить последние 10 записей, доступных мне в профиле
    </label>
    {includePosts && wall.error != null && <p class="muted">Записи профиля недоступны.</p>}
    <ol>{entries.map((item, i) => <li key={i}>
      <time dateTime={item.at}>{new Date(item.at).toLocaleString("ru")}</time>
      {item.href ? <a href={item.href}>{item.label}</a> : <span>{item.label}</span>}
    </li>)}</ol>
  </details>;
}

function UserCardView({ id }: { id: number }) {
  const card = useLoad(() => get<Card>(`/admin/users/${id}`), [id]);
  const [error, setError] = useState<unknown>(null);
  const [note, setNote] = useState("");
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setError(null); setNote("");
    try { await fn(); setNote(done); card.reload(); } catch (e) { setError(e); }
  };
  if (card.error) return <ErrorLine error={card.error} />;
  if (!card.data) return <Loading />;
  const u = card.data;
  const self = me()?.id === u.id;

  const forceReset=()=>{
    if(confirm(t("reset.ask",{email:u.email})))run(()=>post(`/admin/users/${u.id}/password-reset`,{require_change:true}),t("reset.done"));
  };
  const reset = () => {
    const revoke = confirm(`Отправить ${u.email} письмо со ссылкой для смены пароля?\n\nОК — отправить и завершить все сеансы (если аккаунт мог быть угнан).\nОтмена — ничего не делать.`);
    if (revoke) run(() => post(`/admin/users/${u.id}/password-reset`, { revoke_sessions: true }), "Письмо со ссылкой отправлено, сеансы завершены. Пароль сменит сам владелец почты.");
  };
  const ban = () => {
    const reason = prompt("Причина блокировки (увидит пользователь)");
    if (reason) run(() => post(`/mod/users/${u.id}/ban`, { reason }), "Пользователь заблокирован, его сеансы завершены.");
  };

  return (
    <div class="admin-card">
      {can("users.manage") && <AccountLabelEditor key={u.id} id={u.id}/>}
      <p><a href="/admin?tab=users">‹ Все пользователи</a></p>
      <div class="profile-head">
        <Avatar user={u} size={64} />
        <div>
          <h2>{fullName(u)} <span class="muted">@{u.username} · #{u.id}</span></h2>
          <p class="muted">{u.email} · {u.email_verified ? "почта подтверждена" : "почта не подтверждена"} · {roleLabel[u.role]}
            {u.two_factor_enabled ? " · 2FA включена" : " · без 2FA"}</p>
          {u.banned_at && <p class="error">Заблокирован <Time iso={u.banned_at} />: {u.ban_reason}</p>}
        </div>
      </div>
      <dl class="facts">
        <div><dt>Регистрация</dt><dd><Time iso={u.created_at} /></dd></div>
        <div><dt>Последний вход</dt><dd>{u.last_login_at ? <Time iso={u.last_login_at} /> : "—"}</dd></div>
        <div><dt>Активных сеансов</dt><dd>{u.active_sessions}</dd></div>
        <div><dt>Записей / комментариев</dt><dd>{u.posts} / {u.comments}</dd></div>
        <div><dt>Друзей</dt><dd>{u.friends}</dd></div>
        <div><dt>Жалоб на него (открытых)</dt><dd>{u.open_reports_against}</dd></div>
        <div><dt>Подал жалоб</dt><dd>{u.reports_filed}</dd></div>
        <div><dt>Баланс</dt><dd>{u.balance} монет{u.debt > 0 && `, долг ${u.debt}`}</dd></div>
      </dl>
      <UserTimeline key={u.id} user={u}/>
      {!u.is_bot&&!u.deleted&&<StaffActivity key={u.id} id={u.id}/>}
      {can("analytics.read") && !u.is_bot && <UserAudience key={id} id={id}/> }
      <AdminSubscription subscription={u.subscription}/>
      {can("finance.manage") && <BalanceAdjustment id={id} balance={u.balance} debt={u.debt} onSaved={()=>card.reload()}/>}
      {can("users.manage") && <AdminProfileEditor key={id} user={u} onSaved={()=>card.reload()}/>}
      {!self && !u.is_bot && (
        <div class="row">
          {can("users.manage")&&!u.banned_at&&!u.is_bot&&me()?.id!==u.id&&<button class="ghost danger" onClick={forceReset}>{t("reset.force")}</button>}
          {can("users.manage") && !u.banned_at && <button class="ghost" onClick={reset}>Отправить ссылку для сброса пароля</button>}
          {can("users.manage") && <button class="ghost" onClick={() => confirm("Завершить все сеансы и отозвать токены приложений?") && run(() => post(`/admin/users/${u.id}/revoke-sessions`), "Все сеансы завершены.")}>Выйти отовсюду</button>}
          {can("users.ban") && (u.banned_at
            ? <button class="ghost" onClick={() => run(() => post(`/mod/users/${u.id}/unban`), "Блокировка снята.")}>Разблокировать</button>
            : <button class="ghost danger" onClick={ban}>Заблокировать</button>)}
          {can("access.manage") && <a class="button ghost" href={`/admin?tab=roles&user=${u.id}`}>Настроить полномочия</a>}
          {(can("private.messages.read") || can("private.photos.read")) && <a class="button ghost" href={`/admin?tab=private&user=${u.id}`}>Служебный просмотр</a>}
        </div>
      )}
      <p class="muted">Пароль администратору недоступен: в базе хранится только его необратимый хэш.</p>
      {note && <p class="note" role="status">{note}</p>}
      <ErrorLine error={error} />
      <div class="row"><h3>Журнал безопасности</h3><button class="ghost" disabled={!can("security.manage") || !u.recent_security_events.length} onClick={() => confirm("Очистить журнал безопасности этого пользователя? События будут скрыты из списка и сохранены для проверок безопасности.") && run(() => post(`/admin/users/${u.id}/security-events/clear`), "Журнал безопасности очищен.")}>Очистить журнал</button></div>
      {u.recent_security_events.length === 0 ? <Empty>Событий нет.</Empty> : (
        <ul class="plain-list">
          {u.recent_security_events.map((e) => (
            <li key={e.id}><span>{eventLabel[e.type] ?? e.type}<br /><span class="muted">{e.ip ?? ""} {e.user_agent}</span></span><Time iso={e.created_at} /></li>
          ))}
        </ul>
      )}
    </div>
  );
}

const targetLabel: Record<string, string> = {
  post: "Запись", comment: "Комментарий", message: "Сообщение", user: "Пользователь", community: "Сообщество", track: "Трек", video: "Видео",
  document: "Документ", companion: "Объявление о попутчиках", article: "Статья", route_point: "Точка на маршруте", route: "Маршрут", review: "Отзыв",
};
// путь /mod/{type}/{id}/hide|unhide для каждого типа жалобы
const modPath: Record<string, string> = {
  post: "posts", comment: "comments", community: "communities", track: "tracks", video: "videos", document: "documents",
  companion: "companions", article: "articles", route_point: "route-points", route: "routes", review: "reviews",
};

// reportLink — куда смотреть объект целиком; null — отдельной страницы нет.
export function reportLink(r: Report): string | null {
  const ref = r.target?.ref;
  switch (r.target_type) {
    case "post": return `/p/${r.target_id}`;
    case "comment": return ref ? `/p/${ref}` : null;
    case "user": return `/admin?tab=users&user=${r.target_id}`;
    case "community": return ref ? `/c/${encodeURIComponent(ref)}` : null;
    case "article": return `/articles/${r.target_id}`;
    case "companion": return "/companions";
    case "route": return r.target_uuid ? `/trails/${r.target_uuid}` : null;
    case "route_point": return ref ? `/trails/${ref}` : null;
    default: return null;
  }
}

function ReportCard({ r }: { r: Report }) {
  const label = targetLabel[r.target_type] ?? r.target_type;
  const link = reportLink(r);
  const t = r.target;
  // маршруты — серверные страницы каталога, не SPA
  const external = r.target_type === "route" || r.target_type === "route_point";
  return (
    <div class="report-target">
      <div>
        {link ? <a href={link} target={external ? "_blank" : undefined} rel={external ? "noopener" : undefined}>{label}</a> : <span>{label}</span>}
        {" "}<span class="muted">{r.target_uuid ?? `#${r.target_id}`}</span>
        {t?.hidden && <span class="badge">{r.target_type === "user" ? "заблокирован" : "скрыто"}</span>}
        {!t && <span class="badge">удалено</span>}
      </div>
      {t?.title && <strong>{t.title}</strong>}
      {t?.snippet && <p class="report-snippet">{t.snippet}</p>}
      {t && r.target_type !== "user" && <span class="muted">автор: <a href={`/admin?tab=users&user=${t.author_id}`}>@{t.author}</a></span>}
    </div>
  );
}

// Local hints only. Never send report text to an external provider.
function reportHint(reason:string):string {
 const groups:[RegExp,string][]=[
  [/угро[жз]|шантаж|травл|оскорб|harass|threat/iu,"Возможна травля. Проверьте контекст и срочность обращения."],
  [/мошенн|обман|фишинг|fraud|scam/iu,"Возможно мошенничество. Проверьте содержание публикации и связанные жалобы."],
  [/спам|рассыл|реклам|spam/iu,"Возможен спам. Сверьте с другими публикациями автора."],
  [/личн.{0,6}данн|персональн|приватн|privacy/iu,"Вопрос приватности. Проверьте, какие сведения видны другим людям."]
 ];
 return groups.find(([match])=>match.test(reason))?.[1]??"Тема не определена. Проверьте материал вручную.";
}

function ReportsTab() {
  const [answers,setAnswers]=useState<Record<number,string>>({});
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [status, setStatus] = useState("open");
  const list = useLoad(() => get<Page<Report>>(`/mod/reports?status=${status}&limit=50`), [status]);
  const [error, setError] = useState<unknown>(null);
  const rows = list.data?.items ?? [];
  const urgent = rows.filter(r => r.review?.urgent);
  const assisted = status === "open" && rows.some(r => r.review);
  const visible = assisted && urgentOnly ? urgent : rows;
  const resolve = (r: Report, action: "dismiss" | "hide" | "ban") => {
    const note = action === "dismiss" ? "" : prompt(action === "ban" ? "Причина блокировки" : "Комментарий (необязательно)") ?? null;
    if (note === null || (action === "ban" && !note)) return;
    post(`/mod/reports/${r.id}/resolve`, { action, note, explanation:(answers[r.id]||"").trim() }).then(list.reload, setError);
  };
  const setHidden = (r: Report, hidden: boolean) =>
    post(`/mod/${modPath[r.target_type]}/${r.target_uuid ?? r.target_id}/${hidden ? "hide" : "unhide"}`).then(list.reload, setError);
  return (
    <Fragment>
      {can("reports.resolve")&&<AppealQueue reload={list.reload}/>}
      <div class="row">
        <label for="rep-status">Показать</label>
        <select id="rep-status" value={status} onChange={(e) => setStatus((e.target as HTMLSelectElement).value)}>
          <option value="open">Открытые</option><option value="resolved">Решённые</option><option value="dismissed">Отклонённые</option>
        </select>
      </div>
      {assisted && <section class="card">
        <strong>Mango Moderator</strong>
        <p>Требуют внимания на этой странице · {urgent.length} из {rows.length}. Приоритет рассчитан по правилам. Решение принимает модератор.</p>
        <label><input type="checkbox" checked={urgentOnly} onChange={() => setUrgentOnly(v => !v)} /> Только приоритетные</label>
      </section>}
      <ErrorLine error={error ?? list.error} />
      {!list.data ? <Loading /> : visible.length === 0 ? <Empty>{assisted && urgentOnly ? "Приоритетных жалоб на этой странице нет." : "Жалоб нет."}</Empty> : (
        <ul class="plain-list reports">
          {visible.map((r) => (
            <li key={r.id} data-type={r.target_type}>
              <span>
                <ReportCard r={r} />
                {can("reports.resolve")&&r.status==="open"&&<label>Личный ответ заявителю №{r.id}
                  <textarea rows={2} maxLength={1000} value={answers[r.id]||""} placeholder="Если оставить пустым, отправится стандартное объяснение" onInput={e=>setAnswers({...answers,[r.id]:e.currentTarget.value})}/>
                </label>}
                {r.automatic&&<p><strong>Автопроверка</strong> · Материал остаётся доступным до решения модератора. Проверьте контекст перед действием.</p>}
                {r.submitted_excerpt&&<div class="card"><strong>{t("report.unverified")}</strong><blockquote class="staff-message-text">{r.submitted_excerpt}</blockquote></div>}
                «{r.reason}»<br />{r.review ? <p>{r.review.urgent && <strong>В первую очередь · </strong>}{r.review.advice}</p> : <small class="muted">Подсказка по тексту жалобы · {reportHint(r.reason)}</small>}<br /><span class="muted">от {fullName(r.reporter)} · <Time iso={r.created_at} /></span>
              </span>
              <span class="row tight">
                {r.status === "open" && r.target_type === "message" && <ReportChat reportId={r.id} />}
                {can("reports.resolve") && r.status === "open" && <button class="ghost" onClick={() => resolve(r, "dismiss")}>Отклонить</button>}
                {can("reports.resolve") && can("content.restrict") && r.status === "open" && r.target_type !== "user" && r.target_type !== "message" && r.target && !r.target.hidden && <button class="ghost" onClick={() => resolve(r, "hide")}>Скрыть</button>}
                {can("content.restrict") && r.status !== "open" && r.target && r.target_type !== "user" && modPath[r.target_type] && (
                  r.target.hidden
                    ? <button class="ghost" onClick={() => setHidden(r, false)}>Вернуть</button>
                    : <button class="ghost" onClick={() => setHidden(r, true)}>Скрыть</button>
                )}
                {can("reports.resolve") && can("users.ban") && r.status === "open" && r.target && <button class="ghost danger" onClick={() => resolve(r, "ban")}>Бан автора</button>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Fragment>
  );
}

const ruleLabel: Record<string, string> = {
  login_bruteforce: "Перебор пароля", password_spray: "Перебор по многим аккаунтам", token_reuse: "Повтор refresh-токена",
  admin_burst: "Всплеск действий админа", admin_new_ip: "Админ с нового IP", mint_large: "Крупное начисление монет",
  transfer_burst: "Всплеск переводов",
};

function AlertsTab() {
  const [clearing, setClearing] = useState(false);
  const [notice, setNotice] = useState("");

  const [all, setAll] = useState(false);
  const list = useLoad(() => get<Page<Alert>>(`/mod/alerts?limit=50${all ? "&status=all" : ""}`), [all]);
  const [error, setError] = useState<unknown>(null);
  return (
    <Fragment>
      <div class="row"><button class="ghost" disabled={clearing || !list.data?.items.length} onClick={async () => {
        if (clearing || !confirm("Очистить все тревоги, включая разобранные? Записи будут скрыты из списка и сохранены для проверок безопасности.")) return;
        setClearing(true); setError(null);
        try { await post("/mod/alerts/clear"); list.reload(); setNotice("Тревоги очищены."); } catch(e) { setError(e); } finally { setClearing(false); }
      }}>Очистить тревоги</button></div>
      {notice && <p role="status">{notice}</p>}
      <label class="row"><input type="checkbox" checked={all} onChange={(e) => setAll((e.target as HTMLInputElement).checked)} /> Показывать разобранные</label>
      <ErrorLine error={error ?? list.error} />
      {!list.data ? <Loading /> : list.data.items.length === 0 ? <Empty>Тревог нет.</Empty> : (
        <ul class="plain-list">
          {list.data.items.map((a) => (
            <li key={a.id}>
              <span><span class={`pill sev-${a.severity}`}>{a.severity}</span> {ruleLabel[a.rule] ?? a.rule} — {a.subject}
                <br /><code class="muted">{JSON.stringify(a.details)}</code></span>
              <span class="row tight"><Time iso={a.created_at} />
                {a.acknowledged_by === null && <button class="ghost" onClick={() => post(`/mod/alerts/${a.id}/ack`).then(list.reload, setError)}>Разобрано</button>}</span>
            </li>
          ))}
        </ul>
      )}
    </Fragment>
  );
}

function AuditTab() {
  const [archive, setArchive] = useState(false);
  const list = useLoad(() => get<Page<Audit>>(`/admin/audit?limit=50${archive?"&archive=1":""}`), [archive]);
  const [clearing, setClearing] = useState(false);
  const [notice, setNotice] = useState("");
  const [check, setCheck] = useState<{ ok: boolean; checked: number; broken_at: number } | null>(null);
  const [error, setError] = useState<unknown>(null);
  return (
    <Fragment>
      <div class="row">
        <button class="ghost" disabled={clearing || !list.data?.items.length} onClick={async()=>{
          if(clearing||!confirm("Очистить отображаемый журнал? Записи будут скрыты только для вас. Архив и проверка целостности сохранятся."))return;
          setClearing(true);setError(null);
          try{await post("/admin/audit/clear");setArchive(false);setCheck(null);list.reload();setNotice("Журнал очищен. Новые действия, включая эту очистку, отображаются как обычно. Предыдущие записи доступны в архиве.");}catch(e){setError(e);}finally{setClearing(false);}
        }}>{clearing?"Очистка…":"Очистить журнал"}</button>
        <button class="ghost" onClick={() => get<{ ok: boolean; checked: number; broken_at: number }>("/admin/audit/verify").then(setCheck, setError)}>Проверить целостность журнала</button>
        {check && (check.ok
          ? <span role="status">Цепочка цела, проверено записей: {check.checked}.</span>
          : <span class="error" role="alert">Журнал изменён задним числом начиная с записи #{check.broken_at}.</span>)}
      </div>
      <label class="row"><input type="checkbox" checked={archive} onChange={e=>setArchive(e.currentTarget.checked)}/>Показать архив</label>
      <p class="muted">Очистка скрывает старые записи из вашего списка. Проверка целостности всегда проверяет весь журнал.</p>
      {notice&&<p role="status">{notice}</p>}
      <ErrorLine error={error ?? list.error} />
      {!list.data ? <Loading /> : list.data.items.length === 0 ? <Empty>Записей нет.</Empty> : (
        <div class="table-scroll" tabIndex={0} role="region" aria-label="Audit log"><table class="tx">
          <thead><tr><th scope="col">Когда</th><th scope="col">Кто</th><th scope="col">Действие</th><th scope="col" class="num">Код</th></tr></thead>
          <tbody>
            {list.data.items.map((a) => (
              <tr key={a.id}>
                <td><Time iso={a.created_at} /></td>
                <td><a href={`/admin?tab=users&user=${a.actor_id}`}>#{a.actor_id}</a> <span class="muted">{a.actor_role} · {a.ip}</span></td>
                <td><code>{a.action}</code>{a.target && <span class="muted"> {a.target}</span>}</td>
                <td class="num">{a.status}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </Fragment>
  );
}

function StaffSecurityTab({isAdmin}:{isAdmin:boolean}) {
 const [input,setInput]=useState("");
 const [id,setID]=useState(0);
 return <section><h2>Журнал безопасности</h2><p class="muted">{isAdmin?"Все пользователи или журнал выбранного аккаунта. Очистка скрывает события из списка и сохраняет их для проверок безопасности.":"Введите ID пользователя, чтобы открыть и очистить его журнал."}</p><form class="row" onSubmit={e=>{e.preventDefault();setID(Number(input))}}>
 <label>ID пользователя<input type="number" min="1" step="1" required value={input} onInput={e=>setInput(e.currentTarget.value)}/></label>
 <button class="primary">Открыть журнал</button>{isAdmin&&<button type="button" class="ghost" onClick={()=>{setInput("");setID(0)}}>Все пользователи</button>}</form>{(isAdmin||id>0)&&<StaffSecurityList key={id} id={id}/>}</section>;
}
function StaffSecurityList({id}:{id:number}) {
 const endpoint=id>0?`/mod/users/${id}/security-events`:"/admin/security-events";
 const list=useLoad(()=>get<Page<{id:number;user_id?:number;type:string;created_at:string}>>(`${endpoint}?limit=50`),[id]);
 const [busy,setBusy]=useState(false); const [error,setError]=useState<unknown>(null);
 const [notice,setNotice]=useState("");
 return <section><h3>{id>0?`Пользователь #${id}`:"Все пользователи"}</h3><button class="ghost" disabled={busy||!list.data?.items.length} onClick={async()=>{
 if(busy||!confirm(`${id>0?"Очистить журнал этого пользователя?":"Очистить журнал безопасности всех пользователей?"} События останутся в базе для проверок безопасности.`))return;
 setBusy(true);setError(null);try{await post(`${endpoint}/clear`);list.reload();setNotice("Журнал безопасности очищен.")}catch(e){setError(e)}finally{setBusy(false)}
 }}>{busy?"Очистка…":"Очистить журнал"}</button>{notice&&<p role="status">{notice}</p>}<ErrorLine error={error??list.error}/>{!list.data?<Loading/>:list.data.items.length===0?<Empty>Событий нет.</Empty>:<ul class="plain-list">{list.data.items.map(e=><li key={e.id}><span>{e.user_id&&<a href={`/admin?tab=users&user=${e.user_id}`}>#{e.user_id} · </a>}{eventLabel[e.type]??e.type}</span><Time iso={e.created_at}/></li>)}</ul>}</section>;
}
import { AccountLabelEditor } from "./account-labels.js";

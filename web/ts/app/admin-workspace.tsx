import { Fragment, h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { can } from "./session.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";

const labels = {
  users: "Пользователей", users_new_24h: "Новых за сутки", users_new_7d: "Новых за неделю",
  active_24h: "Заходили за сутки", banned: "Заблокировано",
  posts_24h: "Записей за сутки", comments_24h: "Комментариев за сутки",
  messages_24h: "Сообщений за сутки", open_reports: "Открытых жалоб",
  open_alerts: "Тревог детектора", new_vulnerability_reports: "Новых сообщений об уязвимостях",
  scheduled_posts_pending: "Отложенных записей", documents: "Документов", paid_kopecks_30d: "Оплачено за 30 дней",
  mean_latency_ms: "Средняя задержка API", errors_5xx: "Ошибок API с запуска",
  websockets: "Активных WebSocket", disk: "Свободно на диске", database: "База данных"
};
type Metric = keyof typeof labels;
const metrics = Object.keys(labels) as Metric[];
const systemMetrics: Metric[] = ["mean_latency_ms", "errors_5xx", "websockets", "disk", "database"];
const activity = [["Регистрации", "users_new_24h"], ["Публикации", "posts_24h"],
  ["Комментарии", "comments_24h"], ["Сообщения", "messages_24h"]] as const;
type Values = Partial<Record<Metric, number>>;
interface System {
  mean_latency_ms: number;
  errors_5xx: number;
  websockets: number;
  database_ok: boolean;
  media_disk?: { free: number; low: boolean } | null;
}
interface Sample { values: Values; at: Date; previous: Values; lowDisk: boolean }
interface Layout { name: string; order: Metric[]; wide: Metric[]; hidden: Metric[] }
interface Preferences { layouts: Layout[]; active: number; interval: number }

function baseLayout(name: string): Layout {
  return { name, order: metrics, wide: [], hidden: [] };
}

function restore(key: string): Preferences {
  const fallback = { layouts: [baseLayout("Обзор")], active: 0, interval: 30 };
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const value: Preferences = JSON.parse(raw);
    if (!Array.isArray(value.layouts) || !value.layouts.length) return fallback;
    function valid(keys: Metric[]) {
      if (!Array.isArray(keys)) return [];
      return [...new Set(keys.filter(k => metrics.includes(k)))];
    }
    const layouts = value.layouts.slice(0, 6).map(item => ({
      name: item.name.trim().slice(0, 36) || "Сводка",
      order: [...new Set([...valid(item.order), ...metrics])],
      wide: valid(item.wide),
      hidden: valid(item.hidden)
    }));
    return { layouts, active: Number.isInteger(value.active) && layouts[value.active] ? value.active : 0,
      interval: [0, 15, 30, 60].includes(value.interval) ? value.interval : 30 };
  } catch { return fallback; }
}

function display(key: Metric, value: number | undefined): string {
  if (value == null) return "—";
  if (key === "database") return value ? "В норме" : "Недоступна";
  if (key === "paid_kopecks_30d") return (value / 100).toLocaleString("ru", { style: "currency", currency: "RUB" });
  if (key === "disk") return (value / 1073741824).toLocaleString("ru", { maximumFractionDigits: 1 }) + " ГБ";
  if (key === "mean_latency_ms") return value.toLocaleString("ru", { maximumFractionDigits: 1 }) + " мс";
  return value.toLocaleString("ru");
}

function destination(key: Metric) {
  if (key === "open_reports" && can("reports.read")) return "/admin?tab=reports";
  if (key === "open_alerts" && can("security.read")) return "/admin?tab=alerts";
  if (systemMetrics.includes(key)) return "/admin?tab=system";
  if (key === "paid_kopecks_30d" && can("finance.manage")) return "/admin?tab=monetization";
  return undefined;
}

function useSamples(seconds: number, includeSystem: boolean) {
  const [sample, setSample] = useState<Sample | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let timer: number | undefined;
    let controller: AbortController | undefined;
    const poll = async () => {
      if (document.hidden || controller) return;
      window.clearTimeout(timer);
      const current = new AbortController();
      controller = current;
      const timeout = window.setTimeout(() => current.abort(), 14000);
      setLoading(true);
      const [stats, system] = await Promise.allSettled([
        get<Values>("/admin/stats", current.signal),
        includeSystem ? get<System>("/admin/system", current.signal) : Promise.resolve(undefined)
      ]);
      window.clearTimeout(timeout);
      if (controller !== current) return;
      controller = undefined;
      setLoading(false);
      if (stats.status === "rejected") setError(stats.reason);
      else {
        const values = stats.value;
        const health = system.status === "fulfilled" ? system.value : undefined;
        if (health) {
          values.database = Number(health.database_ok);
          values.disk = health.media_disk?.free;
          values.mean_latency_ms = health.mean_latency_ms;
          values.errors_5xx = health.errors_5xx;
          values.websockets = health.websockets;
        }
        setSample(last => ({ values, previous: last?.values ?? {}, at: new Date(), lowDisk: !!health?.media_disk?.low }));
        setError(system.status === "rejected" ? system.reason : null);
      }
      if (seconds) timer = window.setTimeout(poll, seconds * 1000);
    };
    const stop = () => {
      window.clearTimeout(timer);
      controller?.abort();
      controller = undefined;
    };
    const visibility = () => {
      if (document.hidden) { stop(); setLoading(false); }
      else if (seconds || !sample) void poll();
    };
    void poll();
    document.addEventListener("visibilitychange", visibility);
    return () => { stop(); document.removeEventListener("visibilitychange", visibility); };
  }, [seconds, includeSystem, tick]);
  return { sample, loading, error, refresh: () => setTick(n => n + 1) };
}

function toggle(ids: Metric[], key: Metric) {
  return ids.includes(key) ? ids.filter(k => k !== key) : [...ids, key];
}

export function StatsTab({ user }: { user: number }) {
  const storage = "socialnet-dashboard-v1:" + user;
  const [prefs, setPrefs] = useState<Preferences>(() => restore(storage));
  const [temporary, setTemporary] = useState(false);
  const [draft, setDraft] = useState<Layout | null>(null);
  const [newName, setNewName] = useState("");
  const drag = useRef<Metric | null>(null);
  const [hover, setHover] = useState<Metric | null>(null);
  const current = prefs.layouts[prefs.active];
  const layout = draft ?? current;
  const allowed = layout.order.filter(k => !systemMetrics.includes(k) || can("system.read"));
  const visible = allowed.filter(k => !layout.hidden.includes(k));
  const { sample, loading, error, refresh } = useSamples(prefs.interval, visible.some(k => systemMetrics.includes(k)));
  const d = sample?.values;
  function persist(next: Preferences) {
    setPrefs(next);
    try { localStorage.setItem(storage, JSON.stringify(next)); setTemporary(false); }
    catch { setTemporary(true); }
  }
  function move(from: Metric, to: Metric) {
    if (!draft || from === to) return;
    const order = [...layout.order];
    const index = order.indexOf(to);
    order.splice(order.indexOf(from), 1);
    order.splice(index, 0, from);
    setDraft({ ...layout, order });
  }
  function save(copy: boolean) {
    const name = (copy ? newName : layout.name).trim();
    if (!draft || !name || !visible.length) return;
    const updated = { ...draft, name };
    const layouts = copy ? [...prefs.layouts, updated] : prefs.layouts.map((l, i) => i === prefs.active ? updated : l);
    persist({ ...prefs, layouts, active: copy ? layouts.length - 1 : prefs.active });
    setDraft(null);
  }
  return <section class="workspace" aria-label="Рабочее пространство">
    <div class="workspace-toolbar">
      <label>Рабочее пространство<select value={prefs.active} disabled={!!draft}
        onChange={e => persist({ ...prefs, active: Number(e.currentTarget.value) })}>
        {prefs.layouts.map((l, i) => <option key={i} value={i}>{l.name}</option>)}
      </select></label>
      <label>Автообновление<select value={prefs.interval} onChange={e => persist({ ...prefs, interval: Number(e.currentTarget.value) })}>
        <option value={0}>Вручную</option>
        {[15, 30, 60].map(n => <option key={n} value={n}>{n} сек.</option>)}
      </select></label>
      <button class="ghost" disabled={loading} onClick={refresh}>{loading ? "Обновляем…" : "Обновить"}</button>
      {!draft && <button class="primary" onClick={() => { setDraft(current); setNewName(""); }}>Настроить виджеты</button>}
    </div>
    {sample && <p class="muted workspace-time">Обновлено в {sample.at.toLocaleTimeString("ru")} · {error ? "Часть данных недоступна" : "Изменения с предыдущего обновления"}</p>}
    {temporary && <p role="status">Браузер запретил сохранение. Изменения действуют до закрытия страницы.</p>}
    <ErrorLine error={error}/>
    {draft && <section class="workspace-editor" aria-label="Предпросмотр сводки">
      <h2>Предпросмотр сводки</h2>
      <p>Перетаскивайте карточки или используйте стрелки. Изменения сохранятся в этом браузере только для вашей учётной записи.</p>
      <label>Название<input value={layout.name} maxLength={36} onInput={e => setDraft({ ...layout, name: e.currentTarget.value })}/></label>
      <div class="workspace-checks">
        {allowed.map(k => <label key={k}><input type="checkbox" checked={visible.includes(k)}
          disabled={visible.includes(k) && visible.length === 1} onChange={() => setDraft({ ...layout, hidden: toggle(layout.hidden, k) })}/>{labels[k]}</label>)}
      </div>
      <div class="row">
        <button class="primary" disabled={!layout.name.trim() || !visible.length} onClick={() => save(false)}>Сохранить</button>
        <button class="ghost" onClick={() => setDraft(null)}>Отмена</button>
        <button class="ghost" onClick={() => setDraft(baseLayout(current.name))}>Сбросить раскладку</button>
        {prefs.layouts.length > 1 && <button class="ghost danger" onClick={() => {
          if (!confirm("Удалить пространство «" + current.name + "»?")) return;
          persist({ ...prefs, active: 0, layouts: prefs.layouts.filter((_, i) => i !== prefs.active) });
          setDraft(null);
        }}>Удалить пространство</button>}
      </div>
      {prefs.layouts.length < 6 && <div class="workspace-copy">
        <label>Новое пространство<input maxLength={36} placeholder="Например, Дежурство" value={newName} onInput={e => setNewName(e.currentTarget.value)}/></label>
        <button class="ghost" disabled={!newName.trim() || !visible.length || prefs.layouts.some(l => l.name === newName.trim())}
          onClick={() => save(true)}>Сохранить копию</button>
      </div>}
    </section>}
    {!d ? !error && <Loading/> : <>
      <section class="social-activity" aria-label="Активность за сутки">
        <h2>Активность за сутки</h2>
        {activity.map(([label, key]) => <div key={key}>
          <span>{label}</span><progress aria-label={label} max={Math.max(1, ...activity.map(([, k]) => d[k] ?? 0))} value={d[key] ?? 0}/>
          <strong>{display(key, d[key])}</strong>
        </div>)}
      </section>
      <ul class="tiles workspace-grid">
        {visible.map((key, index) => {
          const href = destination(key);
          const value = d[key];
          const last = sample?.previous[key];
          const diff = value != null && last != null && key !== "database" && key !== "disk" && key !== "mean_latency_ms" ? value - last : 0;
          const attention = (["open_reports","open_alerts"].includes(key) && !!value) || (key === "database" && value === 0) || (key === "disk" && sample.lowDisk);
          const wide = layout.wide.includes(key);
          return <li key={key} data-widget={key} class={"tile" + (attention ? " attn" : "") + (wide ? " wide" : "") + (hover === key ? " over" : "")}
            draggable={!!draft} onDragStart={e => { drag.current = key; e.dataTransfer?.setData("text/plain", key); }}
            onDragOver={e => { if (drag.current) { e.preventDefault(); setHover(key); } }}
            onDragEnd={() => { drag.current = null; setHover(null); }}
            onDrop={e => { if (drag.current) { e.preventDefault(); move(drag.current, key); drag.current = null; setHover(null); } }}>
            <span class="tile-value">{display(key, value)}
              {diff !== 0 && <small class="workspace-delta">{diff > 0 ? "+" : ""}{display(key, diff)}</small>}
            </span>
            {!draft && href ? <a href={href}>{labels[key]}</a> : <span>{labels[key]}</span>}
            {draft && <div class="workspace-move">
              <button class="ghost" aria-label={"Раньше · " + labels[key]} disabled={!index} onClick={() => move(key, visible[index - 1])}>←</button>
              <button class="ghost" aria-label={"Позже · " + labels[key]} disabled={index === visible.length - 1} onClick={() => move(key, visible[index + 1])}>→</button>
              <button class="ghost" aria-label={(wide ? "Сузить · " : "Расширить · ") + labels[key]}
                onClick={() => setDraft({ ...layout, wide: toggle(layout.wide, key) })}>{wide ? "Уже" : "Шире"}</button>
            </div>}
          </li>;
        })}
      </ul>
    </>}
  </section>;
}

interface Policy { mode: "balanced" | "recent" | "diverse"; rollout: number; revision: number }
const modes = [
  ["balanced", "Основной алгоритм", "Учитывает интересы, давность и популярность публикаций."],
  ["recent", "Сначала свежие", "Показывает новые публикации первыми внутри страницы рекомендаций."],
  ["diverse", "Больше разных авторов", "Реже показывает несколько публикаций одного автора или сообщества подряд."]
] as const;

export function RecommendationPanel() {
  const resource = useLoad(() => get<Policy>("/admin/recommendations"), []);
  const [draft, edit] = useState<Policy | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const value = draft ?? resource.data;
  const manage = can("system.manage");
  async function save() {
    if (!value || busy || !manage) return;
    setBusy(true); setError(null); setSaved(false);
    try {
      resource.set(await put<Policy>("/admin/recommendations", value));
      edit(null); setSaved(true);
    } catch (e) { setError(e); }
    finally { setBusy(false); }
  }
  if (!value) return resource.error ? <ErrorLine error={resource.error}/> : <Loading/>;
  return <section class="workspace-policy">
    <h2>Рекомендации ленты</h2>
    <p>Изменяется порядок публикаций во вкладке рекомендаций. Настройки приватности, блокировки и скрытые темы продолжают действовать.</p>
    <fieldset disabled={busy || !manage}><legend>Эксперимент с порядком выдачи</legend>
      {modes.map(([mode, name, hint]) => <label key={mode} class="workspace-mode">
        <input type="radio" name="policy-mode" checked={value.mode === mode}
          onChange={() => { setSaved(false); edit({ ...value, mode, rollout: 0 }); }}/>
        <span><strong>{name}</strong><small>{hint}</small></span>
      </label>)}
      {value.mode !== "balanced" && <label>Доля аудитории · {value.rollout} %
        <input type="range" min={0} max={100} step={1} value={value.rollout}
          onInput={e => { setSaved(false); edit({ ...value, rollout: Number(e.currentTarget.value) }); }}/>
      </label>}
    </fieldset>
    <p>{value.rollout ? "Остальные пользователи останутся на основном алгоритме. При расширении группы текущие участники сохранят вариант." : "Все пользователи видят основной алгоритм."}</p>
    <ErrorLine error={error ?? resource.error}/>
    {saved && <p role="status">Настройки рекомендаций сохранены.</p>}
    <div class="row">
      {manage && <button class="primary" disabled={busy || !draft} onClick={save}>Применить</button>}
      <button class="ghost" disabled={busy} onClick={() => { edit(null); setSaved(false); setError(null); resource.reload(); }}>Загрузить текущие настройки</button>
    </div>
  </section>;
}

import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post, put } from "./api.js";
import { translate as t, useLocale } from "./i18n.js";
import { can, me, setMe, useMe } from "./session.js";
import { ErrorLine, Loading, Time, useLoad } from "./ui.js";

interface Entry {query: string; created_at: string}
const endpoint = "/search/history";

export function rememberSearch(input: string) {
  const query = input.trim();
  const size = Array.from(query).length;
  if (me()?.search_history_enabled && size >= 2 && size <= 64) {
    // Search stays available if the optional history service is offline.
    void post(endpoint, {query}).catch(() => {});
  }
}

function HistoryList({path}: {path: string}) {
  const {data, error} = useLoad(() => get<{items: Entry[]}>(path), [path]);
  if (error) return <ErrorLine error={error}/>;
  if (!data) return <Loading/>;
  if (!data.items.length) return <p class="muted">{t("history.empty")}</p>;
  return <ol class="staff-records" style={{maxHeight:"21rem", overflow:"auto", overflowWrap:"anywhere"}}>
    {data.items.map((item, i) => <li key={i}><strong dir="auto">{item.query}</strong> <Time iso={item.created_at}/></li>)}
  </ol>;
}

export function SearchHistorySettings() {
  useLocale();
  const user = useMe();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(() => new URLSearchParams(location.search).get("history") === "1");
  if (!user) return null;
  const enabled = !!user.search_history_enabled;
  async function change() {
    if (busy || (enabled && !confirm(t("history.confirm")))) return;
    setBusy(true);
    setError(null);
    try {
      await put(endpoint, {enabled: !enabled});
      const current = me();
      if (current && current.id === user?.id) setMe({...current, search_history_enabled: !enabled});
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  return <details open={open} class="search-section" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>{t("history.title")} · {t(enabled ? "history.on" : "history.off")}</summary>
    <p class="muted">{t("history.notice")}</p>
    <button class="ghost" disabled={busy} onClick={change}>{t(enabled ? "history.stop" : "history.start")}</button>
    <ErrorLine error={error}/>
    {open && enabled && <HistoryList key={user.id} path={endpoint}/>}
  </details>;
}

// The overview remains anonymous. Reviewed, opt-in searches are separate.
type Totals = {suppressed:boolean; accounts_min:number; searches_min:number};
export function SearchStatistics() {
  const user = useMe();
  if (user?.role !== "admin" || !can("users.read")) return null;
  return <SearchTotals key={user.id}/>;
}

function SearchTotals() {
  const english = useLocale() === "en";
  const {data,error} = useLoad(() => get<Totals>("/staff/search/statistics"), []);
  return <section class="search-section" aria-labelledby="search-totals">
    <h3 id="search-totals">{english ? "Saved searches · 30 days" : "Сохранённые запросы · 30 дней"}</h3>
    {error ? <ErrorLine error={error}/> : !data ? <Loading/> : data.suppressed ?
      <p class="muted">{english ? "Too few accounts to show anonymous totals." : "Недостаточно аккаунтов для обезличенной статистики."}</p> :
      <p><strong>{data.searches_min}+</strong> {english ? "searches" : "запросов"} · <strong>{data.accounts_min}+</strong> {english ? "accounts" : "аккаунтов"}</p>}
    <p class="muted">{english ? "Site-wide figures. Groups smaller than five are hidden. Totals are rounded down to multiples of five." :
      "По всему сайту. Группы меньше пяти аккаунтов скрыты. Итоги округлены вниз до кратного пяти."}</p>
  </section>;
}

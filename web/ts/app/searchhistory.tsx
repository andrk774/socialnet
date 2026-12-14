import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { del, get, post, put } from "./api.js";
import { translate as t, useLocale } from "./i18n.js";
import { can, me, setMe, useMe } from "./session.js";
import { ErrorLine, Loading, Time, useLoad } from "./ui.js";

interface Entry {query: string; created_at: string}
interface Review {id: string; subject_id: number; expires_at: string}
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

const reviews = "/staff/private/reviews";
function revoke(review: Review) { return del(reviews + "/" + review.id); }

export function AdminSearchHistory({id}: {id: number}) {
  useLocale();
  const user = useMe();
  if (user?.role !== "admin" || !can("users.read") || !can("private.search.read")) return null;
  return <ReviewForm key={user.id + ":" + id} id={id}/>;
}

function ReviewForm({id}: {id: number}) {
  const active = useRef<Review|null>(null);
  const mounted = useRef(true);
  const [review, setReview] = useState<Review|null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => () => {
    mounted.current = false;
    if (active.current) void revoke(active.current).catch(() => {});
  }, []);
  useEffect(() => {
    if (!review) return;
    const timer = setTimeout(() => {
      active.current = null;
      setReview(null);
    }, Math.max(0, Date.parse(review.expires_at) - Date.now()));
    return () => clearTimeout(timer);
  }, [review]);
  async function open(e: Event) {
    e.preventDefault();
    if (busy || reason.trim().length < 10) return;
    setBusy(true);
    setError(null);
    try {
      const r = await post<Review>(reviews, {subject_id: id, scope: "search", reason: reason.trim()});
      if (!mounted.current || r.subject_id !== id) { await revoke(r); return; }
      active.current = r;
      setReason("");
      setReview(r);
    } catch (e) { setError(e); } finally { setBusy(false); }
  }
  async function close() {
    if (!active.current) return;
    const r = active.current;
    active.current = null;
    setReview(null);
    try { await revoke(r); } catch (e) { setError(e); }
  }
  return <section class="staff-panel">
    <h3>{t("history.title")}</h3>
    <ErrorLine error={error}/>
    {review ? <div>
      <button class="ghost" onClick={close}>{t("history.close")}</button>
      <HistoryList key={review.id} path={reviews + "/" + review.id + "/search"}/>
    </div> : <form class="staff-review-form" onSubmit={open}>
      <p class="muted">{t("history.audit")}</p>
      <label>{t("history.reason")}<textarea required minLength={10} maxLength={1000} value={reason}
        onInput={e => setReason(e.currentTarget.value)}/></label>
      <button class="primary" disabled={busy || reason.trim().length < 10}>{t("history.view")}</button>
    </form>}
  </section>;
}

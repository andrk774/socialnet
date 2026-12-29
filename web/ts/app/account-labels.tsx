import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";

interface AccountLabel { id: number; kind: "" | "team" | "service"; is_bot: boolean; verified?:boolean }
const cache = new Map<number, {value: AccountLabel; until: number}>();
const pending = new Map<number, {resolve: (v: AccountLabel) => void; reject: (e: unknown) => void}[]>();
let scheduled = false;
const changed = "socialnet-account-labels-changed";
window.addEventListener(changed,()=>cache.clear());
function lookup(id: number): Promise<AccountLabel> {
  const hit = cache.get(id);
  if (hit && hit.until > Date.now()) return Promise.resolve(hit.value);
  return new Promise((resolve, reject) => {
    pending.set(id, [...(pending.get(id) || []), {resolve, reject}]);
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => {
      scheduled = false;
      const batch = [...pending.entries()]; pending.clear();
      for (let i = 0; i < batch.length; i += 100) {
        const part = batch.slice(i, i + 100);
        get<{items: AccountLabel[]}>("/account-labels?ids=" + part.map(([id]) => id).join(",")).then(data => {
          for (const [id, waiters] of part) {
            const value = data.items.find(v => v.id === id) || {id, kind: "", is_bot: false};
            if (cache.size > 1000) cache.clear();
            cache.set(id, {value, until: Date.now() + 30000});
            waiters.forEach(w => w.resolve(value));
          }
        }, e => part.forEach(([, waiters]) => waiters.forEach(w => w.reject(e))));
      }
    }, 15);
  });
}

export function useAccountLabel(id?: number) {
  const [value, setValue] = useState<AccountLabel>();
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    setValue(undefined); setError(false);
    if (!id) return;
    const refresh = () => lookup(id).then(v => { if (live) { setValue(v); setError(false); } }, () => { if (live) { setValue(undefined); setError(true); } });
    void refresh();
    const timer = setInterval(refresh, 31000);
    window.addEventListener(changed, refresh);
    return () => { live = false; clearInterval(timer); window.removeEventListener(changed, refresh); };
  }, [id]);
  return {value, error};
}

export function AccountBadge({id, compact = false}: {id?: number; compact?: boolean}) {
  const {value} = useAccountLabel(id);
  if (!value || value.id!==id || (!value.kind && !value.is_bot && !value.verified)) return null;
  const label = value.kind === "team" ? "Команда SocialNet" : "Сервис SocialNet";
  return <span class="account-labels">{value.verified&&<a class="account-label verified-page" href="/settings?tab=verification" title="Принадлежность страницы подтверждена администрацией SocialNet" aria-label="Страница подтверждена в SocialNet"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="9" fill="currentColor"/><path d="m5 10 3 3 7-7" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>{!compact&&"Страница подтверждена"}</a>}{value.kind && <span class={"account-label" + (compact ? " compact" : "")} title={label} aria-label={label}><svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="m10 0 3 2 3.5.5.8 3.5L20 10l-2.7 3-.8 3.5-3.5.5-3 3-3-3-3.5-.5-.8-3.5L0 10l2.7-4 .8-3.5L7 2Z"/><path d="m5.7 10 2.7 2.7 5.8-6" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>{!compact && label}</span>}{value.is_bot && <span class="account-label bot">Бот</span>}</span>;
}

export function AccountSubtitle({id}: {id?: number}) {
  const {value} = useAccountLabel(id);
  if (!value || value.id!==id) return null;
  return value.kind === "service" ? <small>Сервисные уведомления</small> : value?.kind === "team" ? <small>Команда SocialNet</small> : value?.is_bot ? <small>Автоматический помощник</small> : null;
}

export function AccountLabelEditor({id}: {id: number}) {
  const {value, error} = useAccountLabel(id);
  const [kind, setKind] = useState(""); const [busy, setBusy] = useState(false); const [status, setStatus] = useState("");
  useEffect(() => { if (value) setKind(value.kind); }, [value?.kind, id]);
  async function save() {
    setBusy(true); setStatus("");
    try {
      await put(`/admin/users/${id}/account-label`, {kind});
      cache.delete(id); window.dispatchEvent(new Event(changed));
      setStatus("Отметка аккаунта сохранена.");
    } catch { setStatus("Не удалось сохранить отметку. Проверьте соединение и права администратора."); }
    finally { setBusy(false); }
  }
  return <section class="account-label-editor"><h3>Официальный аккаунт <AccountBadge id={id}/></h3><p>Отметка видна пользователям и не изменяет права доступа. «Бот» определяется типом аккаунта автоматически.</p>{error ? <p role="alert">Не удалось загрузить отметку. Обновите страницу.</p> : <><label>Статус аккаунта <select value={kind} disabled={busy || !value} onChange={e => setKind(e.currentTarget.value)}><option value="">Без официальной отметки</option><option value="team">Команда SocialNet</option><option value="service">Сервис SocialNet</option></select></label><button disabled={busy || !value || kind === value.kind} onClick={save}>{busy ? "Сохранение…" : "Сохранить отметку"}</button></>}<p role="status">{status}</p></section>;
}

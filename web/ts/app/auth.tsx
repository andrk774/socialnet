import {useNetwork} from "./network.js";
import { tr, translate, useLocale } from "./i18n.js";
import { LanguagePicker } from "./localization.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useId, useState } from "../vendor/preact/hooks.js";
import { ApiError, login, register, verify2FA } from "./api.js";
import { ConsentChecks, noConsents } from "./legal.js";
import { ErrorLine } from "./ui.js";
import { QRLoginBox } from "./qrlogin.js";

export type Registration = Parameters<typeof register>[0];

// Accept pasted profile handles. Never transliterate look-alike letters or join two words.
function cleanUsername(raw: string) {
  return raw.replace(/^[\s\u200B-\u200F\u2060]+|[\s\u200B-\u200F\u2060]+$/gu, "").replace(/^@(?=[A-Za-z0-9_])/, "");
}

function usernameProblem(name: string) {
  if (/\p{Script=Cyrillic}/u.test(name)) return "auth.username.cyrillic";
  if (/[\s\p{Cf}]/u.test(name)) return "auth.username.spaces";
  if (/[^a-zA-Z0-9_]/.test(name)) return "auth.username.characters";
  if (name.length < 3 || name.length > 32) return "auth.username.length";
  if (/^bot[0-9]+$/i.test(name)) return "auth.username.reserved";
  return "";
}

export function RegistrationForm({onSubmit, busy, error}: {
  onSubmit: (fields: Registration) => void;
  busy: boolean;
  error: unknown;
}) {
  const [consents, setConsents] = useState(noConsents);
  const [problem, setProblem] = useState("");
  const [dismissed, setDismissed] = useState<unknown>(null);
  const hint = useId();
  const ready = consents.age_confirmed && consents.accept_terms && consents.pd_consent;
  const conflict = error instanceof ApiError && error.status === 409
    ? error.fields.username ? tr("Это имя пользователя уже занято.")
    : error.fields.email ? tr("Эта почта уже зарегистрирована.") : null
    : null;
  return (
    <form class="auth-form" onInput={() => { if (error && conflict) setDismissed(error); }} onSubmit={e => {
      e.preventDefault();
      if (!ready || busy) return;
      const input = e.currentTarget.elements.namedItem("username") as HTMLInputElement;
      const username = cleanUsername(input.value);
      input.value = username;
      const issue = usernameProblem(username);
      setProblem(issue);
      if (issue) { input.focus(); return; }
      // Read what the browser actually shows, including autofill without input events.
      const data = new FormData(e.currentTarget);
      const value = (key: string) => String(data.get(key) ?? "");
      onSubmit({ username, first_name: value("first_name"), last_name: value("last_name"),
        email: value("email"), password: value("password"), ...consents });
    }}>
      <fieldset disabled={busy}>
        <legend class="sr-only">{tr("Регистрация")}</legend>
        <div class="row">
          <label>{tr("Имя")}<input name="first_name" autoComplete="given-name" required maxLength={64} /></label>
          <label>{tr("Фамилия")}<input name="last_name" autoComplete="family-name" maxLength={64} /></label>
        </div>
        <label>
          <span id={hint + "-label"}>{tr("Имя пользователя")}</span>
          <input name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellcheck={false}
            placeholder={translate("auth.username.example")} required
            aria-labelledby={hint + "-label"} aria-describedby={hint} aria-invalid={!!problem}
            onInput={e => { if (problem) setProblem(usernameProblem(cleanUsername(e.currentTarget.value))); }}
            onBlur={e => { e.currentTarget.value = cleanUsername(e.currentTarget.value); }} />
          <small id={hint} class={problem ? "error" : "muted"} aria-live="polite">
            {translate(problem || "auth.username.hint")}
          </small>
        </label>
        <label>{tr("Почта")}<input name="email" type="email" autoComplete="email" required /></label>
        <label>{tr("Пароль")}<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
        <ConsentChecks value={consents} onChange={setConsents} />
      </fieldset>
      {conflict ? error !== dismissed && <p class="error" role="alert">{conflict}</p> : <ErrorLine error={error} />}
      <button class="primary wide" disabled={busy || !ready}>{tr("Создать аккаунт")}</button>
    </form>
  );
}

export function AuthPage() {
  useLocale();
  const design=useNetwork();
  const [identity,setIdentity]=useState<{local:boolean;providers:{id:string;label:string;url:string}[]}|null>(null);
  useEffect(()=>{fetch("/api/v1/auth/providers",{credentials:"same-origin"}).then(r=>{if(!r.ok)throw new Error("Не удалось получить способы входа");return r.json();}).then(setIdentity).catch(setError);},[]);
  const [mode, setMode] = useState<"login" | "register">(()=>new URLSearchParams(location.search).get("mode")==="register"?"register":"login");
  const [mfa, setMfa] = useState<string | null>(null);
  const [qr, setQr] = useState(false);
  const [f, setF] = useState({ email: "", password: "", code: "" });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const field = (k: keyof typeof f) => ({ value: f[k], onInput: (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value }) });

  async function submit(registration?: Registration) {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      if (mfa) await verify2FA(mfa, f.code.trim());
      else if (registration) await register(registration);
      else { const r = await login(f.email, f.password); if (r.mfa_token) setMfa(r.mfa_token); }
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  return (
    <main class="auth auth-landing" id="main" tabIndex={-1}><section class="auth-entry">
      <LanguagePicker/><div class="auth-brand">{design.name}<span>{design.tagline||tr("На связи с важным")}</span></div>
      <h1 class="auth-headline">{tr("Ваши люди.")}<br />{tr("Ваши истории.")}</h1>
      <p class="auth-lead">{tr("Общайтесь, делитесь моментами и находите то, что вам близко.")}</p>
      {!identity && <div class="auth-pending" role="status" aria-live="polite"><span class="auth-loading-mark" aria-hidden="true"/><p>{tr(error ? "Не удалось загрузить способы входа." : "Готовим вход в SocialNet…")}</p><ErrorLine error={error}/>{error && <button class="ghost" onClick={()=>location.reload()}>{tr("Повторить")}</button>}</div>}
      {identity?.local && (qr ? <QRLoginBox onCancel={() => setQr(false)} /> : mode === "register" ? (
        <RegistrationForm onSubmit={submit} busy={busy} error={error} />
      ) : <form class="auth-form" onSubmit={e => { e.preventDefault(); void submit(); }}>
        {mfa ? (
          <label>{tr("Код из приложения или резервный код")}
            <input {...field("code")} inputMode="numeric" autoComplete="one-time-code" autoFocus required />
          </label>
        ) : (
          <fieldset>
            <legend class="sr-only">{tr("Вход")}</legend>
            <label>{tr("Почта")}<input {...field("email")} type="email" autoComplete="email" required /></label>
            <label>{tr("Пароль")}<input {...field("password")} type="password" autoComplete="current-password" minLength={8} maxLength={128} required /></label>
          </fieldset>
        )}
        <ErrorLine error={error} />
        <button class="primary wide" disabled={busy}>{tr(mfa ? "Подтвердить" : "Войти")}</button>
      </form>)}
      {identity?.providers.map(p=><a class="primary wide" data-external style={p.id==="mango"?"display:block;background:#ffdf29;color:#171717;text-align:center;border-radius:12px;margin-top:12px;padding:14px;text-decoration:none":""} href={p.url}>{p.label}</a>)}
      {identity?.local && !mfa && !qr && (
        <p class="auth-switch">
          {tr(mode === "login" ? "Ещё нет аккаунта?" : "Уже есть аккаунт?")}{" "}
          <button class="link" disabled={busy} onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(null); }}>
            {tr(mode === "login" ? "Зарегистрироваться" : "Войти")}
          </button>
        </p>
      )}
      {identity?.local && mode === "login" && !mfa && !qr && <p class="auth-switch"><button class="link" onClick={() => setQr(true)}>{tr("Вход по QR-коду с телефона")}</button></p>}
      {identity?.local && mode === "login" && !mfa && !qr && <p class="auth-switch"><a href="/forgot-password">{tr("Забыли пароль?")}</a></p>}
      <p class="legal-links muted"><a href="/legal/terms">{tr("Соглашение")}</a> · <a href="/legal/privacy">{tr("Персональные данные")}</a> · <a href="/legal-info">Все правила</a> · <a href="/help">Помощь</a></p>
    </section><aside class="auth-art" aria-hidden="true"><img class="auth-people" src="/static/login-people.png" alt="" width="1254" height="1254" fetchPriority="high" /><p>{tr("Всё начинается")}<br />{tr("с общения.")}</p></aside></main>
  );
}

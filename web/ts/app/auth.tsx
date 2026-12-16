import {useNetwork} from "./network.js";
import { tr, useLocale } from "./i18n.js";
import { LanguagePicker } from "./localization.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { login, register, verify2FA } from "./api.js";
import { ConsentChecks, noConsents } from "./legal.js";
import { ErrorLine } from "./ui.js";
import { QRLoginBox } from "./qrlogin.js";

export type Registration = Parameters<typeof register>[0];

export function RegistrationForm({onSubmit, busy, error}: {
  onSubmit: (fields: Registration) => void;
  busy: boolean;
  error: unknown;
}) {
  const [fields, setFields] = useState({ email: "", password: "", username: "", first_name: "", last_name: "" });
  const [consents, setConsents] = useState(noConsents);
  const field = (k: keyof typeof fields) => ({
    value: fields[k], onInput: (e: Event) => setFields({ ...fields, [k]: (e.target as HTMLInputElement).value })
  });
  const ready = consents.age_confirmed && consents.accept_terms && consents.pd_consent;
  return (
    <form class="auth-form" onSubmit={e => {
      e.preventDefault();
      if (ready && !busy) onSubmit({ ...fields, ...consents });
    }}>
      <fieldset disabled={busy}>
        <legend class="sr-only">{tr("Регистрация")}</legend>
        <div class="row">
          <label>{tr("Имя")}<input {...field("first_name")} autoComplete="given-name" required maxLength={64} /></label>
          <label>{tr("Фамилия")}<input {...field("last_name")} autoComplete="family-name" maxLength={64} /></label>
        </div>
        <label>{tr("Имя пользователя")}<input {...field("username")} autoComplete="username" pattern="[A-Za-z0-9_]{3,32}" required title={tr("3–32 символа: латиница, цифры, _")} /></label>
        <label>{tr("Почта")}<input {...field("email")} type="email" autoComplete="email" required /></label>
        <label>{tr("Пароль")}<input {...field("password")} type="password" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
        <ConsentChecks value={consents} onChange={setConsents} />
      </fieldset>
      <ErrorLine error={error} />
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

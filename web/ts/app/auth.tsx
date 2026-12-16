import {useNetwork} from "./network.js";
import { tr, translate, useLocale } from "./i18n.js";
import { LanguagePicker } from "./localization.js";
import { h, Fragment, ComponentChildren } from "../vendor/preact/index.js";
import { useEffect, useId, useState } from "../vendor/preact/hooks.js";
import { ApiError, login, register, verify2FA } from "./api.js";
import { ConsentChecks, noConsents } from "./legal.js";
import { ErrorLine, ErrorNotice } from "./ui.js";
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

const fieldIcons = {
  mail: "M4 4.5h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2ZM3 6l9 7 9-7",
  lock: "M6 10h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Zm1 0V7a5 5 0 0 1 10 0v3",
  person: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2",
  handle: "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM16 8v6a2.5 2.5 0 0 0 5 0v-2a9 9 0 1 0-4.5 7.8",
};
function FieldIcon({name,children}:{name:keyof typeof fieldIcons; children:ComponentChildren}) {
  return <span class="sn-input">
    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
      aria-hidden="true" stroke-linecap="round" stroke-linejoin="round"><path d={fieldIcons[name]}/></svg>
    {children}
  </span>;
}

function SubmitButton({busy,disabled,label}:{busy:boolean;disabled?:boolean;label:string}) {
  return <button type="submit" class="primary wide sn-submit" disabled={busy || disabled} aria-busy={busy}>
    {busy && <span class="sn-submit-spinner" aria-hidden="true"/>}{label}
  </button>;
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
          <label>{tr("Имя")}<FieldIcon name="person"><input placeholder={tr("Анна")} name="first_name" autoComplete="given-name" required maxLength={64} /></FieldIcon></label>
          <label>{tr("Фамилия")}<FieldIcon name="person"><input placeholder={tr("Иванова")} name="last_name" autoComplete="family-name" maxLength={64} /></FieldIcon></label>
        </div>
        <label>
          <span id={hint + "-label"}>{tr("Имя пользователя")}</span>
          <FieldIcon name="handle"><input name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellcheck={false}
            placeholder={translate("auth.username.example")} required
            aria-labelledby={hint + "-label"} aria-describedby={hint} aria-invalid={!!problem}
            onInput={e => { if (problem) setProblem(usernameProblem(cleanUsername(e.currentTarget.value))); }}
            onBlur={e => { e.currentTarget.value = cleanUsername(e.currentTarget.value); }} /></FieldIcon>
          <small id={hint} class={problem ? "error" : "muted"} aria-live="polite">
            {translate(problem || "auth.username.hint")}
          </small>
        </label>
        <label>{tr("Почта")}<FieldIcon name="mail"><input name="email" placeholder="name@example.com" type="email" autoComplete="email" required /></FieldIcon></label>
        <PasswordField fresh />
        <ConsentChecks value={consents} onChange={setConsents} />
      </fieldset>
      {conflict ? error !== dismissed && <ErrorNotice message={conflict} close={()=>setDismissed(error)}/> : <ErrorLine error={error} />}
      <SubmitButton busy={busy} disabled={!ready} label={tr("Создать аккаунт")}/>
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
  const [remember,setRemember] = useState(true);
  const [qr, setQr] = useState(false);
  const [f, setF] = useState({ email: "", password: "", code: "" });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const field = (k: keyof typeof f) => ({ value: f[k], onInput: (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value }) });

  async function submit(registration?: Registration) {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      if (mfa) await verify2FA(mfa, f.code.trim(), remember);
      else if (registration) await register(registration);
      else { const r = await login(f.email.trim(), f.password, remember); if (r.mfa_token) {setMfa(r.mfa_token); setF({...f,password:""});} }
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  const brand = design.name.toLowerCase() === "socialnet" ? "SocialNet" : design.name;
  const registering = mode === "register";
  function changeView(next:"login"|"register"|"qr") {
    if (busy) return;
    setMfa(null); setError(null); setQr(next === "qr");
    setMode(next === "register" ? "register" : "login");
    setF({email:f.email, password:"", code:""});
    const url = new URL(location.href);
    if (next === "register") url.searchParams.set("mode", "register");
    else url.searchParams.delete("mode");
    history.replaceState(history.state, "", url);
    // The return button can sit several screens below the first field on mobile.
    window.scrollTo(0, 0);
  }

  return (
    <main class="sn-entry" id="main" tabIndex={-1}>
      <header class="sn-entry-bar">
        <a class="sn-wordmark" href="/"><span class="sn-logo" aria-hidden="true">{design.mark}</span>{brand}</a>
        <LanguagePicker/>
      </header>
      <div class="sn-entry-stage">
        <section key={mfa?"mfa":qr?"qr":mode} class={"sn-access" + (registering ? " sn-signup" : "")} aria-busy={busy}>
          {!qr && <div class="sn-title">
            <span class="sn-logo" aria-hidden="true">{design.mark}</span>
            <h1>{mfa ? tr("Подтвердите вход") : registering ? tr("Регистрация") : translate("auth.screen.signInTo",{name:brand})}</h1>
            {!mfa && !registering && <p>{tr("Добро пожаловать!")}</p>}
          </div>}
          {!identity && <div class="auth-pending" role="status" aria-live="polite"><span class="auth-loading-mark" aria-hidden="true"/><p>{tr(error ? "Не удалось загрузить способы входа." : "Готовим вход в SocialNet…")}</p><ErrorLine error={error}/>{error && <button class="ghost" onClick={()=>location.reload()}>{tr("Повторить")}</button>}</div>}
          {identity?.local && <>
            {qr ? <QRLoginBox onCancel={() => changeView("login")}/> : registering ? (
              <RegistrationForm onSubmit={submit} busy={busy} error={error} />
            ) : <form class="auth-form" onSubmit={e => {
              e.preventDefault();
              if (!mfa && !f.email.trim()) {
                const input = e.currentTarget.querySelector<HTMLInputElement>("[name=identifier]");
                input?.setCustomValidity(tr("Введите почту или логин")); input?.reportValidity(); return;
              }
              void submit();
            }}>
              <fieldset disabled={busy}>
                <legend class="sr-only">{tr("Вход")}</legend>
                {mfa ? <label>{tr("Код из приложения или резервный код")}
                  <input {...field("code")} autoComplete="one-time-code" autoFocus required />
                </label> : <>
                  <label>{tr("Почта или логин")}
                    <FieldIcon name="mail">
                      <input {...field("email")} name="identifier" autoComplete="username" autoCapitalize="none"
                        placeholder={translate("auth.username.example")} spellcheck={false} required
                        onInput={e=>{e.currentTarget.setCustomValidity("");field("email").onInput(e);}} />
                    </FieldIcon>
                  </label>
                  <PasswordField {...field("password")} />
                  <div class="sn-options">
                    <label><input type="checkbox" checked={remember} onChange={e=>setRemember(e.currentTarget.checked)}/>{tr("Сохранить вход")}</label>
                    <a href="/forgot-password">{tr("Забыли пароль?")}</a>
                  </div>
                  {!remember && <small class="muted">{tr("Снимите галочку на чужом устройстве. Тогда вход сохранится только на время сеанса браузера.")}</small>}
                </>}
              </fieldset>
              <ErrorLine error={error} />
              <SubmitButton busy={busy} label={tr(mfa ? "Подтвердить" : "Войти")}/>
            </form>}
            {mfa ? <button class="sn-alt" disabled={busy} onClick={()=>changeView("login")}>{tr("Назад")}</button>
              : registering ? <p class="sn-return">{tr("Уже есть аккаунт?")} <button class="link" disabled={busy} onClick={()=>changeView("login")}>{tr("Войти")}</button></p>
              : <button class="sn-alt" disabled={busy} onClick={()=>changeView("register")}>{tr("Создать аккаунт")}</button>}
          </>}
          {identity && !mfa && !qr && <>
            {identity.local && (!registering || identity.providers.length>0) && <div class="sn-or">{tr(registering?"Или зарегистрируйтесь через":"Или войдите через")}</div>}
            <div class="sn-methods">
            {identity.local && !registering && <button class="sn-alt" disabled={busy} onClick={()=>changeView("qr")}>
              <svg width="21" height="21" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="8" height="8" rx="2"/><rect x="14" y="2" width="8" height="8" rx="2"/><rect x="2" y="14" width="8" height="8" rx="2"/><path d="M14 13v5h4v4m0-9v2h4m0 3v5m-8-3v3"/></svg>
              {tr("QR-код")}
            </button>}
            {identity.providers.map(p=><a key={p.id} class="sn-alt" data-external href={p.url} aria-label={p.label}>
              {p.id==="mango" ? <><span class="sn-mango" aria-hidden="true">M</span>Mango ID</> : p.label}
            </a>)}
            </div>
          </>}
          {!registering && !qr && !mfa && <p class="sn-terms">{tr("Нажимая «Войти», вы принимаете")} <a href="/legal/terms">{tr("пользовательское соглашение")}</a> {tr("и")} <a href="/legal/privacy">{tr("политику конфиденциальности")}</a></p>}
        </section>
        <a class="sn-help" href="/help">{tr("Помощь")}</a>
      </div>
    </main>
  );
}

function PasswordField({fresh=false,value,onInput}:{fresh?:boolean;value?:string;onInput?:(e:Event)=>void}) {
  const [show,setShow]=useState(false);
  return <div class="sn-password">
    <label>
      {tr("Пароль")}
      <FieldIcon name="lock">
      <input name="password" type={show?"text":"password"} value={value} onInput={onInput}
        placeholder={tr(fresh?"От 8 символов":"Введите пароль")} autoComplete={fresh?"new-password":"current-password"}
        minLength={8} maxLength={128} required />
      </FieldIcon>
    </label>
    <button type="button" aria-label={tr(show?"Скрыть пароль":"Показать пароль")} onClick={()=>setShow(!show)}>
      <svg width="21" height="21" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M2 12Q12 -4 22 12Q12 28 2 12Z"/><circle cx="12" cy="12" r="3"/>{show&&<path d="M3 3l18 18"/>}</svg>
    </button>
  </div>;
}

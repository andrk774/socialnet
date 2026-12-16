import { useNetwork } from "./network.js";
import { tr, translate, useLocale } from "./i18n.js";
import { LanguagePicker } from "./localization.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useId, useState } from "../vendor/preact/hooks.js";
import { ApiError, login, register, verify2FA } from "./api.js";
import { ConsentChecks, noConsents } from "./legal.js";
import { ErrorLine } from "./ui.js";
import { QRLoginBox } from "./qrlogin.js";
// Accept pasted profile handles. Never transliterate look-alike letters or join two words.
function cleanUsername(raw) {
    return raw.replace(/^[\s\u200B-\u200F\u2060]+|[\s\u200B-\u200F\u2060]+$/gu, "").replace(/^@(?=[A-Za-z0-9_])/, "");
}
function usernameProblem(name) {
    if (/\p{Script=Cyrillic}/u.test(name))
        return "auth.username.cyrillic";
    if (/[\s\p{Cf}]/u.test(name))
        return "auth.username.spaces";
    if (/[^a-zA-Z0-9_]/.test(name))
        return "auth.username.characters";
    if (name.length < 3 || name.length > 32)
        return "auth.username.length";
    if (/^bot[0-9]+$/i.test(name))
        return "auth.username.reserved";
    return "";
}
export function RegistrationForm({ onSubmit, busy, error }) {
    const [consents, setConsents] = useState(noConsents);
    const [problem, setProblem] = useState("");
    const [dismissed, setDismissed] = useState(null);
    const hint = useId();
    const ready = consents.age_confirmed && consents.accept_terms && consents.pd_consent;
    const conflict = error instanceof ApiError && error.status === 409
        ? error.fields.username ? tr("Это имя пользователя уже занято.")
            : error.fields.email ? tr("Эта почта уже зарегистрирована.") : null
        : null;
    return (h("form", { class: "auth-form", onInput: () => { if (error && conflict)
            setDismissed(error); }, onSubmit: e => {
            e.preventDefault();
            if (!ready || busy)
                return;
            const input = e.currentTarget.elements.namedItem("username");
            const username = cleanUsername(input.value);
            input.value = username;
            const issue = usernameProblem(username);
            setProblem(issue);
            if (issue) {
                input.focus();
                return;
            }
            // Read what the browser actually shows, including autofill without input events.
            const data = new FormData(e.currentTarget);
            const value = (key) => String(data.get(key) ?? "");
            onSubmit({ username, first_name: value("first_name"), last_name: value("last_name"),
                email: value("email"), password: value("password"), ...consents });
        } },
        h("fieldset", { disabled: busy },
            h("legend", { class: "sr-only" }, tr("Регистрация")),
            h("div", { class: "row" },
                h("label", null,
                    tr("Имя"),
                    h("input", { name: "first_name", autoComplete: "given-name", required: true, maxLength: 64 })),
                h("label", null,
                    tr("Фамилия"),
                    h("input", { name: "last_name", autoComplete: "family-name", maxLength: 64 }))),
            h("label", null,
                h("span", { id: hint + "-label" }, tr("Имя пользователя")),
                h("input", { name: "username", autoComplete: "username", autoCapitalize: "none", autoCorrect: "off", spellcheck: false, placeholder: translate("auth.username.example"), required: true, "aria-labelledby": hint + "-label", "aria-describedby": hint, "aria-invalid": !!problem, onInput: e => { if (problem)
                        setProblem(usernameProblem(cleanUsername(e.currentTarget.value))); }, onBlur: e => { e.currentTarget.value = cleanUsername(e.currentTarget.value); } }),
                h("small", { id: hint, class: problem ? "error" : "muted", "aria-live": "polite" }, translate(problem || "auth.username.hint"))),
            h("label", null,
                tr("Почта"),
                h("input", { name: "email", type: "email", autoComplete: "email", required: true })),
            h("label", null,
                tr("Пароль"),
                h("input", { name: "password", type: "password", autoComplete: "new-password", minLength: 8, maxLength: 128, required: true })),
            h(ConsentChecks, { value: consents, onChange: setConsents })),
        conflict ? error !== dismissed && h("p", { class: "error", role: "alert" }, conflict) : h(ErrorLine, { error: error }),
        h("button", { class: "primary wide", disabled: busy || !ready }, tr("Создать аккаунт"))));
}
export function AuthPage() {
    useLocale();
    const design = useNetwork();
    const [identity, setIdentity] = useState(null);
    useEffect(() => { fetch("/api/v1/auth/providers", { credentials: "same-origin" }).then(r => { if (!r.ok)
        throw new Error("Не удалось получить способы входа"); return r.json(); }).then(setIdentity).catch(setError); }, []);
    const [mode, setMode] = useState(() => new URLSearchParams(location.search).get("mode") === "register" ? "register" : "login");
    const [mfa, setMfa] = useState(null);
    const [qr, setQr] = useState(false);
    const [f, setF] = useState({ email: "", password: "", code: "" });
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const field = (k) => ({ value: f[k], onInput: (e) => setF({ ...f, [k]: e.target.value }) });
    async function submit(registration) {
        if (busy)
            return;
        setBusy(true);
        setError(null);
        try {
            if (mfa)
                await verify2FA(mfa, f.code.trim());
            else if (registration)
                await register(registration);
            else {
                const r = await login(f.email, f.password);
                if (r.mfa_token)
                    setMfa(r.mfa_token);
            }
        }
        catch (err) {
            setError(err);
        }
        finally {
            setBusy(false);
        }
    }
    return (h("main", { class: "auth auth-landing", id: "main", tabIndex: -1 },
        h("section", { class: "auth-entry" },
            h(LanguagePicker, null),
            h("div", { class: "auth-brand" },
                design.name,
                h("span", null, design.tagline || tr("На связи с важным"))),
            h("h1", { class: "auth-headline" },
                tr("Ваши люди."),
                h("br", null),
                tr("Ваши истории.")),
            h("p", { class: "auth-lead" }, tr("Общайтесь, делитесь моментами и находите то, что вам близко.")),
            !identity && h("div", { class: "auth-pending", role: "status", "aria-live": "polite" },
                h("span", { class: "auth-loading-mark", "aria-hidden": "true" }),
                h("p", null, tr(error ? "Не удалось загрузить способы входа." : "Готовим вход в SocialNet…")),
                h(ErrorLine, { error: error }),
                error && h("button", { class: "ghost", onClick: () => location.reload() }, tr("Повторить"))),
            identity?.local && (qr ? h(QRLoginBox, { onCancel: () => setQr(false) }) : mode === "register" ? (h(RegistrationForm, { onSubmit: submit, busy: busy, error: error })) : h("form", { class: "auth-form", onSubmit: e => { e.preventDefault(); void submit(); } },
                mfa ? (h("label", null,
                    tr("Код из приложения или резервный код"),
                    h("input", { ...field("code"), inputMode: "numeric", autoComplete: "one-time-code", autoFocus: true, required: true }))) : (h("fieldset", null,
                    h("legend", { class: "sr-only" }, tr("Вход")),
                    h("label", null,
                        tr("Почта"),
                        h("input", { ...field("email"), type: "email", autoComplete: "email", required: true })),
                    h("label", null,
                        tr("Пароль"),
                        h("input", { ...field("password"), type: "password", autoComplete: "current-password", minLength: 8, maxLength: 128, required: true })))),
                h(ErrorLine, { error: error }),
                h("button", { class: "primary wide", disabled: busy }, tr(mfa ? "Подтвердить" : "Войти")))),
            identity?.providers.map(p => h("a", { class: "primary wide", "data-external": true, style: p.id === "mango" ? "display:block;background:#ffdf29;color:#171717;text-align:center;border-radius:12px;margin-top:12px;padding:14px;text-decoration:none" : "", href: p.url }, p.label)),
            identity?.local && !mfa && !qr && (h("p", { class: "auth-switch" },
                tr(mode === "login" ? "Ещё нет аккаунта?" : "Уже есть аккаунт?"),
                " ",
                h("button", { class: "link", disabled: busy, onClick: () => { setMode(mode === "login" ? "register" : "login"); setError(null); } }, tr(mode === "login" ? "Зарегистрироваться" : "Войти")))),
            identity?.local && mode === "login" && !mfa && !qr && h("p", { class: "auth-switch" },
                h("button", { class: "link", onClick: () => setQr(true) }, tr("Вход по QR-коду с телефона"))),
            identity?.local && mode === "login" && !mfa && !qr && h("p", { class: "auth-switch" },
                h("a", { href: "/forgot-password" }, tr("Забыли пароль?"))),
            h("p", { class: "legal-links muted" },
                h("a", { href: "/legal/terms" }, tr("Соглашение")),
                " \u00B7 ",
                h("a", { href: "/legal/privacy" }, tr("Персональные данные")),
                " \u00B7 ",
                h("a", { href: "/legal-info" }, "\u0412\u0441\u0435 \u043F\u0440\u0430\u0432\u0438\u043B\u0430"),
                " \u00B7 ",
                h("a", { href: "/help" }, "\u041F\u043E\u043C\u043E\u0449\u044C"))),
        h("aside", { class: "auth-art", "aria-hidden": "true" },
            h("img", { class: "auth-people", src: "/static/login-people.png", alt: "", width: "1254", height: "1254", fetchPriority: "high" }),
            h("p", null,
                tr("Всё начинается"),
                h("br", null),
                tr("с общения.")))));
}

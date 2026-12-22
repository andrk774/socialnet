import { useNetwork } from "./network.js";
import { tr, translate, useLocale } from "./i18n.js";
import { LanguagePicker } from "./localization.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useId, useState } from "../vendor/preact/hooks.js";
import { ApiError, login, register, verify2FA } from "./api.js";
import { ConsentChecks, noConsents } from "./legal.js";
import { ErrorLine, ErrorNotice } from "./ui.js";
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
const fieldIcons = {
    mail: "M4 4.5h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2ZM3 6l9 7 9-7",
    lock: "M6 10h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Zm1 0V7a5 5 0 0 1 10 0v3",
    person: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2",
    handle: "M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM16 8v6a2.5 2.5 0 0 0 5 0v-2a9 9 0 1 0-4.5 7.8",
};
export function FieldIcon({ name, children }) {
    return h("span", { class: "sn-input" },
        h("svg", { width: "21", height: "21", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.7", "aria-hidden": "true", "stroke-linecap": "round", "stroke-linejoin": "round" },
            h("path", { d: fieldIcons[name] })),
        children);
}
export function SubmitButton({ busy, disabled, label }) {
    return h("button", { type: "submit", class: "primary wide sn-submit", disabled: busy || disabled, "aria-busy": busy },
        busy && h("span", { class: "sn-submit-spinner", "aria-hidden": "true" }),
        label);
}
// Both the guest page and the account dialog use inline, accessible feedback.
// Use the current DOM value so that password managers and pasted values work.
export function useFieldFeedback() {
    const id = useId();
    const [problem, setProblem] = useState({ name: "", text: "" });
    function clear() { if (problem.name)
        setProblem({ name: "", text: "" }); }
    function validate(form) {
        for (const el of Array.from(form.elements)) {
            if (!(el instanceof HTMLInputElement) || !el.willValidate || el.type === "checkbox")
                continue;
            const { name, value } = el;
            let text = "";
            if (el.required && !(name === "password" ? value : value.trim())) {
                text = { first_name: "Введите имя", identifier: "Введите почту или логин", email: "Введите электронную почту",
                    password: "Введите пароль", code: "Введите код подтверждения" }[name] || "Заполните это поле";
            }
            else if (el.validity.typeMismatch)
                text = "Проверьте адрес электронной почты";
            else if (name === "password" && el.minLength > value.length)
                text = "Пароль должен содержать не менее 8 символов";
            else if (!el.validity.valid)
                text = "Проверьте значение поля";
            if (text) {
                setProblem({ name, text: tr(text) });
                el.focus();
                return false;
            }
        }
        clear();
        return true;
    }
    return {
        validate, clear,
        edit(e) { if (e.target.name === problem.name)
            clear(); },
        attrs: (name) => problem.name === name ? { "aria-invalid": true, "aria-describedby": id } : {},
        note: (name) => problem.name === name && h("small", { id: id, class: "sn-field-error", role: "alert" },
            h("svg", { viewBox: "0 0 20 20", width: "16", height: "16", fill: "none", stroke: "currentColor", "stroke-width": "1.7", "aria-hidden": "true" },
                h("circle", { cx: "10", cy: "10", r: "8" }),
                h("path", { "stroke-linecap": "round", d: "M10 6v4m0 3v.1" })),
            problem.text)
    };
}
export function RegistrationForm({ onSubmit, busy, error }) {
    const [consents, setConsents] = useState(noConsents);
    const [problem, setProblem] = useState("");
    const [dismissed, setDismissed] = useState(null);
    const hint = useId();
    const feedback = useFieldFeedback();
    const ready = consents.age_confirmed && consents.accept_terms && consents.pd_consent;
    const conflict = error instanceof ApiError && error.status === 409
        ? error.fields.username ? tr("Это имя пользователя уже занято.")
            : error.fields.email ? tr("Эта почта уже зарегистрирована.") : null
        : null;
    return (h("form", { class: "auth-form", noValidate: true, onInput: e => { feedback.edit(e); if (error && conflict)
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
                feedback.clear();
                input.focus();
                return;
            }
            if (!feedback.validate(e.currentTarget))
                return;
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
                    h(FieldIcon, { name: "person" },
                        h("input", { placeholder: tr("Анна"), ...feedback.attrs("first_name"), name: "first_name", autoComplete: "given-name", required: true, maxLength: 64 })),
                    feedback.note("first_name")),
                h("label", null,
                    tr("Фамилия"),
                    h(FieldIcon, { name: "person" },
                        h("input", { placeholder: tr("Иванова"), name: "last_name", autoComplete: "family-name", maxLength: 64 })))),
            h("label", null,
                h("span", { id: hint + "-label" }, tr("Имя пользователя")),
                h(FieldIcon, { name: "handle" },
                    h("input", { name: "username", autoComplete: "username", autoCapitalize: "none", autoCorrect: "off", spellcheck: false, placeholder: "alex_24", required: true, "aria-labelledby": hint + "-label", "aria-describedby": hint, "aria-invalid": !!problem, onInput: e => { if (problem)
                            setProblem(usernameProblem(cleanUsername(e.currentTarget.value))); }, onBlur: e => { e.currentTarget.value = cleanUsername(e.currentTarget.value); } })),
                h("small", { id: hint, class: problem ? "error" : "muted", "aria-live": "polite" }, translate(problem || "auth.username.hint"))),
            h("label", null,
                tr("Почта"),
                h(FieldIcon, { name: "mail" },
                    h("input", { ...feedback.attrs("email"), name: "email", placeholder: "name@example.com", type: "email", autoComplete: "email", required: true })),
                feedback.note("email")),
            h(PasswordField, { fresh: true, feedback: feedback }),
            h(ConsentChecks, { value: consents, onChange: setConsents })),
        conflict ? error !== dismissed && h(ErrorNotice, { message: conflict, close: () => setDismissed(error) }) : h(ErrorLine, { error: error }),
        h(SubmitButton, { busy: busy, disabled: !ready, label: tr("Создать аккаунт") })));
}
export function AuthPage() {
    const en = useLocale() === "en";
    const design = useNetwork();
    const feedback = useFieldFeedback();
    const [identity, setIdentity] = useState(null);
    useEffect(() => { fetch("/api/v1/auth/providers", { credentials: "same-origin" }).then(r => { if (!r.ok)
        throw new Error("Не удалось получить способы входа"); return r.json(); }).then(setIdentity).catch(setError); }, []);
    const [mode, setMode] = useState(() => new URLSearchParams(location.search).get("mode") === "register" ? "register" : "login");
    const [mfa, setMfa] = useState(null);
    const [remember, setRemember] = useState(true);
    const [qr, setQr] = useState(false);
    const [f, setF] = useState({ email: "", password: "", code: "" });
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const field = (k) => ({ value: f[k], onInput: (e) => setF({ ...f, [k]: e.target.value }) });
    async function submit(registration, fields) {
        if (busy)
            return;
        setBusy(true);
        setError(null);
        try {
            if (mfa)
                await verify2FA(mfa, String(fields?.get("code") ?? f.code).trim(), remember);
            else if (registration)
                await register(registration);
            else {
                const r = await login(String(fields?.get("identifier") ?? f.email).trim(), String(fields?.get("password") ?? f.password), remember);
                if (r.mfa_token) {
                    setMfa(r.mfa_token);
                    setF({ ...f, password: "" });
                }
            }
        }
        catch (err) {
            setError(err);
        }
        finally {
            setBusy(false);
        }
    }
    const brand = design.name.toLowerCase() === "socialnet" ? "SocialNet" : design.name;
    const registering = mode === "register";
    function changeView(next) {
        if (busy)
            return;
        feedback.clear();
        setMfa(null);
        setError(null);
        setQr(next === "qr");
        setMode(next === "register" ? "register" : "login");
        setF({ email: f.email, password: "", code: "" });
        const url = new URL(location.href);
        if (next === "register")
            url.searchParams.set("mode", "register");
        else
            url.searchParams.delete("mode");
        history.replaceState(history.state, "", url);
        // The return button can sit several screens below the first field on mobile.
        window.scrollTo(0, 0);
    }
    return (h("main", { class: "sn-entry", id: "main", tabIndex: -1 },
        h("header", { class: "sn-entry-bar" },
            h("a", { class: "sn-wordmark", href: "/" },
                h("span", { class: "sn-logo", "aria-hidden": "true" }, design.mark),
                brand),
            h("div", { class: "sn-start-tools" },
                h("a", { class: "sn-help", href: "/help" },
                    h("svg", { width: "20", height: "20", viewBox: "0 0 24 24", "aria-hidden": "true", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round" },
                        h("circle", { cx: "12", cy: "12", r: "9.5" }),
                        h("path", { d: "M9 9a3 3 0 1 1 5 2.3c-1 .8-2 1.2-2 2.6M12 17h.01" })),
                    h("span", null, tr("Помощь"))),
                h(LanguagePicker, null))),
        h("div", { class: "sn-entry-stage" },
            h("aside", { class: "sn-intro", "aria-label": en ? "About " + brand : "О " + brand },
                h("div", { class: "sn-intro-text" },
                    h("p", { class: "sn-intro-title" },
                        en ? "Stay close" : "Ближе к тем,",
                        h("br", null),
                        h("span", null, en ? "to your people" : "кто вам дорог")),
                    h("p", { class: "sn-intro-copy" }, en ? "Share photos, chat with friends and listen to music together." : "Делитесь фотографиями, общайтесь с друзьями и слушайте музыку вместе.")),
                h("img", { class: "sn-intro-art", src: "/static/entry-art.svg", alt: "", width: "560", height: "316" })),
            h("section", { key: mfa ? "mfa" : qr ? "qr" : mode, class: "sn-access" + (registering ? " sn-signup" : ""), "aria-busy": busy },
                !qr && h("div", { class: "sn-title" },
                    h("span", { class: "sn-logo", "aria-hidden": "true" }, design.mark),
                    h("h1", null, mfa ? tr("Подтвердите вход") : registering ? tr("Регистрация") : translate("auth.screen.signInTo", { name: brand })),
                    !mfa && !registering && h("p", null, tr("Добро пожаловать!"))),
                !identity && h("div", { class: "auth-pending", role: "status", "aria-live": "polite" },
                    h("span", { class: "auth-loading-mark", "aria-hidden": "true" }),
                    h("p", null, tr(error ? "Не удалось загрузить способы входа." : "Готовим вход в SocialNet…")),
                    h(ErrorLine, { error: error }),
                    error && h("button", { class: "ghost", onClick: () => location.reload() }, tr("Повторить"))),
                identity?.local && h(Fragment, null,
                    qr ? h(QRLoginBox, { brand: brand, mark: design.mark, onRegister: () => changeView("register"), onCancel: () => changeView("login") }) : registering ? (h(RegistrationForm, { onSubmit: submit, busy: busy, error: error })) : h("form", { class: "auth-form", noValidate: true, onInput: feedback.edit, onSubmit: e => {
                            e.preventDefault();
                            if (feedback.validate(e.currentTarget))
                                void submit(undefined, new FormData(e.currentTarget));
                        } },
                        h("fieldset", { disabled: busy },
                            h("legend", { class: "sr-only" }, tr("Вход")),
                            mfa ? h("label", null,
                                tr("Код из приложения или резервный код"),
                                h("input", { ...field("code"), ...feedback.attrs("code"), name: "code", autoComplete: "one-time-code", autoFocus: true, required: true }),
                                feedback.note("code")) : h(Fragment, null,
                                h("label", null,
                                    tr("Почта или логин"),
                                    h(FieldIcon, { name: "mail" },
                                        h("input", { ...field("email"), ...feedback.attrs("identifier"), name: "identifier", autoComplete: "username", autoCapitalize: "none", placeholder: "name@example.com", spellcheck: false, required: true }),
                                        h("svg", { class: "sn-login-person", width: "20", height: "20", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "aria-hidden": "true", "stroke-width": "1.7", "stroke-linecap": "round", "stroke-linejoin": "round" },
                                            h("path", { d: fieldIcons.person }))),
                                    feedback.note("identifier")),
                                h(PasswordField, { ...field("password"), feedback: feedback }),
                                h("div", { class: "sn-options" },
                                    h("label", null,
                                        h("input", { type: "checkbox", checked: remember, onChange: e => setRemember(e.currentTarget.checked) }),
                                        tr("Сохранить вход")),
                                    h("a", { href: "/forgot-password" }, tr("Забыли пароль?"))),
                                !remember && h("small", { class: "muted" }, tr("Снимите галочку на чужом устройстве. Тогда вход сохранится только на время сеанса браузера.")))),
                        h(ErrorLine, { error: error }),
                        h(SubmitButton, { busy: busy, label: tr(mfa ? "Подтвердить" : "Войти") })),
                    mfa ? h("button", { class: "sn-alt", disabled: busy, onClick: () => changeView("login") }, tr("Назад"))
                        : registering ? h("p", { class: "sn-return" },
                            tr("Уже есть аккаунт?"),
                            " ",
                            h("button", { class: "link", disabled: busy, onClick: () => changeView("login") }, tr("Войти")))
                            : !qr && h("button", { class: "sn-alt", disabled: busy, onClick: () => changeView("register") }, tr("Создать аккаунт"))),
                identity && !mfa && !qr && h(Fragment, null,
                    identity.local && (!registering || identity.providers.length > 0) && h("div", { class: "sn-or" }, tr(registering ? "Или зарегистрируйтесь через" : "Или войдите через")),
                    h("div", { class: "sn-methods" },
                        identity.local && !registering && h("button", { class: "sn-alt", disabled: busy, onClick: () => changeView("qr") },
                            h("svg", { width: "21", height: "21", viewBox: "0 0 24 24", "aria-hidden": "true", fill: "none", stroke: "currentColor", "stroke-width": "2" },
                                h("rect", { x: "2", y: "2", width: "8", height: "8", rx: "2" }),
                                h("rect", { x: "14", y: "2", width: "8", height: "8", rx: "2" }),
                                h("rect", { x: "2", y: "14", width: "8", height: "8", rx: "2" }),
                                h("path", { d: "M14 13v5h4v4m0-9v2h4m0 3v5m-8-3v3" })),
                            tr("QR-код")),
                        identity.providers.map(p => h("a", { key: p.id, class: "sn-alt", "data-external": true, href: p.url, "aria-label": p.label }, p.id === "mango" ? h(Fragment, null,
                            h("span", { class: "sn-mango", "aria-hidden": "true" }),
                            "Mango ID") : p.label)))),
                !registering && !qr && !mfa && h("p", { class: "sn-terms" },
                    tr("Нажимая «Войти», вы принимаете"),
                    " ",
                    h("a", { href: "/legal/terms" }, tr("пользовательское соглашение")),
                    " ",
                    tr("и"),
                    " ",
                    h("a", { href: "/legal/privacy" }, tr("политику конфиденциальности")))))));
}
export function PasswordField({ fresh = false, value, onInput, feedback }) {
    const [show, setShow] = useState(false);
    return h("div", { class: "sn-password-wrap" },
        h("div", { class: "sn-password" },
            h("label", null,
                tr("Пароль"),
                h(FieldIcon, { name: "lock" },
                    h("input", { ...feedback.attrs("password"), name: "password", type: show ? "text" : "password", value: value, onInput: onInput, placeholder: tr(fresh ? "От 8 символов" : "Введите пароль"), autoComplete: fresh ? "new-password" : "current-password", minLength: 8, maxLength: 128, required: true }))),
            h("button", { type: "button", class: "sn-eye", "aria-pressed": show, "aria-label": tr(show ? "Скрыть пароль" : "Показать пароль"), onClick: () => setShow(!show) },
                h("svg", { width: "21", height: "21", viewBox: "0 0 24 24", stroke: "currentColor", fill: "none", "stroke-width": "1.8", "stroke-linecap": "round", "aria-hidden": "true" }, show ? h("path", { d: "M3 8q9 12 18 0M5.5 11l-2 3m6-1.2-1 3.7m6-3.7 1 3.7m3-5.5 2 3" }) : h(Fragment, null,
                    h("path", { d: "M2 12Q12 -4 22 12Q12 28 2 12Z" }),
                    h("circle", { cx: "12", cy: "12", r: "3" }))))),
        feedback.note("password"));
}

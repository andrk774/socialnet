import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { login, register, verify2FA, fullName, get, withSessionDeadline } from "./api.js";
import { useNetwork } from "./network.js";
import { FieldIcon, PasswordField, SubmitButton, useFieldFeedback, RegistrationForm } from "./auth.js";
import { Avatar, ErrorLine, Loading } from "./ui.js";
const key = "sn-known-profiles";
// Keep only public profile fields, including when migrating the previous
// profile list that also stored the user's email address.
function card(p) {
    return { id: p.id, username: p.username, first_name: p.first_name, last_name: p.last_name, avatar_url: p.avatar_url };
}
function read() {
    try {
        const a = JSON.parse(localStorage.getItem(key) ?? "[]");
        return Array.isArray(a) ? a.filter(v => typeof v?.id === "number" && typeof v.username === "string" && typeof v.first_name === "string" && typeof v.last_name === "string").slice(0, 5).map(card) : [];
    }
    catch {
        return [];
    }
}
function save(profiles) {
    try {
        localStorage.setItem(key, JSON.stringify(profiles));
    }
    catch { }
}
export function AccountSwitcher({ user }) {
    const feedback = useFieldFeedback();
    const design = useNetwork();
    const [profiles, setProfiles] = useState(read);
    const [email, setEmail] = useState(""), [password, setPassword] = useState("");
    const [mfa, setMFA] = useState(""), [code, setCode] = useState("");
    const [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const [profile, select] = useState();
    const [creating, setCreating] = useState(false);
    const [methods, show] = useState();
    const dialog = useRef(null);
    useEffect(() => {
        const all = [card(user), ...read().filter(x => x.id !== user.id)].slice(0, 5);
        setProfiles(all);
        save(all);
        const changed = (e) => { if (e.key === key)
            setProfiles(read()); };
        window.addEventListener("storage", changed);
        return () => window.removeEventListener("storage", changed);
    }, [user.id, user.username, user.first_name, user.last_name, user.avatar_url]);
    function clear() { feedback.clear(); setPassword(""); setEmail(""); setMFA(""); setCode(""); setError(null); setCreating(false); }
    function changeMode() {
        feedback.clear();
        setPassword("");
        setEmail("");
        setError(null);
        setCreating(!creating);
    }
    useLayoutEffect(() => {
        const panel = dialog.current;
        if (!panel?.open)
            return;
        panel.scrollTop = 0;
        panel.querySelector("input")?.focus({ preventScroll: true });
    }, [creating, mfa, methods]);
    function open(p) {
        clear();
        select(p);
        dialog.current?.showModal();
        if (!methods)
            void withSessionDeadline(signal => get("/auth/providers", signal)).then(show, setError);
    }
    function remove(id) {
        const all = read().filter(x => x.id !== id);
        setProfiles(all);
        save(all);
    }
    async function submit(registration, fields) {
        if (busy)
            return;
        setBusy(true);
        setError(null);
        try {
            const signIn = async () => {
                if (registration)
                    await register(registration);
                else if (mfa)
                    await verify2FA(mfa, String(fields?.get("code") ?? code).trim());
                else {
                    const result = await login(String(fields?.get("email") ?? email).trim(), String(fields?.get("password") ?? password));
                    setPassword("");
                    if (result.mfa_token) {
                        setMFA(result.mfa_token);
                        return;
                    }
                }
                location.replace("/");
            };
            // Refresh rotates a cookie shared by tabs. Don't let a pending rotation
            // restore the previous account after a successful sign-in.
            if (navigator.locks)
                await navigator.locks.request("socialnet-refresh", signIn);
            else
                await signIn();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("section", { class: "account-profiles" },
        h("h2", null, "\u0414\u0440\u0443\u0433\u0438\u0435 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u044B"),
        profiles.filter(p => p.id !== user.id).map(p => h("div", { key: p.id, class: "account-profile-row" },
            h("button", { onClick: () => open(p), "aria-label": `Переключиться на ${fullName(p)}` },
                h(Avatar, { user: p, size: 48 }),
                h("span", null,
                    h("strong", null, fullName(p)),
                    h("small", null,
                        "@",
                        p.username))),
            h("button", { class: "profile-remove", onClick: () => remove(p.id), "aria-label": `Забыть ${p.username}` }, "\u00D7"))),
        h("button", { class: "account-add", onClick: () => open() },
            h("span", { "aria-hidden": "true" }, "\uFF0B"),
            "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0430\u043A\u043A\u0430\u0443\u043D\u0442"),
        h("p", { class: "muted" }, "\u0417\u0434\u0435\u0441\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u044E\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u0438\u043C\u0435\u043D\u0430 \u0438 \u0430\u0432\u0430\u0442\u0430\u0440\u044B. \u0414\u043B\u044F \u043F\u0435\u0440\u0435\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F \u0432\u043E\u0439\u0434\u0438\u0442\u0435 \u0441\u043D\u043E\u0432\u0430."),
        h("dialog", { ref: dialog, class: "music-dialog account-login", "aria-label": creating ? "Регистрация" : "Переключение аккаунта", onClose: clear, onKeyDown: e => { if (e.key === "Escape")
                e.stopPropagation(); }, onClick: e => { if (e.target.closest('a[target="_blank"]'))
                e.stopPropagation(); }, onCancel: e => { if (busy)
                e.preventDefault(); } },
            h("div", { class: "sn-dialog-body" },
                h("div", { class: "sn-dialog-head" },
                    h("span", { class: "sn-logo", "aria-hidden": "true" }, design.mark),
                    h("h2", null, creating ? "Регистрация" : mfa ? "Подтверждение входа" : profile ? "Войти как @" + profile.username : "Войти в другой аккаунт"),
                    h("button", { type: "button", class: "sn-dismiss", "aria-label": "\u041E\u0442\u043C\u0435\u043D\u0430", disabled: busy, onClick: () => dialog.current?.close() },
                        h("svg", { viewBox: "0 0 24 24", width: "20", height: "20", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "aria-hidden": "true" },
                            h("path", { d: "m6 6 12 12M18 6 6 18" })))),
                !methods && !error && h(Loading, null),
                methods?.local && creating && h(RegistrationForm, { onSubmit: submit, busy: busy, error: error }),
                methods?.local && !creating && h("form", { class: "auth-form", noValidate: true, onInput: feedback.edit, onSubmit: e => {
                        e.preventDefault();
                        if (feedback.validate(e.currentTarget))
                            void submit(undefined, new FormData(e.currentTarget));
                    } },
                    mfa ? h("label", null,
                        "\u041A\u043E\u0434 \u0434\u0432\u0443\u0445\u0444\u0430\u043A\u0442\u043E\u0440\u043D\u043E\u0439 \u0437\u0430\u0449\u0438\u0442\u044B \u0438\u043B\u0438 \u0440\u0435\u0437\u0435\u0440\u0432\u043D\u044B\u0439 \u043A\u043E\u0434",
                        h("input", { ...feedback.attrs("code"), name: "code", required: true, autoComplete: "one-time-code", value: code, onInput: e => setCode(e.currentTarget.value) }),
                        feedback.note("code")) : h(Fragment, null,
                        h("label", null,
                            "\u042D\u043B\u0435\u043A\u0442\u0440\u043E\u043D\u043D\u0430\u044F \u043F\u043E\u0447\u0442\u0430",
                            h(FieldIcon, { name: "mail" },
                                h("input", { ...feedback.attrs("email"), name: "email", placeholder: "name@example.com", type: "email", required: true, autoComplete: "username", value: email, onInput: e => setEmail(e.currentTarget.value) })),
                            feedback.note("email")),
                        h(PasswordField, { feedback: feedback, value: password, onInput: e => setPassword(e.target.value) })),
                    h(SubmitButton, { label: "\u0412\u043E\u0439\u0442\u0438", busy: busy })),
                methods?.local && !mfa && h("button", { type: "button", class: "sn-alternate", disabled: busy, onClick: changeMode },
                    h("svg", { viewBox: "0 0 24 24", width: "18", height: "18", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
                        h("path", { d: creating ? "M20 12H4m7-7-7 7 7 7" : "M12 4v16M4 12h16" })),
                    creating ? "Вернуться ко входу" : "Создать новый аккаунт"),
                !creating && !mfa && !busy && methods?.providers.map(p => h("a", { class: "primary", "data-external": true, key: p.id, href: p.url + "?switch=1" }, p.label)),
                !creating && h(ErrorLine, { error: error }))));
}

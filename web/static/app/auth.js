import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { login, register, verify2FA } from "./api.js";
import { ConsentChecks, noConsents } from "./legal.js";
import { ErrorLine } from "./ui.js";
import { QRLoginBox } from "./qrlogin.js";
export function AuthPage() {
    const [identity, setIdentity] = useState(null);
    useEffect(() => { fetch("/api/v1/auth/providers", { credentials: "same-origin" }).then(r => { if (!r.ok)
        throw new Error("Не удалось получить способы входа"); return r.json(); }).then(setIdentity).catch(setError); }, []);
    const [mode, setMode] = useState(() => new URLSearchParams(location.search).get("mode") === "register" ? "register" : "login");
    const [mfa, setMfa] = useState(null);
    const [qr, setQr] = useState(false);
    const [f, setF] = useState({ email: "", password: "", username: "", first_name: "", last_name: "", code: "" });
    const [consents, setConsents] = useState(noConsents);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const field = (k) => ({ value: f[k], onInput: (e) => setF({ ...f, [k]: e.target.value }) });
    async function submit(e) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            if (mfa)
                await verify2FA(mfa, f.code.trim());
            else if (mode === "login") {
                const r = await login(f.email, f.password);
                if (r.mfa_token)
                    setMfa(r.mfa_token);
            }
            else
                await register({ email: f.email, password: f.password, username: f.username, first_name: f.first_name, last_name: f.last_name, ...consents });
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
            h("div", { class: "auth-brand" },
                "socialnet",
                h("span", null, "\u041D\u0430 \u0441\u0432\u044F\u0437\u0438 \u0441 \u0432\u0430\u0436\u043D\u044B\u043C")),
            h("h1", { class: "auth-headline" },
                "\u0412\u0430\u0448\u0438 \u043B\u044E\u0434\u0438.",
                h("br", null),
                "\u0412\u0430\u0448\u0438 \u0438\u0441\u0442\u043E\u0440\u0438\u0438."),
            h("p", { class: "auth-lead" }, "\u041E\u0431\u0449\u0430\u0439\u0442\u0435\u0441\u044C, \u0434\u0435\u043B\u0438\u0442\u0435\u0441\u044C \u043C\u043E\u043C\u0435\u043D\u0442\u0430\u043C\u0438 \u0438 \u043D\u0430\u0445\u043E\u0434\u0438\u0442\u0435 \u0442\u043E, \u0447\u0442\u043E \u0432\u0430\u043C \u0431\u043B\u0438\u0437\u043A\u043E."),
            !identity && h("div", { class: "auth-pending", role: "status", "aria-live": "polite" },
                h("span", { class: "auth-loading-mark", "aria-hidden": "true" }),
                h("p", null, error ? "Не удалось загрузить способы входа." : "Готовим вход в SocialNet…"),
                h(ErrorLine, { error: error }),
                error && h("button", { class: "ghost", onClick: () => location.reload() }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C")),
            identity?.local && (qr ? h(QRLoginBox, { onCancel: () => setQr(false) }) : h("form", { class: "auth-form", onSubmit: submit },
                mfa ? (h("label", null,
                    "\u041A\u043E\u0434 \u0438\u0437 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F \u0438\u043B\u0438 \u0440\u0435\u0437\u0435\u0440\u0432\u043D\u044B\u0439 \u043A\u043E\u0434",
                    h("input", { ...field("code"), inputMode: "numeric", autoComplete: "one-time-code", autoFocus: true, required: true }))) : (h("fieldset", null,
                    h("legend", { class: "sr-only" }, mode === "login" ? "Вход" : "Регистрация"),
                    mode === "register" && (h("div", { class: "row" },
                        h("label", null,
                            "\u0418\u043C\u044F",
                            h("input", { ...field("first_name"), autoComplete: "given-name", required: true, maxLength: 64 })),
                        h("label", null,
                            "\u0424\u0430\u043C\u0438\u043B\u0438\u044F",
                            h("input", { ...field("last_name"), autoComplete: "family-name", maxLength: 64 })))),
                    mode === "register" && h("label", null,
                        "\u0418\u043C\u044F \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F",
                        h("input", { ...field("username"), autoComplete: "username", pattern: "[A-Za-z0-9_]{3,32}", required: true, title: "3\u201332 \u0441\u0438\u043C\u0432\u043E\u043B\u0430: \u043B\u0430\u0442\u0438\u043D\u0438\u0446\u0430, \u0446\u0438\u0444\u0440\u044B, _" })),
                    h("label", null,
                        "\u041F\u043E\u0447\u0442\u0430",
                        h("input", { ...field("email"), type: "email", autoComplete: "email", required: true })),
                    h("label", null,
                        "\u041F\u0430\u0440\u043E\u043B\u044C",
                        h("input", { ...field("password"), type: "password", autoComplete: mode === "login" ? "current-password" : "new-password", minLength: 8, maxLength: 128, required: true })),
                    mode === "register" && h(ConsentChecks, { value: consents, onChange: setConsents }))),
                h(ErrorLine, { error: error }),
                h("button", { class: "primary wide", disabled: busy }, mfa ? "Подтвердить" : mode === "login" ? "Войти" : "Создать аккаунт"))),
            identity?.providers.map(p => h("a", { class: "primary wide", "data-external": true, style: p.id === "mango" ? "display:block;background:#ffdf29;color:#171717;text-align:center;border-radius:12px;margin-top:12px;padding:14px;text-decoration:none" : "", href: p.url }, p.label)),
            identity?.local && !mfa && !qr && (h("p", { class: "auth-switch" },
                mode === "login" ? "Ещё нет аккаунта? " : "Уже есть аккаунт? ",
                h("button", { class: "link", onClick: () => { setMode(mode === "login" ? "register" : "login"); setError(null); } }, mode === "login" ? "Зарегистрироваться" : "Войти"))),
            identity?.local && mode === "login" && !mfa && !qr && h("p", { class: "auth-switch" },
                h("button", { class: "link", onClick: () => setQr(true) }, "\u0412\u0445\u043E\u0434 \u043F\u043E QR-\u043A\u043E\u0434\u0443 \u0441 \u0442\u0435\u043B\u0435\u0444\u043E\u043D\u0430")),
            identity?.local && mode === "login" && !mfa && !qr && h("p", { class: "auth-switch" },
                h("a", { href: "/forgot-password" }, "\u0417\u0430\u0431\u044B\u043B\u0438 \u043F\u0430\u0440\u043E\u043B\u044C?")),
            h("p", { class: "legal-links muted" },
                h("a", { href: "/legal/terms" }, "\u0421\u043E\u0433\u043B\u0430\u0448\u0435\u043D\u0438\u0435"),
                " \u00B7 ",
                h("a", { href: "/legal/privacy" }, "\u041F\u0435\u0440\u0441\u043E\u043D\u0430\u043B\u044C\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435"))),
        h("aside", { class: "auth-art", "aria-hidden": "true" },
            h("img", { class: "auth-people", src: "/static/login-people.png", alt: "", width: "1254", height: "1254", fetchPriority: "high" }),
            h("p", null,
                "\u0412\u0441\u0451 \u043D\u0430\u0447\u0438\u043D\u0430\u0435\u0442\u0441\u044F",
                h("br", null),
                "\u0441 \u043E\u0431\u0449\u0435\u043D\u0438\u044F."))));
}

import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { login, verify2FA, fullName } from "./api.js";
import { Avatar, ErrorLine } from "./ui.js";
const key = "sn-known-profiles";
function read() { try {
    const a = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(a) ? a.filter(v => typeof v?.id === "number" && typeof v.username === "string" && typeof v.first_name === "string" && typeof v.last_name === "string").slice(0, 5) : [];
}
catch {
    return [];
} }
export function AccountSwitcher({ user }) {
    const [profiles, setProfiles] = useState(read), [email, setEmail] = useState(""), [password, setPassword] = useState(""), [mfa, setMFA] = useState(""), [code, setCode] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const dialog = useRef(null);
    useEffect(() => { const card = { id: user.id, username: user.username, first_name: user.first_name, last_name: user.last_name, avatar_url: user.avatar_url, email: user.email }; const all = [card, ...read().filter(x => x.id !== user.id)].slice(0, 5); setProfiles(all); try {
        localStorage.setItem(key, JSON.stringify(all));
    }
    catch { } }, [user.id]);
    useEffect(() => { const changed = (e) => { if (e.key === "sn-account-changed")
        location.reload(); }; window.addEventListener("storage", changed); return () => window.removeEventListener("storage", changed); }, []);
    function open(profile) { setError(null); setPassword(""); setEmail(profile?.email ?? ""); setMFA(""); setCode(""); dialog.current?.showModal(); }
    function remove(id) { const all = profiles.filter(x => x.id !== id); setProfiles(all); try {
        localStorage.setItem(key, JSON.stringify(all));
    }
    catch { } }
    async function submit(e) { e.preventDefault(); if (busy)
        return; setBusy(true); setError(null); try {
        if (mfa) {
            await verify2FA(mfa, code);
        }
        else {
            const result = await login(email, password);
            setPassword("");
            if (result.mfa_token) {
                setMFA(result.mfa_token);
                return;
            }
        }
        try {
            localStorage.setItem("sn-account-changed", String(Date.now()));
        }
        catch { }
        ;
        location.assign("/");
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    return h("section", { class: "account-profiles" },
        h("h2", null, "\u0414\u0440\u0443\u0433\u0438\u0435 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u044B"),
        profiles.filter(p => p.id !== user.id).map(p => h("div", { class: "account-profile-row" },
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
        h("p", { class: "muted" }, "\u0414\u043B\u044F \u043F\u0435\u0440\u0435\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F \u043F\u043E\u0442\u0440\u0435\u0431\u0443\u0435\u0442\u0441\u044F \u0432\u0445\u043E\u0434. \u041F\u0430\u0440\u043E\u043B\u0438 \u0437\u0434\u0435\u0441\u044C \u043D\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u044E\u0442\u0441\u044F."),
        h("dialog", { ref: dialog, class: "music-dialog account-login", "aria-label": "\u041F\u0435\u0440\u0435\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430", onClose: () => { setPassword(""); setMFA(""); setCode(""); } },
            h("form", { class: "stack", onSubmit: submit },
                h("h2", null, mfa ? "Подтверждение входа" : "Войти в другой аккаунт"),
                mfa ? h("label", null,
                    "\u041A\u043E\u0434 \u0434\u0432\u0443\u0445\u0444\u0430\u043A\u0442\u043E\u0440\u043D\u043E\u0439 \u0437\u0430\u0449\u0438\u0442\u044B",
                    h("input", { required: true, autoComplete: "one-time-code", value: code, onInput: e => setCode(e.currentTarget.value) })) : h(Fragment, null,
                    h("label", null,
                        "\u042D\u043B\u0435\u043A\u0442\u0440\u043E\u043D\u043D\u0430\u044F \u043F\u043E\u0447\u0442\u0430",
                        h("input", { type: "email", required: true, autoComplete: "username", value: email, onInput: e => setEmail(e.currentTarget.value) })),
                    h("label", null,
                        "\u041F\u0430\u0440\u043E\u043B\u044C",
                        h("input", { type: "password", required: true, autoComplete: "current-password", value: password, onInput: e => setPassword(e.currentTarget.value) }))),
                h(ErrorLine, { error: error }),
                h("div", { class: "row" },
                    h("button", { class: "primary", disabled: busy }, "\u0412\u043E\u0439\u0442\u0438"),
                    h("button", { type: "button", disabled: busy, onClick: () => dialog.current?.close() }, "\u041E\u0442\u043C\u0435\u043D\u0430")))));
}

import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
const cache = new Map();
const pending = new Map();
let scheduled = false;
const changed = "socialnet-account-labels-changed";
window.addEventListener(changed, () => cache.clear());
function lookup(id) {
    const hit = cache.get(id);
    if (hit && hit.until > Date.now())
        return Promise.resolve(hit.value);
    return new Promise((resolve, reject) => {
        pending.set(id, [...(pending.get(id) || []), { resolve, reject }]);
        if (scheduled)
            return;
        scheduled = true;
        setTimeout(() => {
            scheduled = false;
            const batch = [...pending.entries()];
            pending.clear();
            for (let i = 0; i < batch.length; i += 100) {
                const part = batch.slice(i, i + 100);
                get("/account-labels?ids=" + part.map(([id]) => id).join(",")).then(data => {
                    for (const [id, waiters] of part) {
                        const value = data.items.find(v => v.id === id) || { id, kind: "", is_bot: false };
                        if (cache.size > 1000)
                            cache.clear();
                        cache.set(id, { value, until: Date.now() + 30000 });
                        waiters.forEach(w => w.resolve(value));
                    }
                }, e => part.forEach(([, waiters]) => waiters.forEach(w => w.reject(e))));
            }
        }, 15);
    });
}
export function useAccountLabel(id) {
    const [value, setValue] = useState();
    const [error, setError] = useState(false);
    useEffect(() => {
        let live = true;
        setValue(undefined);
        setError(false);
        if (!id)
            return;
        const refresh = () => lookup(id).then(v => { if (live) {
            setValue(v);
            setError(false);
        } }, () => { if (live) {
            setValue(undefined);
            setError(true);
        } });
        void refresh();
        const timer = setInterval(refresh, 31000);
        window.addEventListener(changed, refresh);
        return () => { live = false; clearInterval(timer); window.removeEventListener(changed, refresh); };
    }, [id]);
    return { value, error };
}
export function AccountBadge({ id, compact = false }) {
    const { value } = useAccountLabel(id);
    if (!value?.kind && !value?.is_bot && !value?.verified)
        return null;
    const label = value.kind === "team" ? "Команда SocialNet" : "Сервис SocialNet";
    return h("span", { class: "account-labels" },
        value.verified && h("a", { class: "account-label verified-page", href: "/settings?tab=verification", title: "\u0412\u0435\u0440\u0438\u0444\u0438\u0446\u0438\u0440\u043E\u0432\u0430\u043D\u043D\u0430\u044F \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0430 \u2014 \u043F\u0440\u0438\u043D\u0430\u0434\u043B\u0435\u0436\u043D\u043E\u0441\u0442\u044C \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0430 \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0446\u0438\u0435\u0439", "aria-label": "\u0412\u0435\u0440\u0438\u0444\u0438\u0446\u0438\u0440\u043E\u0432\u0430\u043D\u043D\u0430\u044F \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0430" },
            h("svg", { viewBox: "0 0 20 20", "aria-hidden": "true" },
                h("circle", { cx: "10", cy: "10", r: "9", fill: "currentColor" }),
                h("path", { d: "m5 10 3 3 7-7", fill: "none", stroke: "white", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round" })),
            !compact && "Страница подтверждена"),
        value.kind && h("span", { class: "account-label" + (compact ? " compact" : ""), title: label, "aria-label": label },
            h("svg", { viewBox: "0 0 20 20", "aria-hidden": "true" },
                h("path", { fill: "currentColor", d: "m10 0 3 2 3.5.5.8 3.5L20 10l-2.7 3-.8 3.5-3.5.5-3 3-3-3-3.5-.5-.8-3.5L0 10l2.7-4 .8-3.5L7 2Z" }),
                h("path", { d: "m5.7 10 2.7 2.7 5.8-6", fill: "none", stroke: "white", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" })),
            !compact && label),
        value.is_bot && h("span", { class: "account-label bot" }, "\u0411\u043E\u0442"));
}
export function AccountSubtitle({ id }) {
    const { value } = useAccountLabel(id);
    return value?.kind === "service" ? h("small", null, "\u0421\u0435\u0440\u0432\u0438\u0441\u043D\u044B\u0435 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F") : value?.kind === "team" ? h("small", null, "\u041A\u043E\u043C\u0430\u043D\u0434\u0430 SocialNet") : value?.is_bot ? h("small", null, "\u0410\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438\u0439 \u043F\u043E\u043C\u043E\u0449\u043D\u0438\u043A") : null;
}
export function AccountLabelEditor({ id }) {
    const { value, error } = useAccountLabel(id);
    const [kind, setKind] = useState("");
    const [busy, setBusy] = useState(false);
    const [status, setStatus] = useState("");
    useEffect(() => { if (value)
        setKind(value.kind); }, [value?.kind, id]);
    async function save() {
        setBusy(true);
        setStatus("");
        try {
            await put(`/admin/users/${id}/account-label`, { kind });
            cache.delete(id);
            window.dispatchEvent(new Event(changed));
            setStatus("Отметка аккаунта сохранена.");
        }
        catch {
            setStatus("Не удалось сохранить отметку. Проверьте соединение и права администратора.");
        }
        finally {
            setBusy(false);
        }
    }
    return h("section", { class: "account-label-editor" },
        h("h3", null,
            "\u041E\u0444\u0438\u0446\u0438\u0430\u043B\u044C\u043D\u044B\u0439 \u0430\u043A\u043A\u0430\u0443\u043D\u0442 ",
            h(AccountBadge, { id: id })),
        h("p", null, "\u041E\u0442\u043C\u0435\u0442\u043A\u0430 \u0432\u0438\u0434\u043D\u0430 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F\u043C \u0438 \u043D\u0435 \u0438\u0437\u043C\u0435\u043D\u044F\u0435\u0442 \u043F\u0440\u0430\u0432\u0430 \u0434\u043E\u0441\u0442\u0443\u043F\u0430. \u00AB\u0411\u043E\u0442\u00BB \u043E\u043F\u0440\u0435\u0434\u0435\u043B\u044F\u0435\u0442\u0441\u044F \u0442\u0438\u043F\u043E\u043C \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430 \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438."),
        error ? h("p", { role: "alert" }, "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u043E\u0442\u043C\u0435\u0442\u043A\u0443. \u041E\u0431\u043D\u043E\u0432\u0438\u0442\u0435 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0443.") : h(Fragment, null,
            h("label", null,
                "\u0421\u0442\u0430\u0442\u0443\u0441 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430 ",
                h("select", { value: kind, disabled: busy || !value, onChange: e => setKind(e.currentTarget.value) },
                    h("option", { value: "" }, "\u0411\u0435\u0437 \u043E\u0444\u0438\u0446\u0438\u0430\u043B\u044C\u043D\u043E\u0439 \u043E\u0442\u043C\u0435\u0442\u043A\u0438"),
                    h("option", { value: "team" }, "\u041A\u043E\u043C\u0430\u043D\u0434\u0430 SocialNet"),
                    h("option", { value: "service" }, "\u0421\u0435\u0440\u0432\u0438\u0441 SocialNet"))),
            h("button", { disabled: busy || !value || kind === value.kind, onClick: save }, busy ? "Сохранение…" : "Сохранить отметку")),
        h("p", { role: "status" }, status));
}

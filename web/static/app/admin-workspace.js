import { Fragment, h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { can } from "./session.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
const labels = {
    users: "Пользователей", users_new_24h: "Новых за сутки", users_new_7d: "Новых за неделю",
    active_24h: "Заходили за сутки", banned: "Заблокировано",
    posts_24h: "Записей за сутки", comments_24h: "Комментариев за сутки",
    messages_24h: "Сообщений за сутки", open_reports: "Открытых жалоб",
    open_alerts: "Тревог детектора", new_vulnerability_reports: "Новых сообщений об уязвимостях",
    scheduled_posts_pending: "Отложенных записей", documents: "Документов", paid_kopecks_30d: "Оплачено за 30 дней",
    mean_latency_ms: "Средняя задержка API", errors_5xx: "Ошибок API с запуска",
    websockets: "Активных WebSocket", disk: "Свободно на диске", database: "База данных"
};
const metrics = Object.keys(labels);
const systemMetrics = ["mean_latency_ms", "errors_5xx", "websockets", "disk", "database"];
const activity = [["Регистрации", "users_new_24h"], ["Публикации", "posts_24h"],
    ["Комментарии", "comments_24h"], ["Сообщения", "messages_24h"]];
function baseLayout(name) {
    return { name, order: metrics, wide: [], hidden: [] };
}
function restore(key) {
    const fallback = { layouts: [baseLayout("Обзор")], active: 0, interval: 30 };
    try {
        const raw = localStorage.getItem(key);
        if (!raw)
            return fallback;
        const value = JSON.parse(raw);
        if (!Array.isArray(value.layouts) || !value.layouts.length)
            return fallback;
        function valid(keys) {
            if (!Array.isArray(keys))
                return [];
            return [...new Set(keys.filter(k => metrics.includes(k)))];
        }
        const layouts = value.layouts.slice(0, 6).map(item => ({
            name: item.name.trim().slice(0, 36) || "Сводка",
            order: [...new Set([...valid(item.order), ...metrics])],
            wide: valid(item.wide),
            hidden: valid(item.hidden)
        }));
        return { layouts, active: Number.isInteger(value.active) && layouts[value.active] ? value.active : 0,
            interval: [0, 15, 30, 60].includes(value.interval) ? value.interval : 30 };
    }
    catch {
        return fallback;
    }
}
function display(key, value) {
    if (value == null)
        return "—";
    if (key === "database")
        return value ? "В норме" : "Недоступна";
    if (key === "paid_kopecks_30d")
        return (value / 100).toLocaleString("ru", { style: "currency", currency: "RUB" });
    if (key === "disk")
        return (value / 1073741824).toLocaleString("ru", { maximumFractionDigits: 1 }) + " ГБ";
    if (key === "mean_latency_ms")
        return value.toLocaleString("ru", { maximumFractionDigits: 1 }) + " мс";
    return value.toLocaleString("ru");
}
function destination(key) {
    if (key === "open_reports" && can("reports.read"))
        return "/admin?tab=reports";
    if (key === "open_alerts" && can("security.read"))
        return "/admin?tab=alerts";
    if (systemMetrics.includes(key))
        return "/admin?tab=system";
    if (key === "paid_kopecks_30d" && can("finance.manage"))
        return "/admin?tab=monetization";
    return undefined;
}
function useSamples(seconds, includeSystem) {
    const [sample, setSample] = useState(null);
    const [error, setError] = useState(null);
    const [loading, setLoading] = useState(false);
    const [tick, setTick] = useState(0);
    useEffect(() => {
        let timer;
        let controller;
        const poll = async () => {
            if (document.hidden || controller)
                return;
            window.clearTimeout(timer);
            const current = new AbortController();
            controller = current;
            const timeout = window.setTimeout(() => current.abort(), 14000);
            setLoading(true);
            const [stats, system] = await Promise.allSettled([
                get("/admin/stats", current.signal),
                includeSystem ? get("/admin/system", current.signal) : Promise.resolve(undefined)
            ]);
            window.clearTimeout(timeout);
            if (controller !== current)
                return;
            controller = undefined;
            setLoading(false);
            if (stats.status === "rejected")
                setError(stats.reason);
            else {
                const values = stats.value;
                const health = system.status === "fulfilled" ? system.value : undefined;
                if (health) {
                    values.database = Number(health.database_ok);
                    values.disk = health.media_disk?.free;
                    values.mean_latency_ms = health.mean_latency_ms;
                    values.errors_5xx = health.errors_5xx;
                    values.websockets = health.websockets;
                }
                setSample(last => ({ values, previous: last?.values ?? {}, at: new Date(), lowDisk: !!health?.media_disk?.low }));
                setError(system.status === "rejected" ? system.reason : null);
            }
            if (seconds)
                timer = window.setTimeout(poll, seconds * 1000);
        };
        const stop = () => {
            window.clearTimeout(timer);
            controller?.abort();
            controller = undefined;
        };
        const visibility = () => {
            if (document.hidden) {
                stop();
                setLoading(false);
            }
            else if (seconds || !sample)
                void poll();
        };
        void poll();
        document.addEventListener("visibilitychange", visibility);
        return () => { stop(); document.removeEventListener("visibilitychange", visibility); };
    }, [seconds, includeSystem, tick]);
    return { sample, loading, error, refresh: () => setTick(n => n + 1) };
}
function toggle(ids, key) {
    return ids.includes(key) ? ids.filter(k => k !== key) : [...ids, key];
}
export function StatsTab({ user }) {
    const storage = "socialnet-dashboard-v1:" + user;
    const [prefs, setPrefs] = useState(() => restore(storage));
    const [temporary, setTemporary] = useState(false);
    const [draft, setDraft] = useState(null);
    const [newName, setNewName] = useState("");
    const drag = useRef(null);
    const [hover, setHover] = useState(null);
    const current = prefs.layouts[prefs.active];
    const layout = draft ?? current;
    const allowed = layout.order.filter(k => !systemMetrics.includes(k) || can("system.read"));
    const visible = allowed.filter(k => !layout.hidden.includes(k));
    const { sample, loading, error, refresh } = useSamples(prefs.interval, visible.some(k => systemMetrics.includes(k)));
    const d = sample?.values;
    function persist(next) {
        setPrefs(next);
        try {
            localStorage.setItem(storage, JSON.stringify(next));
            setTemporary(false);
        }
        catch {
            setTemporary(true);
        }
    }
    function move(from, to) {
        if (!draft || from === to)
            return;
        const order = [...layout.order];
        const index = order.indexOf(to);
        order.splice(order.indexOf(from), 1);
        order.splice(index, 0, from);
        setDraft({ ...layout, order });
    }
    function save(copy) {
        const name = (copy ? newName : layout.name).trim();
        if (!draft || !name || !visible.length)
            return;
        const updated = { ...draft, name };
        const layouts = copy ? [...prefs.layouts, updated] : prefs.layouts.map((l, i) => i === prefs.active ? updated : l);
        persist({ ...prefs, layouts, active: copy ? layouts.length - 1 : prefs.active });
        setDraft(null);
    }
    return h("section", { class: "workspace", "aria-label": "\u0420\u0430\u0431\u043E\u0447\u0435\u0435 \u043F\u0440\u043E\u0441\u0442\u0440\u0430\u043D\u0441\u0442\u0432\u043E" },
        h("div", { class: "workspace-toolbar" },
            h("label", null,
                "\u0420\u0430\u0431\u043E\u0447\u0435\u0435 \u043F\u0440\u043E\u0441\u0442\u0440\u0430\u043D\u0441\u0442\u0432\u043E",
                h("select", { value: prefs.active, disabled: !!draft, onChange: e => persist({ ...prefs, active: Number(e.currentTarget.value) }) }, prefs.layouts.map((l, i) => h("option", { key: i, value: i }, l.name)))),
            h("label", null,
                "\u0410\u0432\u0442\u043E\u043E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u0435",
                h("select", { value: prefs.interval, onChange: e => persist({ ...prefs, interval: Number(e.currentTarget.value) }) },
                    h("option", { value: 0 }, "\u0412\u0440\u0443\u0447\u043D\u0443\u044E"),
                    [15, 30, 60].map(n => h("option", { key: n, value: n },
                        n,
                        " \u0441\u0435\u043A.")))),
            h("button", { class: "ghost", disabled: loading, onClick: refresh }, loading ? "Обновляем…" : "Обновить"),
            !draft && h("button", { class: "primary", onClick: () => { setDraft(current); setNewName(""); } }, "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0432\u0438\u0434\u0436\u0435\u0442\u044B")),
        sample && h("p", { class: "muted workspace-time" },
            "\u041E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u043E \u0432 ",
            sample.at.toLocaleTimeString("ru"),
            " \u00B7 ",
            error ? "Часть данных недоступна" : "Изменения с предыдущего обновления"),
        temporary && h("p", { role: "status" }, "\u0411\u0440\u0430\u0443\u0437\u0435\u0440 \u0437\u0430\u043F\u0440\u0435\u0442\u0438\u043B \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0435. \u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0434\u0435\u0439\u0441\u0442\u0432\u0443\u044E\u0442 \u0434\u043E \u0437\u0430\u043A\u0440\u044B\u0442\u0438\u044F \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B."),
        h(ErrorLine, { error: error }),
        draft && h("section", { class: "workspace-editor", "aria-label": "\u041F\u0440\u0435\u0434\u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0441\u0432\u043E\u0434\u043A\u0438" },
            h("h2", null, "\u041F\u0440\u0435\u0434\u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0441\u0432\u043E\u0434\u043A\u0438"),
            h("p", null, "\u041F\u0435\u0440\u0435\u0442\u0430\u0441\u043A\u0438\u0432\u0430\u0439\u0442\u0435 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438 \u0438\u043B\u0438 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0439\u0442\u0435 \u0441\u0442\u0440\u0435\u043B\u043A\u0438. \u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F \u0432 \u044D\u0442\u043E\u043C \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435 \u0442\u043E\u043B\u044C\u043A\u043E \u0434\u043B\u044F \u0432\u0430\u0448\u0435\u0439 \u0443\u0447\u0451\u0442\u043D\u043E\u0439 \u0437\u0430\u043F\u0438\u0441\u0438."),
            h("label", null,
                "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435",
                h("input", { value: layout.name, maxLength: 36, onInput: e => setDraft({ ...layout, name: e.currentTarget.value }) })),
            h("div", { class: "workspace-checks" }, allowed.map(k => h("label", { key: k },
                h("input", { type: "checkbox", checked: visible.includes(k), disabled: visible.includes(k) && visible.length === 1, onChange: () => setDraft({ ...layout, hidden: toggle(layout.hidden, k) }) }),
                labels[k]))),
            h("div", { class: "row" },
                h("button", { class: "primary", disabled: !layout.name.trim() || !visible.length, onClick: () => save(false) }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C"),
                h("button", { class: "ghost", onClick: () => setDraft(null) }, "\u041E\u0442\u043C\u0435\u043D\u0430"),
                h("button", { class: "ghost", onClick: () => setDraft(baseLayout(current.name)) }, "\u0421\u0431\u0440\u043E\u0441\u0438\u0442\u044C \u0440\u0430\u0441\u043A\u043B\u0430\u0434\u043A\u0443"),
                prefs.layouts.length > 1 && h("button", { class: "ghost danger", onClick: () => {
                        if (!confirm("Удалить пространство «" + current.name + "»?"))
                            return;
                        persist({ ...prefs, active: 0, layouts: prefs.layouts.filter((_, i) => i !== prefs.active) });
                        setDraft(null);
                    } }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043F\u0440\u043E\u0441\u0442\u0440\u0430\u043D\u0441\u0442\u0432\u043E")),
            prefs.layouts.length < 6 && h("div", { class: "workspace-copy" },
                h("label", null,
                    "\u041D\u043E\u0432\u043E\u0435 \u043F\u0440\u043E\u0441\u0442\u0440\u0430\u043D\u0441\u0442\u0432\u043E",
                    h("input", { maxLength: 36, placeholder: "\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440, \u0414\u0435\u0436\u0443\u0440\u0441\u0442\u0432\u043E", value: newName, onInput: e => setNewName(e.currentTarget.value) })),
                h("button", { class: "ghost", disabled: !newName.trim() || !visible.length || prefs.layouts.some(l => l.name === newName.trim()), onClick: () => save(true) }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043A\u043E\u043F\u0438\u044E"))),
        !d ? !error && h(Loading, null) : h(Fragment, null,
            h("section", { class: "social-activity", "aria-label": "\u0410\u043A\u0442\u0438\u0432\u043D\u043E\u0441\u0442\u044C \u0437\u0430 \u0441\u0443\u0442\u043A\u0438" },
                h("h2", null, "\u0410\u043A\u0442\u0438\u0432\u043D\u043E\u0441\u0442\u044C \u0437\u0430 \u0441\u0443\u0442\u043A\u0438"),
                activity.map(([label, key]) => h("div", { key: key },
                    h("span", null, label),
                    h("progress", { "aria-label": label, max: Math.max(1, ...activity.map(([, k]) => d[k] ?? 0)), value: d[key] ?? 0 }),
                    h("strong", null, display(key, d[key]))))),
            h("ul", { class: "tiles workspace-grid" }, visible.map((key, index) => {
                const href = destination(key);
                const value = d[key];
                const last = sample?.previous[key];
                const diff = value != null && last != null && key !== "database" && key !== "disk" && key !== "mean_latency_ms" ? value - last : 0;
                const attention = (["open_reports", "open_alerts"].includes(key) && !!value) || (key === "database" && value === 0) || (key === "disk" && sample.lowDisk);
                const wide = layout.wide.includes(key);
                return h("li", { key: key, "data-widget": key, class: "tile" + (attention ? " attn" : "") + (wide ? " wide" : "") + (hover === key ? " over" : ""), draggable: !!draft, onDragStart: e => { drag.current = key; e.dataTransfer?.setData("text/plain", key); }, onDragOver: e => { if (drag.current) {
                        e.preventDefault();
                        setHover(key);
                    } }, onDragEnd: () => { drag.current = null; setHover(null); }, onDrop: e => { if (drag.current) {
                        e.preventDefault();
                        move(drag.current, key);
                        drag.current = null;
                        setHover(null);
                    } } },
                    h("span", { class: "tile-value" },
                        display(key, value),
                        diff !== 0 && h("small", { class: "workspace-delta" },
                            diff > 0 ? "+" : "",
                            display(key, diff))),
                    !draft && href ? h("a", { href: href }, labels[key]) : h("span", null, labels[key]),
                    draft && h("div", { class: "workspace-move" },
                        h("button", { class: "ghost", "aria-label": "Раньше · " + labels[key], disabled: !index, onClick: () => move(key, visible[index - 1]) }, "\u2190"),
                        h("button", { class: "ghost", "aria-label": "Позже · " + labels[key], disabled: index === visible.length - 1, onClick: () => move(key, visible[index + 1]) }, "\u2192"),
                        h("button", { class: "ghost", "aria-label": (wide ? "Сузить · " : "Расширить · ") + labels[key], onClick: () => setDraft({ ...layout, wide: toggle(layout.wide, key) }) }, wide ? "Уже" : "Шире")));
            }))));
}
const modes = [
    ["balanced", "Основной алгоритм", "Учитывает интересы, давность и популярность публикаций."],
    ["recent", "Сначала свежие", "Показывает новые публикации первыми внутри страницы рекомендаций."],
    ["diverse", "Больше разных авторов", "Реже показывает несколько публикаций одного автора или сообщества подряд."]
];
export function RecommendationPanel() {
    const resource = useLoad(() => get("/admin/recommendations"), []);
    const [draft, edit] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [saved, setSaved] = useState(false);
    const value = draft ?? resource.data;
    const manage = can("system.manage");
    async function save() {
        if (!value || busy || !manage)
            return;
        setBusy(true);
        setError(null);
        setSaved(false);
        try {
            resource.set(await put("/admin/recommendations", value));
            edit(null);
            setSaved(true);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    if (!value)
        return resource.error ? h(ErrorLine, { error: resource.error }) : h(Loading, null);
    return h("section", { class: "workspace-policy" },
        h("h2", null, "\u0420\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0438 \u043B\u0435\u043D\u0442\u044B"),
        h("p", null, "\u0418\u0437\u043C\u0435\u043D\u044F\u0435\u0442\u0441\u044F \u043F\u043E\u0440\u044F\u0434\u043E\u043A \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0439 \u0432\u043E \u0432\u043A\u043B\u0430\u0434\u043A\u0435 \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0439. \u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u043F\u0440\u0438\u0432\u0430\u0442\u043D\u043E\u0441\u0442\u0438, \u0431\u043B\u043E\u043A\u0438\u0440\u043E\u0432\u043A\u0438 \u0438 \u0441\u043A\u0440\u044B\u0442\u044B\u0435 \u0442\u0435\u043C\u044B \u043F\u0440\u043E\u0434\u043E\u043B\u0436\u0430\u044E\u0442 \u0434\u0435\u0439\u0441\u0442\u0432\u043E\u0432\u0430\u0442\u044C."),
        h("fieldset", { disabled: busy || !manage },
            h("legend", null, "\u042D\u043A\u0441\u043F\u0435\u0440\u0438\u043C\u0435\u043D\u0442 \u0441 \u043F\u043E\u0440\u044F\u0434\u043A\u043E\u043C \u0432\u044B\u0434\u0430\u0447\u0438"),
            modes.map(([mode, name, hint]) => h("label", { key: mode, class: "workspace-mode" },
                h("input", { type: "radio", name: "policy-mode", checked: value.mode === mode, onChange: () => { setSaved(false); edit({ ...value, mode, rollout: 0 }); } }),
                h("span", null,
                    h("strong", null, name),
                    h("small", null, hint)))),
            value.mode !== "balanced" && h("label", null,
                "\u0414\u043E\u043B\u044F \u0430\u0443\u0434\u0438\u0442\u043E\u0440\u0438\u0438 \u00B7 ",
                value.rollout,
                " %",
                h("input", { type: "range", min: 0, max: 100, step: 1, value: value.rollout, onInput: e => { setSaved(false); edit({ ...value, rollout: Number(e.currentTarget.value) }); } }))),
        h("p", null, value.rollout ? "Остальные пользователи останутся на основном алгоритме. При расширении группы текущие участники сохранят вариант." : "Все пользователи видят основной алгоритм."),
        h(ErrorLine, { error: error ?? resource.error }),
        saved && h("p", { role: "status" }, "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0439 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u044B."),
        h("div", { class: "row" },
            manage && h("button", { class: "primary", disabled: busy || !draft, onClick: save }, "\u041F\u0440\u0438\u043C\u0435\u043D\u0438\u0442\u044C"),
            h("button", { class: "ghost", disabled: busy, onClick: () => { edit(null); setSaved(false); setError(null); resource.reload(); } }, "\u0417\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0442\u0435\u043A\u0443\u0449\u0438\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438")));
}

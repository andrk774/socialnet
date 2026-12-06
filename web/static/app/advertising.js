import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post, put } from "./api.js";
import { ErrorLine, Loading } from "./ui.js";
import { useMe } from "./session.js";
const status = { draft: "Черновик", pending: "На модерации", active: "Одобрена", paused: "Приостановлена", rejected: "Отклонена" };
const money = (kopecks) => new Intl.NumberFormat("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 2 }).format(kopecks / 100);
const localTime = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
export function AdvertisingPage({ staff = false }) {
    const me = useMe();
    const [settings, setSettings] = useState(null);
    const [items, setItems] = useState([]);
    const [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const [ready, setReady] = useState(false), [editing, setEditing] = useState(null), [formKey, setFormKey] = useState(0);
    const [note, setNote] = useState({});
    const prefix = staff ? "/mod/ads" : "/ads";
    async function load() { const [s, list] = await Promise.all([get("/ads/settings"), get(prefix + "/campaigns")]); setSettings(s); setItems(list.items); setReady(true); }
    useEffect(() => { load().catch(setError); }, [staff]);
    async function action(c, act) { setBusy(true); setError(null); try {
        await post(`${prefix}/campaigns/${c.id}/action`, { action: act, note: note[c.id] || "" });
        await load();
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    async function save(e) {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        setBusy(true);
        setError(null);
        try {
            const body = { target_city: f.get("target_city"), title: f.get("title"), body: f.get("body"), advertiser: f.get("advertiser"), target_url: f.get("target_url"), budget_kopecks: Math.round(Number(f.get("budget")) * 100), starts_at: new Date(String(f.get("start"))).toISOString(), ends_at: new Date(String(f.get("end"))).toISOString() };
            if (editing)
                await put(`/ads/campaigns/${editing.id}`, body);
            else
                await post("/ads/campaigns", body);
            setEditing(null);
            setFormKey(n => n + 1);
            await load();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    const total = items.reduce((v, c) => ({ views: v.views + c.impressions, clicks: v.clicks + c.clicks, spent: v.spent + c.spent_milli_kopecks }), { views: 0, clicks: 0, spent: 0 });
    return h("section", { class: "ads-page" },
        h("header", { class: "ads-heading" },
            h("div", null,
                h("span", { class: "ads-badge" }, "\u0422\u0435\u0441\u0442\u043E\u0432\u044B\u0439 \u0440\u0435\u0436\u0438\u043C \u00B7 \u0431\u0435\u0437 \u0441\u043F\u0438\u0441\u0430\u043D\u0438\u0439"),
                h("h1", null, staff ? "Модерация рекламы" : "Кабинет рекламодателя"),
                h("p", null, "\u041A\u0430\u043C\u043F\u0430\u043D\u0438\u0438, \u043F\u043E\u043A\u0430\u0437\u044B \u0432 \u043B\u0435\u043D\u0442\u0435 \u0438 \u043F\u043E\u043D\u044F\u0442\u043D\u0430\u044F \u0441\u0442\u0430\u0442\u0438\u0441\u0442\u0438\u043A\u0430.")),
            !staff && (me?.role === "admin" || me?.role === "moderator") && h("a", { class: "link", href: "/admin?tab=ads" }, "\u041C\u043E\u0434\u0435\u0440\u0430\u0446\u0438\u044F \u2192")),
        h("p", { class: "ads-disclosure" }, "\u0414\u0435\u043D\u044C\u0433\u0438 \u0438 \u043C\u043E\u043D\u0435\u0442\u044B \u0438\u0437 \u043A\u043E\u0448\u0435\u043B\u044C\u043A\u0430 \u043D\u0435 \u0441\u043F\u0438\u0441\u044B\u0432\u0430\u044E\u0442\u0441\u044F. \u0420\u0430\u0441\u0445\u043E\u0434 \u0440\u0430\u0441\u0441\u0447\u0438\u0442\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u043F\u043E \u0442\u0435\u0441\u0442\u043E\u0432\u043E\u043C\u0443 \u0442\u0430\u0440\u0438\u0444\u0443 CPM. \u041C\u043E\u0436\u043D\u043E \u0432\u044B\u0431\u0440\u0430\u0442\u044C \u0433\u043E\u0440\u043E\u0434 \u0438\u0437 \u043F\u0440\u043E\u0444\u0438\u043B\u044F \u0430\u0443\u0434\u0438\u0442\u043E\u0440\u0438\u0438. \u041F\u0443\u0441\u0442\u043E\u0439 \u0433\u043E\u0440\u043E\u0434 \u043E\u0437\u043D\u0430\u0447\u0430\u0435\u0442 \u043F\u043E\u043A\u0430\u0437 \u0432\u0441\u0435\u043C; \u0441\u043A\u0440\u044B\u0442\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435 \u043D\u0435 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u044E\u0442\u0441\u044F."),
        h(ErrorLine, { error: error }),
        !ready && !error && h(Loading, null),
        settings && h("div", { class: "ads-tariff" },
            h("strong", null, settings.enabled ? "Показ тестовой рекламы включён" : "Показ рекламы выключен"),
            h("span", null,
                "\u0422\u0435\u043A\u0443\u0449\u0438\u0439 \u0442\u0435\u0441\u0442\u043E\u0432\u044B\u0439 \u0442\u0430\u0440\u0438\u0444: ",
                money(settings.cpm_kopecks),
                " \u0437\u0430 1000 \u043F\u043E\u043A\u0430\u0437\u043E\u0432")),
        staff && me?.role === "admin" && settings && h("form", { class: "ads-settings", onSubmit: async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget); setBusy(true); setError(null); try {
                await put("/admin/ads/settings", { enabled: f.has("enabled"), cpm_kopecks: Math.round(Number(f.get("cpm")) * 100) });
                await load();
            }
            catch (x) {
                setError(x);
            }
            finally {
                setBusy(false);
            } } },
            h("label", null,
                h("input", { name: "enabled", type: "checkbox", defaultChecked: settings.enabled }),
                " \u041F\u043E\u043A\u0430\u0437\u044B\u0432\u0430\u0442\u044C \u0442\u0435\u0441\u0442\u043E\u0432\u044B\u0435 \u043E\u0431\u044A\u044F\u0432\u043B\u0435\u043D\u0438\u044F"),
            h("label", null,
                "\u0422\u0435\u0441\u0442\u043E\u0432\u044B\u0439 CPM, \u20BD",
                h("input", { name: "cpm", type: "number", min: "0", max: "100000", step: "0.01", defaultValue: settings.cpm_kopecks / 100, required: true })),
            h("button", { class: "primary", disabled: busy }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0442\u0430\u0440\u0438\u0444"),
            h("small", null, "\u041D\u043E\u0432\u044B\u0439 \u0442\u0430\u0440\u0438\u0444 \u043F\u0440\u0438\u043C\u0435\u043D\u044F\u0435\u0442\u0441\u044F \u043F\u0440\u0438 \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0435 \u0447\u0435\u0440\u043D\u043E\u0432\u0438\u043A\u0430 \u043D\u0430 \u043C\u043E\u0434\u0435\u0440\u0430\u0446\u0438\u044E. \u0423 \u0434\u0435\u0439\u0441\u0442\u0432\u0443\u044E\u0449\u0438\u0445 \u043A\u0430\u043C\u043F\u0430\u043D\u0438\u0439 \u0442\u0430\u0440\u0438\u0444 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0435\u0442\u0441\u044F.")),
        h("div", { class: "ads-metrics" },
            h("div", null,
                h("span", null, "\u041F\u043E\u043A\u0430\u0437\u044B"),
                h("strong", null, total.views)),
            h("div", null,
                h("span", null, "\u041A\u043B\u0438\u043A\u0438"),
                h("strong", null, total.clicks)),
            h("div", null,
                h("span", null, "CTR"),
                h("strong", null,
                    total.views ? (100 * total.clicks / total.views).toFixed(2) : "0",
                    "%")),
            h("div", null,
                h("span", null, "\u0422\u0435\u0441\u0442\u043E\u0432\u044B\u0439 \u0440\u0430\u0441\u0445\u043E\u0434"),
                h("strong", null, money(total.spent / 1000)))),
        !staff && h("details", { class: "ads-create", open: !!editing, key: formKey },
            h("summary", null, editing ? "Редактирование кампании" : "+ Новая кампания"),
            h("form", { onSubmit: save, class: "ads-form" },
                h("label", null,
                    "\u0417\u0430\u0433\u043E\u043B\u043E\u0432\u043E\u043A",
                    h("input", { name: "title", maxLength: 80, required: true, defaultValue: editing?.title || "" })),
                h("label", null,
                    "\u0422\u0435\u043A\u0441\u0442 \u043E\u0431\u044A\u044F\u0432\u043B\u0435\u043D\u0438\u044F",
                    h("textarea", { name: "body", maxLength: 500, required: true, rows: 3, defaultValue: editing?.body || "" })),
                h("label", null,
                    "\u0420\u0435\u043A\u043B\u0430\u043C\u043E\u0434\u0430\u0442\u0435\u043B\u044C",
                    h("input", { name: "advertiser", maxLength: 120, required: true, defaultValue: editing?.advertiser || "" })),
                h("label", null,
                    "HTTPS-\u0441\u0441\u044B\u043B\u043A\u0430",
                    h("input", { name: "target_url", type: "url", pattern: "https://.*", maxLength: 2048, required: true, placeholder: "https://example.com", defaultValue: editing?.target_url || "" })),
                h("label", null,
                    "\u0413\u043E\u0440\u043E\u0434 \u0430\u0443\u0434\u0438\u0442\u043E\u0440\u0438\u0438",
                    h("input", { name: "target_city", maxLength: 100, placeholder: "\u0412\u0441\u0435 \u0433\u043E\u0440\u043E\u0434\u0430", defaultValue: editing?.target_city || "" })),
                h("label", null,
                    "\u0422\u0435\u0441\u0442\u043E\u0432\u044B\u0439 \u0431\u044E\u0434\u0436\u0435\u0442, \u20BD",
                    h("input", { name: "budget", type: "number", min: "0.01", max: "10000000", step: "0.01", required: true, defaultValue: editing ? editing.budget_kopecks / 100 : 1000 })),
                h("div", { class: "ads-dates" },
                    h("label", null,
                        "\u041D\u0430\u0447\u0430\u043B\u043E",
                        h("input", { name: "start", type: "datetime-local", required: true, defaultValue: localTime(editing ? new Date(editing.starts_at) : new Date()) })),
                    h("label", null,
                        "\u041E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u0435",
                        h("input", { name: "end", type: "datetime-local", required: true, defaultValue: localTime(editing ? new Date(editing.ends_at) : new Date(Date.now() + 7 * 86400000)) }))),
                h("small", null, "\u041F\u043E\u0441\u043B\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u044F \u043E\u0442\u043F\u0440\u0430\u0432\u044C\u0442\u0435 \u043A\u0430\u043C\u043F\u0430\u043D\u0438\u044E \u043D\u0430 \u043C\u043E\u0434\u0435\u0440\u0430\u0446\u0438\u044E. \u041E\u0431\u044A\u044F\u0432\u043B\u0435\u043D\u0438\u0435 \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u043F\u043E\u0441\u043B\u0435 \u043E\u0434\u043E\u0431\u0440\u0435\u043D\u0438\u044F \u0438 \u0432 \u0443\u043A\u0430\u0437\u0430\u043D\u043D\u044B\u0439 \u043F\u0435\u0440\u0438\u043E\u0434."),
                h("button", { class: "primary", disabled: busy }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0447\u0435\u0440\u043D\u043E\u0432\u0438\u043A"),
                editing && h("button", { type: "button", onClick: () => { setEditing(null); setFormKey(n => n + 1); } }, "\u041E\u0442\u043C\u0435\u043D\u0430"))),
        ready && !items.length && h("div", { class: "ads-empty" },
            h("h2", null, "\u0417\u0434\u0435\u0441\u044C \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u043A\u0430\u043C\u043F\u0430\u043D\u0438\u0438"),
            h("p", null, staff ? "Объявления от рекламодателей будут доступны для проверки здесь." : "Создайте первое объявление, задайте срок и отправьте на проверку.")),
        h("div", { class: "ads-campaigns" }, items.map(c => h("article", { class: "ads-campaign", key: c.id },
            h("header", null,
                h("span", { class: `ads-status ads-${c.status}` }, status[c.status] || c.status),
                h("small", null,
                    "\u2116",
                    c.id,
                    new Date(c.ends_at) < new Date() ? " · срок завершён" : "",
                    c.spent_milli_kopecks + c.cpm_kopecks > c.budget_kopecks * 1000 ? " · бюджет исчерпан" : "")),
            h("div", { class: "ads-preview" },
                h("small", null,
                    "\u0422\u0435\u0441\u0442\u043E\u0432\u0430\u044F \u0440\u0435\u043A\u043B\u0430\u043C\u0430 \u00B7 ",
                    c.advertiser),
                h("h2", null, c.title),
                h("p", null, c.body),
                h("a", { href: c.target_url, target: "_blank", rel: "noopener noreferrer" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0441\u0441\u044B\u043B\u043A\u0443 \u2197")),
            h("dl", null,
                h("div", null,
                    h("dt", null, "\u041F\u0435\u0440\u0438\u043E\u0434"),
                    h("dd", null,
                        new Date(c.starts_at).toLocaleDateString("ru"),
                        " \u2014 ",
                        new Date(c.ends_at).toLocaleDateString("ru"))),
                h("div", null,
                    h("dt", null, "\u0422\u0430\u0440\u0438\u0444 \u0437\u0430 1000 \u043F\u043E\u043A\u0430\u0437\u043E\u0432"),
                    h("dd", null, money(c.cpm_kopecks))),
                h("div", null,
                    h("dt", null, "\u0411\u044E\u0434\u0436\u0435\u0442 / \u0442\u0435\u0441\u0442\u043E\u0432\u044B\u0439 \u0440\u0430\u0441\u0445\u043E\u0434"),
                    h("dd", null,
                        money(c.budget_kopecks),
                        " / ",
                        money(c.spent_milli_kopecks / 1000))),
                h("div", null,
                    h("dt", null, "\u041F\u043E\u043A\u0430\u0437\u044B / \u043A\u043B\u0438\u043A\u0438 / CTR"),
                    h("dd", null,
                        c.impressions,
                        " / ",
                        c.clicks,
                        " / ",
                        c.impressions ? (100 * c.clicks / c.impressions).toFixed(2) : "0",
                        "%"))),
            c.review_note && h("p", { class: "ads-review" },
                "\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439 \u043C\u043E\u0434\u0435\u0440\u0430\u0442\u043E\u0440\u0430: ",
                c.review_note),
            h("div", { class: "ads-actions" },
                !staff && h(Fragment, null,
                    (c.status === "draft" || c.status === "rejected") && h("button", { disabled: busy, onClick: () => { setEditing(c); setFormKey(n => n + 1); } }, "\u0420\u0435\u0434\u0430\u043A\u0442\u0438\u0440\u043E\u0432\u0430\u0442\u044C"),
                    c.status === "draft" && h("button", { class: "primary", disabled: busy || !settings?.cpm_kopecks, onClick: () => action(c, "submit") }, "\u041D\u0430 \u043C\u043E\u0434\u0435\u0440\u0430\u0446\u0438\u044E"),
                    c.status === "active" && h("button", { disabled: busy, onClick: () => action(c, "pause") }, "\u041F\u0440\u0438\u043E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C"),
                    c.status === "paused" && h("button", { disabled: busy, onClick: () => action(c, "resume") }, "\u0412\u043E\u0437\u043E\u0431\u043D\u043E\u0432\u0438\u0442\u044C")),
                staff && h(Fragment, null,
                    h("label", null,
                        "\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439",
                        h("input", { value: note[c.id] || "", maxLength: 1000, onInput: e => setNote({ ...note, [c.id]: e.currentTarget.value }) })),
                    c.status === "pending" && h("button", { class: "primary", disabled: busy || c.owner_id === me?.id, onClick: () => action(c, "approve") }, "\u041E\u0434\u043E\u0431\u0440\u0438\u0442\u044C"),
                    ["pending", "active", "paused"].includes(c.status) && h("button", { disabled: busy || !note[c.id]?.trim(), onClick: () => action(c, "reject") }, "\u041E\u0442\u043A\u043B\u043E\u043D\u0438\u0442\u044C / \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u0438\u0442\u044C")))))));
}
export function AdvertisementSlot() {
    const [ad, setAd] = useState(null);
    const ref = useRef(null);
    const seen = useRef(false);
    useEffect(() => { let alive = true; post("/ads/serve").then(v => { if (alive)
        setAd(v); }).catch(() => { }); return () => { alive = false; }; }, []);
    useEffect(() => {
        if (!ad || !ref.current)
            return;
        let timer, visible = false, stopped = false, pending = false;
        function cancel() { window.clearTimeout(timer); timer = undefined; }
        function check() { cancel(); if (!visible || document.hidden || seen.current || pending || stopped)
            return; timer = window.setTimeout(() => { pending = true; post("/ads/events", { token: ad.token, kind: "impression" }).then(() => { seen.current = true; }).catch(() => { }).finally(() => { pending = false; }); }, 1100); }
        const observer = new IntersectionObserver(entries => { visible = entries.some(e => e.isIntersecting && e.intersectionRatio >= .5); check(); }, { threshold: [0, .5, 1] });
        observer.observe(ref.current);
        document.addEventListener("visibilitychange", check);
        return () => { stopped = true; cancel(); observer.disconnect(); document.removeEventListener("visibilitychange", check); };
    }, [ad]);
    if (!ad)
        return null;
    return h("aside", { class: "ads-feed-card", ref: ref, "aria-label": "\u0422\u0435\u0441\u0442\u043E\u0432\u0430\u044F \u0440\u0435\u043A\u043B\u0430\u043C\u0430" },
        h("small", null,
            "\u0422\u0435\u0441\u0442\u043E\u0432\u0430\u044F \u0440\u0435\u043A\u043B\u0430\u043C\u0430 \u00B7 ",
            ad.advertiser),
        h("h2", null, ad.title),
        h("p", null, ad.body),
        h("a", { class: "primary", href: ad.target_url, target: "_blank", rel: "noopener noreferrer", onClick: () => { if (seen.current)
                void post("/ads/events", { token: ad.token, kind: "click" }).catch(() => { }); } }, "\u041F\u043E\u0434\u0440\u043E\u0431\u043D\u0435\u0435 \u2197"));
}

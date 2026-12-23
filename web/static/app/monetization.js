import { can } from "./session.js";
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { useLoad, Loading, ErrorLine } from "./ui.js";
function saveRevenue(days) {
    // Only UTC dates and integral counters. Never export buyer identifiers.
    const content = ["Дата UTC;Сумма после возвратов (коп.);Покупки"];
    for (const row of days) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(row.day) || !Number.isSafeInteger(row.net) || !Number.isSafeInteger(row.orders)) {
            alert("Сводка содержит неполные данные. Обновите страницу.");
            return;
        }
        content.push([row.day, row.net, row.orders].join(";"));
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(["\uFEFF", content.join("\r\n")], { type: "text/csv;charset=utf-8" }));
    link.download = "mango-revenue-" + new Date().toISOString().slice(0, 10) + ".csv";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
const segments = { new: "Новички", returning: "Вернувшиеся", paying: "Платящие", whales: "Крупные плательщики", all: "Все" };
const statuses = { backlog: "Бэклог", planned: "Запланировано", running: "В работе", review: "Разбор результатов", done: "Завершено", stopped: "Остановлено" };
const ratio = (a, b) => b ? a / b : null;
const rub = (n) => n === null ? "—" : n.toLocaleString("ru-RU", { style: "currency", currency: "RUB", maximumFractionDigits: 2 });
const pct = (n) => n === null ? "—" : `${n.toLocaleString("ru-RU", { maximumFractionDigits: 2 })}%`;
const blank = () => ({ title: "", quarter: "", segment: "all", status: "backlog", hypothesis: "", metric: "", guardrail: "Удержание, жалобы, возвраты", owner: "", result: "" });
function starter() {
    const names = ["Подписка «Плюс»: объяснение ценности", "Подарки и наборы стикеров", "Поддержка авторов и сезонные предложения", "Игровой ивент-пасс: проектирование экономики"];
    const now = new Date();
    const q = Math.floor(now.getMonth() / 3);
    return names.map((title, i) => ({ ...blank(), title, quarter: `${now.getFullYear() + Math.floor((q + i) / 4)} Q${(q + i) % 4 + 1}`, segment: ["new", "returning", "paying", "all"][i],
        hypothesis: ["A/B: обычная витрина против витрины с описанием преимуществ. Цена одинакова.", "A/B: отдельные стикеры против тематических наборов без искусственного дефицита.", "Проверить добровольную поддержку авторов и понятные сезонные предложения.", "Для отдельной игры описать бесплатную и платную лестницы наград, лимиты бустеров и баланс ресурсов. Сначала прототип."][i],
        metric: "До старта задать основную метрику, минимальный эффект, размер выборки и длительность.", guardrail: "Не ухудшать D7/D30, долю возвратов и жалоб. Не ограничивать базовое общение." }));
}
export function MonetizationTab() {
    const [days, setDays] = useState(30);
    const data = useLoad(() => get(`/admin/monetization?days=${days}`), [days]);
    const [draft, setDraft] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [note, setNote] = useState("");
    if (!data.data)
        return data.error ? h(ErrorLine, { error: data.error }) : h(Loading, null);
    const { metrics: m, plan: saved } = data.data;
    const p = draft ?? saved;
    const change = (v) => { setDraft({ ...p, ...v }); setNote(""); };
    const item = (idx, v) => change({ items: p.items.map((x, i) => i === idx ? { ...x, ...v } : x) });
    const save = async () => { setBusy(true); setError(null); try {
        const r = await put("/admin/monetization/plan", p);
        setDraft({ ...p, version: r.version });
        setNote("План и цели сохранены.");
        data.reload();
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } };
    const arpu = ratio(m.net / 100, m.active), arppu = ratio(m.net / 100, m.payers), conversion = ratio(m.first_paid * 100, m.registered), paying = ratio(m.payers * 100, m.active), ltv = ratio(m.lifetime_net / 100, m.users);
    const roi = p.cost_days === days && p.costs > 0 ? (m.net / 100 - p.costs) / p.costs * 100 : null;
    const kpis = [["arpu", "ARPU", arpu, rub(arpu)], ["arppu", "ARPPU", arppu, rub(arppu)], ["conversion", "Первый платёж", conversion, pct(conversion)], ["paying", "Доля платящих", paying, pct(paying)], ["ltv", "Накопленный доход / пользователь", ltv, rub(ltv)], ["roi", "ROI по указанным расходам", roi, pct(roi)]];
    const download = () => { const url = URL.createObjectURL(new Blob([JSON.stringify({ metrics: m, plan: p }, null, 2)], { type: "application/json" })); const a = document.createElement("a"); a.href = url; a.download = "socialnet-monetization.json"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
    return h("div", { class: "monetization" },
        h("section", null,
            h("div", { class: "row" },
                h("h2", null, "\u041C\u043E\u043D\u0435\u0442\u0438\u0437\u0430\u0446\u0438\u044F"),
                can("system.manage") && h("a", { href: "/admin?tab=yookassa" }, "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u042EKassa"),
                h("label", null,
                    "\u041F\u0435\u0440\u0438\u043E\u0434 ",
                    h("select", { value: days, onChange: e => setDays(+e.currentTarget.value) }, [7, 30, 90].map(d => h("option", { value: d },
                        d,
                        " \u0434\u043D\u0435\u0439")))),
                h("button", { class: "ghost", onClick: () => data.reload() }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C"),
                h("button", { class: "ghost", onClick: download }, "\u042D\u043A\u0441\u043F\u043E\u0440\u0442 JSON")),
            h(ErrorLine, { error: data.error }),
            h("p", { class: "muted" }, "\u0417\u0430\u043A\u0430\u0437\u044B \u0437\u0430 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u044B\u0439 \u043F\u0435\u0440\u0438\u043E\u0434 \u043F\u043E \u0434\u0430\u0442\u0435 \u0441\u043E\u0437\u0434\u0430\u043D\u0438\u044F, RUB. \u0412\u043E\u0437\u0432\u0440\u0430\u0442\u044B \u0443\u0447\u0442\u0435\u043D\u044B \u043D\u0430 \u0442\u0435\u043A\u0443\u0449\u0438\u0439 \u043C\u043E\u043C\u0435\u043D\u0442. \u041D\u0430\u0447\u0438\u0441\u043B\u0435\u043D\u0438\u044F \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440\u0430 \u0438 \u043F\u0435\u0440\u0435\u0432\u043E\u0434\u044B \u043C\u043E\u043D\u0435\u0442 \u043D\u0435 \u044F\u0432\u043B\u044F\u044E\u0442\u0441\u044F \u0432\u044B\u0440\u0443\u0447\u043A\u043E\u0439."),
            h("ul", { class: "tiles" }, kpis.map(([key, label, value, text]) => h("li", { class: "tile", key: key },
                h("span", null, label),
                h("strong", { class: "tile-value" }, text),
                h("small", null,
                    "\u0426\u0435\u043B\u044C: ",
                    p.targets[key] ?? "не задана",
                    p.targets[key] !== undefined && value !== null ? value >= p.targets[key] ? " · достигнута" : " · ниже цели" : "")))),
            h("p", null,
                "\u041E\u043F\u043B\u0430\u0447\u0435\u043D\u043E: ",
                rub(m.gross / 100),
                " \u00B7 \u0412\u043E\u0437\u0432\u0440\u0430\u0442\u044B: ",
                rub(m.refunds / 100),
                " \u00B7 \u041F\u043E\u0441\u043B\u0435 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u043E\u0432: ",
                rub(m.net / 100)),
            h("p", null,
                "\u0410\u043A\u0442\u0438\u0432\u043D\u044B\u0445: ",
                m.active,
                " \u00B7 \u041F\u043B\u0430\u0442\u0435\u043B\u044C\u0449\u0438\u043A\u043E\u0432: ",
                m.payers,
                " \u00B7 \u041F\u043E\u043A\u0443\u043F\u043E\u043A: ",
                m.orders,
                " \u00B7 \u0421\u0440\u0435\u0434\u043D\u0438\u0439 \u0447\u0435\u043A \u043F\u043E\u0441\u043B\u0435 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u043E\u0432: ",
                rub(ratio(m.net / 100, m.orders)),
                " \u00B7 \u041F\u043E\u043A\u0443\u043F\u043E\u043A \u043D\u0430 \u043F\u043B\u0430\u0442\u0435\u043B\u044C\u0449\u0438\u043A\u0430: ",
                ratio(m.orders, m.payers)?.toFixed(2) ?? "—"),
            h("details", null,
                h("summary", null, "\u041A\u0430\u043A \u0441\u0447\u0438\u0442\u0430\u044E\u0442\u0441\u044F \u043F\u043E\u043A\u0430\u0437\u0430\u0442\u0435\u043B\u0438"),
                h("p", null, "ARPU \u2014 \u0434\u043E\u0445\u043E\u0434 \u043F\u043E\u0441\u043B\u0435 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u043E\u0432 / \u0430\u043A\u0442\u0438\u0432\u043D\u044B\u0435 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u0438. \u0410\u043A\u0442\u0438\u0432\u043D\u044B\u0435 \u2014 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u0438 \u0441 \u043F\u0440\u043E\u0434\u0443\u043A\u0442\u043E\u0432\u044B\u043C\u0438 \u0441\u043E\u0431\u044B\u0442\u0438\u044F\u043C\u0438 \u0438\u043B\u0438 \u043E\u043F\u043B\u0430\u0442\u043E\u0439 \u0437\u0430 \u043F\u0435\u0440\u0438\u043E\u0434. ARPPU \u2014 \u0442\u043E\u0442 \u0436\u0435 \u0434\u043E\u0445\u043E\u0434 / \u043F\u043B\u0430\u0442\u0435\u043B\u044C\u0449\u0438\u043A\u0438. \u041F\u043E\u043B\u043D\u043E\u0441\u0442\u044C\u044E \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0451\u043D\u043D\u044B\u0435 \u043E\u043F\u043B\u0430\u0442\u044B \u043E\u0441\u0442\u0430\u044E\u0442\u0441\u044F \u0432 \u0447\u0438\u0441\u043B\u0435 \u043F\u043E\u043A\u0443\u043F\u043E\u043A \u0438 \u043F\u043B\u0430\u0442\u0435\u043B\u044C\u0449\u0438\u043A\u043E\u0432."),
                h("p", null, "\u041F\u0435\u0440\u0432\u044B\u0439 \u043F\u043B\u0430\u0442\u0451\u0436 \u2014 \u0434\u043E\u043B\u044F \u0437\u0430\u0440\u0435\u0433\u0438\u0441\u0442\u0440\u0438\u0440\u043E\u0432\u0430\u043D\u043D\u044B\u0445 \u0437\u0430 \u043F\u0435\u0440\u0438\u043E\u0434, \u043E\u043F\u043B\u0430\u0442\u0438\u0432\u0448\u0438\u0445 \u043A \u0442\u0435\u043A\u0443\u0449\u0435\u043C\u0443 \u043C\u043E\u043C\u0435\u043D\u0442\u0443. \u041D\u0430\u043A\u043E\u043F\u043B\u0435\u043D\u043D\u044B\u0439 \u0434\u043E\u0445\u043E\u0434 \u2014 \u043D\u0430\u0431\u043B\u044E\u0434\u0430\u0435\u043C\u044B\u0439 \u0434\u043E\u0445\u043E\u0434 \u0437\u0430 \u0432\u0441\u044E \u0438\u0441\u0442\u043E\u0440\u0438\u044E / \u0432\u0441\u0435 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u0438; \u044D\u0442\u043E \u043D\u0435 \u043F\u0440\u043E\u0433\u043D\u043E\u0437 LTV. ROI \u0443\u0447\u0438\u0442\u044B\u0432\u0430\u0435\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u0432\u0440\u0443\u0447\u043D\u0443\u044E \u0443\u043A\u0430\u0437\u0430\u043D\u043D\u044B\u0435 \u0440\u0430\u0441\u0445\u043E\u0434\u044B: \u0432\u043A\u043B\u044E\u0447\u0438\u0442\u0435 \u043A\u043E\u043C\u0438\u0441\u0441\u0438\u0438, \u043F\u0440\u0438\u0432\u043B\u0435\u0447\u0435\u043D\u0438\u0435 \u0438 \u043E\u0431\u0441\u043B\u0443\u0436\u0438\u0432\u0430\u043D\u0438\u0435. \u0411\u0435\u0437 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u0434\u043B\u044F \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u043E\u0433\u043E \u043F\u0435\u0440\u0438\u043E\u0434\u0430 ROI \u043D\u0435 \u0440\u0430\u0441\u0441\u0447\u0438\u0442\u044B\u0432\u0430\u0435\u0442\u0441\u044F."),
                h("p", null, "\u0411\u043E\u0442\u044B \u0438\u0441\u043A\u043B\u044E\u0447\u0435\u043D\u044B. \u0414\u043D\u0438 \u0433\u0440\u0430\u0444\u0438\u043A\u0430 \u2014 UTC. \u041E\u0442\u0447\u0451\u0442 \u043F\u043E \u0437\u0430\u043A\u0430\u0437\u0430\u043C \u043D\u0435 \u0437\u0430\u043C\u0435\u043D\u044F\u0435\u0442 \u0431\u0443\u0445\u0433\u0430\u043B\u0442\u0435\u0440\u0441\u043A\u0438\u0439 \u043E\u0442\u0447\u0451\u0442 \u043E \u0434\u0432\u0438\u0436\u0435\u043D\u0438\u0438 \u0434\u0435\u043D\u0435\u0433. \u041F\u043E\u0437\u0434\u043D\u0438\u0439 \u0432\u043E\u0437\u0432\u0440\u0430\u0442 \u043C\u0435\u043D\u044F\u0435\u0442 \u0438\u0441\u0442\u043E\u0440\u0438\u0447\u0435\u0441\u043A\u0438\u0435 \u043F\u043E\u043A\u0430\u0437\u0430\u0442\u0435\u043B\u0438."))),
        h("section", null,
            h("h2", null, "\u0412\u043E\u0440\u043E\u043D\u043A\u0430 \u043D\u043E\u0432\u044B\u0445 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u0435\u0439"),
            h("div", { class: "monetization-funnel" }, [["Регистрация", m.registered], ["Первый платёж", m.first_paid], ["Повторная покупка", m.repeat_paid]].map(([label, n]) => h("article", null,
                h("strong", null, n),
                h("span", null, label)))),
            h("p", { class: "muted" },
                "\u041E\u0434\u043D\u0430 \u043A\u043E\u0433\u043E\u0440\u0442\u0430: \u0440\u0435\u0433\u0438\u0441\u0442\u0440\u0430\u0446\u0438\u0438 \u0437\u0430 ",
                days,
                " \u0434\u043D\u0435\u0439, \u043F\u043E\u043A\u0443\u043F\u043A\u0438 \u0434\u043E \u0442\u0435\u043A\u0443\u0449\u0435\u0433\u043E \u043C\u043E\u043C\u0435\u043D\u0442\u0430. \u0418\u0441\u0442\u043E\u0440\u0438\u0447\u0435\u0441\u043A\u043E\u0433\u043E \u043F\u0435\u0440\u0432\u043E\u0433\u043E \u0432\u0445\u043E\u0434\u0430 \u043D\u0435\u0442, \u043F\u043E\u044D\u0442\u043E\u043C\u0443 \u043D\u0430\u0447\u0430\u043B\u043E \u0432\u043E\u0440\u043E\u043D\u043A\u0438 \u2014 \u0440\u0435\u0433\u0438\u0441\u0442\u0440\u0430\u0446\u0438\u044F."),
            h("h3", null, "\u0412\u0438\u0442\u0440\u0438\u043D\u0430 \u0438 \u043F\u043B\u0430\u0442\u0435\u0436\u0438"),
            h("p", null,
                "\u0423\u043D\u0438\u043A\u0430\u043B\u044C\u043D\u044B\u0435 \u043F\u043E\u0441\u0435\u0442\u0438\u0442\u0435\u043B\u0438 \u0432\u0438\u0442\u0440\u0438\u043D\u044B: ",
                m.events.store_view ?? 0,
                " \u00B7 \u041D\u0430\u0436\u0430\u043B\u0438 \u043F\u043E\u043A\u0443\u043F\u043A\u0443: ",
                m.events.buy_click ?? 0,
                " \u00B7 \u0421\u043E\u0437\u0434\u0430\u043D\u043E \u0437\u0430\u043A\u0430\u0437\u043E\u0432: ",
                m.attempts,
                " \u00B7 \u041E\u0448\u0438\u0431\u043A\u0438 \u0441\u043E\u0437\u0434\u0430\u043D\u0438\u044F: ",
                m.errors,
                " \u00B7 \u041E\u0442\u043C\u0435\u043D\u0435\u043D\u043E: ",
                m.canceled),
            h("p", { class: "muted" },
                "\u0421\u043E\u0431\u044B\u0442\u0438\u044F \u0432\u0438\u0442\u0440\u0438\u043D\u044B \u0441\u043E\u0431\u0438\u0440\u0430\u044E\u0442\u0441\u044F \u0441 ",
                m.tracking_since ? new Date(m.tracking_since).toLocaleString("ru") : "первого посещения после обновления",
                ". \u042D\u0442\u043E \u043D\u0435\u0437\u0430\u0432\u0438\u0441\u0438\u043C\u044B\u0435 \u0441\u0447\u0451\u0442\u0447\u0438\u043A\u0438, \u0430 \u043D\u0435 \u0441\u0442\u0440\u043E\u0433\u0430\u044F \u043F\u043E\u0441\u043B\u0435\u0434\u043E\u0432\u0430\u0442\u0435\u043B\u044C\u043D\u0430\u044F \u0432\u043E\u0440\u043E\u043D\u043A\u0430. \u041D\u0435\u0437\u0430\u0432\u0435\u0440\u0448\u0451\u043D\u043D\u044B\u0439 \u0437\u0430\u043A\u0430\u0437 \u043D\u0435 \u0441\u0447\u0438\u0442\u0430\u0435\u0442\u0441\u044F \u043E\u0442\u043A\u0430\u0437\u043E\u043C.")),
        h("section", null,
            h("h2", null, "\u0414\u043E\u0445\u043E\u0434 \u043F\u043E \u0434\u043D\u044F\u043C"),
            m.daily.length > 0 && h("button", { onClick: () => saveRevenue(m.daily) }, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C \u0441\u0432\u043E\u0434\u043A\u0443 CSV"),
            m.daily.length ? h("div", { class: "monetization-table" },
                h("table", null,
                    h("thead", null,
                        h("tr", null,
                            h("th", null, "\u0414\u0430\u0442\u0430 UTC"),
                            h("th", null, "\u041F\u043E\u0441\u043B\u0435 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u043E\u0432"),
                            h("th", null, "\u041F\u043E\u043A\u0443\u043F\u043A\u0438"),
                            h("th", null, "\u0414\u0438\u043D\u0430\u043C\u0438\u043A\u0430"))),
                    h("tbody", null, m.daily.map(d => h("tr", null,
                        h("td", null, d.day),
                        h("td", null, rub(d.net / 100)),
                        h("td", null, d.orders),
                        h("td", null,
                            h("meter", { min: 0, max: Math.max(1, ...m.daily.map(x => x.net)), value: d.net }))))))) : h("p", { class: "muted" }, "\u0417\u0430 \u043F\u0435\u0440\u0438\u043E\u0434 \u043D\u0435\u0442 \u043E\u043F\u043B\u0430\u0447\u0435\u043D\u043D\u044B\u0445 \u0437\u0430\u043A\u0430\u0437\u043E\u0432.")),
        h("section", null,
            h("h2", null, "\u041A\u043E\u0433\u043E\u0440\u0442\u044B \u0440\u0435\u0433\u0438\u0441\u0442\u0440\u0430\u0446\u0438\u0438 \u00B7 \u043F\u0435\u0440\u0432\u044B\u0435 30 \u0434\u043D\u0435\u0439"),
            h("div", { class: "monetization-table" },
                h("table", null,
                    h("thead", null,
                        h("tr", null,
                            h("th", null, "\u041C\u0435\u0441\u044F\u0446"),
                            h("th", null, "\u0420\u0435\u0433\u0438\u0441\u0442\u0440\u0430\u0446\u0438\u0438"),
                            h("th", null, "\u0414\u043E\u0441\u0442\u0438\u0433\u043B\u0438 30 \u0434\u043D\u0435\u0439"),
                            h("th", null, "\u041F\u043B\u0430\u0442\u044F\u0449\u0438\u0435 D30"),
                            h("th", null, "\u041A\u043E\u043D\u0432\u0435\u0440\u0441\u0438\u044F D30"),
                            h("th", null, "\u0414\u043E\u0445\u043E\u0434 D30 / \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044C"))),
                    h("tbody", null, m.cohorts.map(c => h("tr", null,
                        h("td", null, c.month),
                        h("td", null, c.users),
                        h("td", null, c.mature),
                        h("td", null, c.payers30),
                        h("td", null, pct(ratio(c.payers30 * 100, c.mature))),
                        h("td", null, rub(ratio(c.net30 / 100, c.mature)))))))),
            h("p", { class: "muted" }, "\u041F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u0438 \u043C\u043E\u043B\u043E\u0436\u0435 30 \u0434\u043D\u0435\u0439 \u0438\u0441\u043A\u043B\u044E\u0447\u0435\u043D\u044B \u0438\u0437 D30. \u041F\u043E\u0441\u043B\u0435 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u043E\u0432, \u0431\u0435\u0437 \u043F\u0440\u043E\u0433\u043D\u043E\u0437\u0438\u0440\u043E\u0432\u0430\u043D\u0438\u044F \u0431\u0443\u0434\u0443\u0449\u0438\u0445 \u043F\u043E\u043A\u0443\u043F\u043E\u043A.")),
        h("section", null,
            h("h2", null, "\u0421\u0435\u0433\u043C\u0435\u043D\u0442\u044B"),
            h("ul", { class: "tiles" }, Object.entries({ ...segments, active_free: "Активные без оплаты за период", inactive: "Без активности за период" }).filter(([k]) => k !== "all").map(([k, v]) => h("li", { class: "tile" },
                h("strong", null, m.segments[k] ?? 0),
                h("span", null, v)))),
            h("p", { class: "muted" },
                "\u0421\u0435\u0433\u043C\u0435\u043D\u0442\u044B \u043D\u0435 \u043F\u0435\u0440\u0435\u0441\u0435\u043A\u0430\u044E\u0442\u0441\u044F: \u0441\u043D\u0430\u0447\u0430\u043B\u0430 \u043A\u0440\u0443\u043F\u043D\u044B\u0435 \u043F\u043B\u0430\u0442\u0435\u043B\u044C\u0449\u0438\u043A\u0438 \u043E\u0442 ",
                saved.whale_rub,
                " \u20BD \u0437\u0430 \u0432\u0441\u044E \u0438\u0441\u0442\u043E\u0440\u0438\u044E \u043F\u043E\u0441\u043B\u0435 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u043E\u0432, \u0437\u0430\u0442\u0435\u043C \u043F\u043B\u0430\u0442\u044F\u0449\u0438\u0435 \u0437\u0430 \u043F\u0435\u0440\u0438\u043E\u0434, \u043D\u043E\u0432\u0438\u0447\u043A\u0438 \u0434\u043E 7 \u0434\u043D\u0435\u0439, \u0432\u0435\u0440\u043D\u0443\u0432\u0448\u0438\u0435\u0441\u044F, \u043E\u0441\u0442\u0430\u043B\u044C\u043D\u044B\u0435. \u0412\u0435\u0440\u043D\u0443\u0432\u0448\u0438\u0435\u0441\u044F \u2014 \u0430\u043A\u0442\u0438\u0432\u043D\u044B \u0441\u0435\u0439\u0447\u0430\u0441, \u043F\u0440\u043E\u043F\u0443\u0441\u0442\u0438\u043B\u0438 \u043F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0438\u0439 \u0440\u0430\u0432\u043D\u044B\u0439 \u043F\u0435\u0440\u0438\u043E\u0434, \u043D\u043E \u0438\u043C\u0435\u044E\u0442 \u0431\u043E\u043B\u0435\u0435 \u0440\u0430\u043D\u043D\u0438\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u044F. \u041D\u0435\u0434\u043E\u0441\u0442\u0430\u0442\u043E\u043A \u0438\u0441\u0442\u043E\u0440\u0438\u0438 \u043D\u0435 \u0441\u0447\u0438\u0442\u0430\u0435\u0442\u0441\u044F \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0435\u043D\u0438\u0435\u043C.")),
        h("fieldset", { disabled: busy },
            h("legend", null, "\u0426\u0435\u043B\u0438 \u0438 \u043F\u043B\u0430\u043D \u043A\u043E\u043C\u0430\u043D\u0434\u044B"),
            h("div", { class: "admin-edit-fields" },
                kpis.map(([key, label]) => h("label", null,
                    label,
                    " \u00B7 \u0446\u0435\u043B\u044C",
                    h("input", { type: "number", min: "0", step: "0.01", value: p.targets[key] ?? "", onInput: e => { const targets = { ...p.targets }; if (e.currentTarget.value === "")
                            delete targets[key];
                        else
                            targets[key] = +e.currentTarget.value; change({ targets }); } }))),
                h("label", null,
                    "\u0420\u0430\u0441\u0445\u043E\u0434\u044B, \u20BD",
                    h("input", { type: "number", min: "0", value: p.costs, onInput: e => change({ costs: +e.currentTarget.value }) })),
                h("label", null,
                    "\u041F\u0435\u0440\u0438\u043E\u0434 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432",
                    h("select", { value: p.cost_days, onChange: e => change({ cost_days: +e.currentTarget.value }) }, [7, 30, 90].map(d => h("option", { value: d },
                        d,
                        " \u0434\u043D\u0435\u0439")))),
                h("label", null,
                    "\u041A\u0440\u0443\u043F\u043D\u044B\u0439 \u043F\u043B\u0430\u0442\u0435\u043B\u044C\u0449\u0438\u043A \u043E\u0442, \u20BD",
                    h("input", { type: "number", min: "1", value: p.whale_rub, onInput: e => change({ whale_rub: +e.currentTarget.value }) }))),
            h("h2", null, "\u0414\u043E\u0440\u043E\u0436\u043D\u0430\u044F \u043A\u0430\u0440\u0442\u0430 \u0438 \u044D\u043A\u0441\u043F\u0435\u0440\u0438\u043C\u0435\u043D\u0442\u044B"),
            h("p", { class: "muted" }, "\u041F\u043B\u0430\u043D\u0438\u0440\u043E\u0432\u0430\u043D\u0438\u0435 \u0433\u0438\u043F\u043E\u0442\u0435\u0437, \u0441\u043F\u0440\u0438\u043D\u0442\u043E\u0432 \u0438 \u0440\u0435\u0442\u0440\u043E\u0441\u043F\u0435\u043A\u0442\u0438\u0432. \u0421\u0442\u0430\u0442\u0443\u0441 \u00AB\u0412 \u0440\u0430\u0431\u043E\u0442\u0435\u00BB \u043D\u0435 \u0432\u043A\u043B\u044E\u0447\u0430\u0435\u0442 \u043F\u043B\u0430\u0442\u043D\u0443\u044E \u043C\u0435\u0445\u0430\u043D\u0438\u043A\u0443 \u0438 \u043D\u0435 \u0440\u0430\u0441\u043F\u0440\u0435\u0434\u0435\u043B\u044F\u0435\u0442 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u0435\u0439 \u0432 A/B-\u0442\u0435\u0441\u0442. \u0426\u0435\u043B\u0438 \u0437\u0430\u0434\u0430\u0439\u0442\u0435 \u043F\u043E\u0441\u043B\u0435 \u0437\u0430\u043C\u0435\u0440\u0430 \u0431\u0430\u0437\u043E\u0432\u044B\u0445 \u043F\u043E\u043A\u0430\u0437\u0430\u0442\u0435\u043B\u0435\u0439."),
            h("div", { class: "row" },
                h("button", { class: "ghost", onClick: () => change({ items: [...p.items, blank()] }), disabled: p.items.length >= 100 }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0433\u0438\u043F\u043E\u0442\u0435\u0437\u0443"),
                !p.items.length && h("button", { class: "ghost", onClick: () => change({ items: starter() }) }, "\u0417\u0430\u043F\u043E\u043B\u043D\u0438\u0442\u044C \u043F\u043B\u0430\u043D \u043D\u0430 \u0447\u0435\u0442\u044B\u0440\u0435 \u043A\u0432\u0430\u0440\u0442\u0430\u043B\u0430")),
            p.items.map((x, i) => h("article", { class: "monetization-experiment" },
                h("div", { class: "admin-edit-fields" },
                    h("label", null,
                        "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435",
                        h("input", { maxLength: 160, value: x.title, onInput: e => item(i, { title: e.currentTarget.value }) })),
                    h("label", null,
                        "\u041A\u0432\u0430\u0440\u0442\u0430\u043B / \u0441\u043F\u0440\u0438\u043D\u0442",
                        h("input", { maxLength: 20, value: x.quarter, placeholder: "2027 Q1 / S1", onInput: e => item(i, { quarter: e.currentTarget.value }) })),
                    h("label", null,
                        "\u0410\u0443\u0434\u0438\u0442\u043E\u0440\u0438\u044F",
                        h("select", { value: x.segment, onChange: e => item(i, { segment: e.currentTarget.value }) }, Object.entries(segments).map(([k, v]) => h("option", { value: k }, v)))),
                    h("label", null,
                        "\u0421\u0442\u0430\u0442\u0443\u0441",
                        h("select", { value: x.status, onChange: e => item(i, { status: e.currentTarget.value }) }, Object.entries(statuses).map(([k, v]) => h("option", { value: k }, v)))),
                    h("label", null,
                        "\u041E\u0442\u0432\u0435\u0442\u0441\u0442\u0432\u0435\u043D\u043D\u044B\u0439",
                        h("input", { maxLength: 160, value: x.owner, onInput: e => item(i, { owner: e.currentTarget.value }) })),
                    h("label", null,
                        "\u0413\u0438\u043F\u043E\u0442\u0435\u0437\u0430, \u0432\u0430\u0440\u0438\u0430\u043D\u0442\u044B A/B \u0438 \u0432\u044B\u0431\u043E\u0440\u043A\u0430",
                        h("textarea", { value: x.hypothesis, onInput: e => item(i, { hypothesis: e.currentTarget.value }) })),
                    h("label", null,
                        "\u041C\u0435\u0442\u0440\u0438\u043A\u0430 \u0443\u0441\u043F\u0435\u0445\u0430 \u0438 \u0441\u0440\u043E\u043A",
                        h("textarea", { value: x.metric, onInput: e => item(i, { metric: e.currentTarget.value }) })),
                    h("label", null,
                        "\u0423\u0441\u043B\u043E\u0432\u0438\u044F \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043A\u0438",
                        h("textarea", { value: x.guardrail, onInput: e => item(i, { guardrail: e.currentTarget.value }) })),
                    h("label", { class: "wide" },
                        "\u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442, \u0434\u0435\u043C\u043E, \u0441\u043E\u0433\u043B\u0430\u0441\u043E\u0432\u0430\u043D\u0438\u0435 \u0438 \u0440\u0435\u0442\u0440\u043E\u0441\u043F\u0435\u043A\u0442\u0438\u0432\u0430",
                        h("textarea", { value: x.result, onInput: e => item(i, { result: e.currentTarget.value }) }))),
                h("button", { class: "ghost danger", onClick: () => change({ items: p.items.filter((_, j) => j !== i) }) }, "\u0423\u0431\u0440\u0430\u0442\u044C \u0438\u0437 \u043F\u043B\u0430\u043D\u0430"))),
            h(ErrorLine, { error: error }),
            note && h("p", { role: "status" }, note),
            h("button", { class: "primary", onClick: save }, busy ? "Сохраняю…" : "Сохранить цели и план"),
            h("button", { class: "ghost", onClick: () => { setDraft(null); setError(null); data.reload(); } }, "\u0417\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0439 \u043F\u043B\u0430\u043D")));
}

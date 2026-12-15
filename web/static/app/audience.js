import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { Hours, Comparison, Demographics, AudienceChoice } from "./audience-insights.js";
import { get, post } from "./api.js";
import { Loading, ErrorLine, useLoad } from "./ui.js";
const names = { registration: "Источники регистраций", traffic: "Источники сеансов", departure: "Причины ухода", age: "Возраст", gender: "Пол", country: "Страны", region: "Регионы", city: "Города", sections: "Время в разделах, мин", platform: "Платформы", model: "Модели телефонов", os: "Операционные системы", version: "Версии приложения" };
const section = { feed: "Лента", music: "Музыка", clips: "Клипы", messages: "Сообщения", video: "Видео", search: "Поиск", profile: "Профиль", groups: "Сообщества", other: "Другие разделы" };
const channels = { direct: "Прямой переход", mail: "Почта", search: "Поиск", other: "Другое", social: "Соцсети", invite: "Приглашение", unknown: "Без данных", privacy: "Приватность", quality: "Стабильность", time: "Занимает много времени", unused: "Больше не пользуюсь", content: "Контент" };
const label = (g) => g.kind === "sections" ? section[g.label] || "Другие разделы" : ["traffic", "registration", "departure"].includes(g.kind) ? channels[g.label] || "Без данных" : g.label;
const num = (n) => n === null ? "—" : n.toLocaleString("ru-RU");
const percent = (n, d) => d ? num(Math.round(n / d * 1000) / 10) + "%" : "—";
const short = (d) => d.slice(8, 10) + "." + d.slice(5, 7);
function Chart({ rows, unit }) {
    const top = Math.max(1, ...rows.map(r => r.value));
    const [selected, set] = useState(rows.length - 1);
    const row = rows[selected] || rows[rows.length - 1];
    if (!row)
        return null;
    return h("div", { class: "au-chart" },
        h("span", { "aria-live": "polite" },
            short(row.date),
            " \u00B7 ",
            h("b", null, num(row.value)),
            " ",
            unit),
        h("div", null, rows.map((r, i) => h("button", { type: "button", key: r.date, title: r.date + " · " + r.value, "aria-label": r.date + ", " + r.value + " " + unit, "aria-pressed": r.date === row.date, onFocus: () => set(i), onMouseEnter: () => set(i), onClick: () => set(i) },
            h("span", { style: { height: Math.max(2, 100 * r.value / top) + "%" } })))),
        h("small", null,
            short(rows[0].date),
            h("span", null, short(rows[rows.length - 1].date))));
}
function exportExcel(a, days) {
    const esc = (s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    // All labels are typed string cells, even when a profile field begins with '='.
    function sheet(name, rows) {
        const columns = rows[0].map(() => '<Column ss:Width="170"/>').join("");
        return '<Worksheet ss:Name="' + name + '"><Table>' + columns + rows.map(row => '<Row>' + row.map(v => '<Cell><Data ss:Type="' + (typeof v === "number" ? "Number" : "String") + '">' + esc(String(v ?? "—")) + '</Data></Cell>').join("") + '</Row>').join("") + '</Table></Worksheet>';
    }
    const xml = '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
        sheet("Сводка", [["Показатель", "Значение"], ["Период, дней UTC", days], ["Пользователи", a.total], ["Возраст известен", a.age_count], ["Средний возраст", a.mean_age], ["Заполненность, %", a.completeness], ["Согласие на статистику", a.participating], ["Активные за 7 дней", a.week], ["Активные за 30 дней", a.month], ["Участники измерения", a.reporters], ["Минут за активный день", a.mean_minutes]]) +
        sheet("Распределение", [["Группа", "Категория", "Значение"], ...a.groups.map(g => [names[g.kind], label(g), g.count])]) +
        sheet("Активность", [["Дата UTC", "Посетители", "Новые аккаунты"], ...a.series.map(r => [r.d, r.active, r.joined])]) +
        sheet("Возвращаемость", [["День", "Группа", "Вернулись", "Доля"], ...a.retention.map(r => [r.n, r.cohort, r.returned, percent(r.returned, r.cohort)])]) +
        sheet("По часам", [["День недели, пн = 1", "Час UTC", "Сеансы"], ...(a.hours || []).map(r => [r.weekday, r.hour, r.sessions])]) +
        sheet("Возраст и пол", [["Возраст", "Пол", "Человек"], ...(a.mix || []).map(g => [g.band, g.gender, g.size])]) +
        sheet("Периоды", [["Период", "Посетители", "Регистрации", "Удаления"], ...(a.comparison || []).map((w, i) => [i ? "Предыдущий" : "Текущий", w.active, w.joined, w.departed]), ...(a.weeks || []).map(w => [w.monday, w.active, w.joined, w.departed])]) + '</Workbook>';
    const url = URL.createObjectURL(new Blob([xml], { type: "application/vnd.ms-excel;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "SocialNet-audience-" + days + "d.xml";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export function AudiencePanel() {
    const [days, setDays] = useState(30);
    return h("section", { class: "audience-report" },
        h("header", null,
            h("h2", null, "\u0410\u0443\u0434\u0438\u0442\u043E\u0440\u0438\u044F"),
            h("select", { value: days, "aria-label": "\u041F\u0435\u0440\u0438\u043E\u0434 \u043E\u0442\u0447\u0451\u0442\u0430", onChange: e => setDays(Number(e.currentTarget.value)) }, [7, 30, 90].map(n => h("option", { key: n, value: n },
                n,
                " \u0434\u043D\u0435\u0439")))),
        h(Report, { key: days, days: days }));
}
function Report({ days }) {
    const { data: a, error, reload } = useLoad(() => get("/admin/audience?days=" + days), [days]);
    const [joined, setJoined] = useState(false);
    if (error)
        return h(Fragment, null,
            h(ErrorLine, { error: error }),
            h("button", { onClick: reload }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C"));
    if (!a)
        return h(Loading, null);
    function group(kind) {
        const rows = a.groups.filter(g => g.kind === kind);
        const population = ["sections", "traffic", "registration", "departure"].includes(kind) ? rows.reduce((n, g) => n + g.count, 0) : ["model", "os", "version", "platform"].includes(kind) ? a.reporters : a.total;
        return h("article", { key: kind },
            h("h3", null, names[kind]),
            !rows.length && h("p", null, "\u041D\u0435\u0442 \u0434\u0430\u043D\u043D\u044B\u0445 \u0437\u0430 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u044B\u0439 \u043F\u0435\u0440\u0438\u043E\u0434."),
            rows.map(g => h("div", { class: "au-row", key: g.label },
                h("span", null, label(g)),
                h("strong", null,
                    num(g.count),
                    " \u00B7 ",
                    percent(g.count, population)),
                h("progress", { "aria-label": label(g), value: g.count, max: Math.max(1, population) }))));
    }
    return h(Fragment, null,
        h("header", null,
            h("span", null, "\u041F\u043E UTC"),
            h("button", { type: "button", class: "ghost", onClick: () => exportExcel(a, days) }, "Excel XML"),
            h("button", { type: "button", class: "primary", onClick: () => window.print() }, "\u041F\u0435\u0447\u0430\u0442\u044C / PDF")),
        h("div", { class: "au-kpis" }, [["Всего", a.total], ["Активны за 7 дней", a.week], ["Активны за 30 дней", a.month], ["Средний возраст", a.mean_age]].map(([title, value]) => h("article", { key: String(title) },
            title,
            h("strong", null, num(value))))),
        h("div", { class: "au-grid" },
            h("article", null,
                h("h3", null, joined ? "Регистрации" : "Посетители по дням"),
                h("button", { class: "ghost", onClick: () => setJoined(!joined) }, joined ? "Показать посещения" : "Показать регистрации"),
                h(Chart, { rows: a.series.map(r => ({ date: r.d, value: joined ? r.joined : r.active })), unit: joined ? "регистраций" : "посетителей" })),
            h("article", null,
                h("h3", null, "\u0412\u043E\u0437\u0432\u0440\u0430\u0449\u0430\u0435\u043C\u043E\u0441\u0442\u044C"),
                a.retention.map(r => h("div", { class: "au-row", key: r.n },
                    h("span", null,
                        "\u0414\u0435\u043D\u044C ",
                        r.n),
                    h("strong", null,
                        r.returned,
                        " \u0438\u0437 ",
                        r.cohort,
                        " \u00B7 ",
                        percent(r.returned, r.cohort)),
                    h("progress", { "aria-label": "День " + r.n, value: r.returned, max: r.cohort || 1 }))),
                h("small", null, "\u0418\u0437 \u0442\u0435\u0445, \u043A\u0442\u043E \u0431\u044B\u043B \u0430\u043A\u0442\u0438\u0432\u0435\u043D \u0432 \u0434\u0435\u043D\u044C \u0440\u0435\u0433\u0438\u0441\u0442\u0440\u0430\u0446\u0438\u0438. \u0412 \u0440\u0430\u0441\u0447\u0451\u0442\u0435 \u0442\u043E\u043B\u044C\u043A\u043E \u0437\u0430\u0432\u0435\u0440\u0448\u0451\u043D\u043D\u044B\u0435 \u0434\u043D\u0438 UTC."))),
        h("p", null, "\u0417\u0430 7 \u0438 30 \u0434\u043D\u0435\u0439 \u0443\u0447\u0438\u0442\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u044F\u044F \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0441\u0442\u044C. \u041D\u0430 \u0433\u0440\u0430\u0444\u0438\u043A\u0435 \u043F\u043E\u0441\u0435\u0449\u0435\u043D\u0438\u0439 \u0438 \u0432 \u0440\u0430\u0441\u0447\u0451\u0442\u0435 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u043E\u0432 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u044E\u0442\u0441\u044F \u0437\u0430\u0440\u0435\u0433\u0438\u0441\u0442\u0440\u0438\u0440\u043E\u0432\u0430\u043D\u043D\u044B\u0435 \u0441\u0435\u0430\u043D\u0441\u044B \u0441\u0430\u0439\u0442\u0430 \u0438 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F."),
        h("div", { class: "au-grid" },
            h(Comparison, { a: a, days: days }),
            h(Hours, { a: a })),
        h("h3", null, "\u041F\u0435\u0440\u0435\u0445\u043E\u0434\u044B \u0438 \u0443\u0445\u043E\u0434"),
        h("p", null, "\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u0438 \u0440\u0435\u0433\u0438\u0441\u0442\u0440\u0430\u0446\u0438\u0439 \u0438 \u0434\u043E\u0431\u0440\u043E\u0432\u043E\u043B\u044C\u043D\u044B\u0435 \u043E\u0442\u0432\u0435\u0442\u044B \u043F\u0440\u0438 \u0443\u0434\u0430\u043B\u0435\u043D\u0438\u0438 \u0441\u043E\u0431\u0438\u0440\u0430\u044E\u0442\u0441\u044F \u0441 \u0437\u0430\u043F\u0443\u0441\u043A\u0430 \u043E\u0442\u0447\u0451\u0442\u0430. \u0423 \u0441\u0442\u0430\u0440\u044B\u0445 \u043A\u043B\u0438\u0435\u043D\u0442\u043E\u0432 \u0438\u0441\u0442\u043E\u0447\u043D\u0438\u043A \u043C\u043E\u0436\u0435\u0442 \u0431\u044B\u0442\u044C \u043D\u0435\u0438\u0437\u0432\u0435\u0441\u0442\u0435\u043D."),
        h("div", { class: "au-grid" }, ["traffic", "registration", "departure"].map(group)),
        h("h3", null, "\u041F\u0440\u043E\u0444\u0438\u043B\u0438"),
        h("p", null,
            "\u0412\u043E\u0437\u0440\u0430\u0441\u0442 \u0438\u0437\u0432\u0435\u0441\u0442\u0435\u043D \u0443 ",
            num(a.age_count),
            " \u0438\u0437 ",
            num(a.total),
            ". \u0412\u043E\u0437\u0440\u0430\u0441\u0442 \u0438 \u043F\u043E\u043B \u0443\u0447\u0438\u0442\u044B\u0432\u0430\u044E\u0442\u0441\u044F \u0441 \u0441\u043E\u0433\u043B\u0430\u0441\u0438\u044F. \u0414\u043B\u044F \u043D\u0438\u0445 \u043F\u043E\u043A\u0430\u0437\u0430\u043D\u044B \u0433\u0440\u0443\u043F\u043F\u044B \u043E\u0442 5 \u0447\u0435\u043B\u043E\u0432\u0435\u043A. \u0413\u0435\u043E\u0433\u0440\u0430\u0444\u0438\u044F \u0431\u0435\u0440\u0451\u0442\u0441\u044F \u0438\u0437 \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0445 \u043F\u0440\u043E\u0444\u0438\u043B\u0435\u0439. \u0412 \u0441\u043F\u0438\u0441\u043A\u0430\u0445 \u0434\u043E 15 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0439."),
        a.completeness !== undefined && h(Demographics, { a: a }),
        h("div", { class: "au-grid" }, ["age", "gender", "country", "region", "city"].map(group)),
        h("h3", null, "\u0423\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430 \u0438 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u043D\u0438\u0435"),
        h("p", null,
            "\u0423\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432, \u0432\u043A\u043B\u044E\u0447\u0438\u0432\u0448\u0438\u0445 \u0441\u0442\u0430\u0442\u0438\u0441\u0442\u0438\u043A\u0443, \u0437\u0430 \u043F\u0435\u0440\u0438\u043E\u0434 \u2014 ",
            num(a.reporters),
            ". \u0421\u0440\u0435\u0434\u043D\u0435\u0435 \u0432\u0440\u0435\u043C\u044F \u0437\u0430 \u0430\u043A\u0442\u0438\u0432\u043D\u044B\u0439 \u0434\u0435\u043D\u044C \u2014 ",
            num(a.mean_minutes),
            " \u043C\u0438\u043D. \u0423 \u043E\u0434\u043D\u043E\u0433\u043E \u0447\u0435\u043B\u043E\u0432\u0435\u043A\u0430 \u043C\u043E\u0436\u0435\u0442 \u0431\u044B\u0442\u044C \u043D\u0435\u0441\u043A\u043E\u043B\u044C\u043A\u043E \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432."),
        a.reporters > 0 && h("div", { class: "au-grid" }, ["sections", "platform", "model", "os", "version"].map(group)));
}
export function UserAudience({ id }) {
    const { data: d, error } = useLoad(() => get(`/admin/users/${id}/audience`), [id]);
    if (error)
        return h(ErrorLine, { error: error });
    if (d === undefined)
        return h(Loading, null);
    if (!d)
        return null;
    return h("section", { class: "audience-report" },
        h("article", null,
            h("h3", null, "\u041F\u0440\u043E\u0444\u0438\u043B\u044C \u0438 \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0441\u0442\u044C"),
            h("p", null,
                "\u0412\u043E\u0437\u0440\u0430\u0441\u0442 \u0432 \u0433\u043E\u0434\u0430\u0445 \u2014 ",
                num(d.age),
                " \u00B7 \u041F\u043E\u043B \u2014 ",
                d.gender || "не указан",
                " \u00B7 \u0414\u043D\u0435\u0439 \u0441 \u0440\u0435\u0433\u0438\u0441\u0442\u0440\u0430\u0446\u0438\u0438 \u2014 ",
                num(d.account_days)),
            h("p", null, [d.city, d.region, d.country].filter(Boolean).join(" · ") || "Нет открытых данных о месте проживания"),
            h("h4", null, "\u0427\u0430\u0441\u044B \u0441 \u043F\u043E\u0441\u0435\u0449\u0435\u043D\u0438\u044F\u043C\u0438 \u0437\u0430 30 \u0434\u043D\u0435\u0439"),
            h(Chart, { rows: d.activity.map(r => ({ date: r.d, value: r.hours })), unit: "\u0447. \u0441 \u043F\u043E\u0441\u0435\u0449\u0435\u043D\u0438\u044F\u043C\u0438" }),
            h("h4", null, "\u0423\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430 \u0437\u0430 30 \u0434\u043D\u0435\u0439"),
            d.devices.length ? d.devices.map(v => h("p", null,
                [v.model, v.os || v.platform, v.version && "SocialNet " + v.version].filter(Boolean).join(" · "),
                " \u2014 ",
                new Date(v.last).toLocaleDateString("ru"))) : h("p", null, "\u041D\u0435\u0442 \u0434\u0430\u043D\u043D\u044B\u0445 \u043E\u0442 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432 \u0441 \u0432\u043A\u043B\u044E\u0447\u0451\u043D\u043D\u043E\u0439 \u0441\u0442\u0430\u0442\u0438\u0441\u0442\u0438\u043A\u043E\u0439."),
            d.actions && h("details", null,
                h("summary", null, "\u0414\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440\u043E\u0432 \u00B7 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 50"),
                !d.actions.length && h("p", null, "\u041D\u0435\u0442 \u0437\u0430\u043F\u0438\u0441\u0435\u0439 \u0432 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u043E\u043C \u0436\u0443\u0440\u043D\u0430\u043B\u0435."),
                d.actions.map(n => h("p", { key: n.id },
                    new Date(n.created_at).toLocaleString("ru"),
                    " \u00B7 \u0441\u043E\u0442\u0440\u0443\u0434\u043D\u0438\u043A \u2116",
                    n.actor_id,
                    h("br", null),
                    n.action,
                    " \u00B7 ",
                    n.status)))));
}
const key = (id) => "social-screen-minutes-" + id;
function enabled(id) { try {
    return localStorage.getItem(key(id)) === "1";
}
catch {
    return false;
} }
export function UsagePreference({ id }) {
    const [on, set] = useState(enabled(id));
    const [error, fail] = useState(false);
    return h("div", null,
        h(AudienceChoice, null),
        h("label", null,
            h("input", { type: "checkbox", checked: on, onChange: e => {
                    const v = e.currentTarget.checked;
                    try {
                        localStorage.setItem(key(id), v ? "1" : "0");
                        set(v);
                        fail(false);
                        window.dispatchEvent(new Event("social-usage"));
                    }
                    catch {
                        fail(true);
                    }
                } }),
            " \u0421\u0442\u0430\u0442\u0438\u0441\u0442\u0438\u043A\u0430 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u043D\u0438\u044F \u043D\u0430 \u044D\u0442\u043E\u043C \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435"),
        h("p", { class: "muted" }, "\u0420\u0430\u0437 \u0432 \u043C\u0438\u043D\u0443\u0442\u0443 \u043F\u0435\u0440\u0435\u0434\u0430\u0432\u0430\u0442\u044C \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0446\u0438\u0438 \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0439 \u0440\u0430\u0437\u0434\u0435\u043B \u0438 \u0442\u0438\u043F \u043F\u043B\u0430\u0442\u0444\u043E\u0440\u043C\u044B. \u0414\u0430\u043D\u043D\u044B\u0435 \u0441\u0432\u044F\u0437\u0430\u043D\u044B \u0441 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u043E\u043C \u0438 \u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F \u0434\u043E 90 \u0434\u043D\u0435\u0439. \u0421\u043E\u0434\u0435\u0440\u0436\u0438\u043C\u043E\u0435 \u0441\u0442\u0440\u0430\u043D\u0438\u0446 \u043D\u0435 \u043F\u0435\u0440\u0435\u0434\u0430\u0451\u0442\u0441\u044F."),
        error && h("p", { role: "alert" }, "\u0411\u0440\u0430\u0443\u0437\u0435\u0440 \u043D\u0435 \u0440\u0430\u0437\u0440\u0435\u0448\u0438\u043B \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0443."));
}
export function useScreenSamples(id) {
    useEffect(() => {
        if (!id)
            return;
        let timer = 0;
        const sync = () => {
            window.clearInterval(timer);
            if (document.visibilityState !== "visible" || !enabled(id))
                return;
            timer = window.setInterval(() => {
                if (document.visibilityState !== "visible" || !enabled(id))
                    return;
                const path = location.pathname.split("/")[1];
                const sections = { feed: "feed", music: "music", clips: "clips", im: "messages", search: "search", videos: "video", communities: "groups", profile: "profile" };
                const os = /Android/.test(navigator.userAgent) ? "Android" : /iPhone|iPad/.test(navigator.userAgent) ? "iOS" : "";
                void post("/users/me/screen-minute", { section: Object.hasOwn(sections, path) ? sections[path] : "other", platform: "Web", model: "", version: "", os }).catch(() => { });
            }, 60000);
        };
        sync();
        document.addEventListener("visibilitychange", sync);
        window.addEventListener("storage", sync);
        window.addEventListener("social-usage", sync);
        return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", sync); window.removeEventListener("storage", sync); window.removeEventListener("social-usage", sync); };
    }, [id]);
}

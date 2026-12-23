import { Fragment, h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { coins, rubles } from "./coins.js";
import { ErrorLine, Loading } from "./ui.js";
const endpoint = "/admin/finance";
const periods = [[1, "Сутки"], [7, "7 дней"], [30, "30 дней"], [365, "12 месяцев"]];
const paymentStates = {
    created: "Создан", pending: "Ожидает оплаты", succeeded: "Оплачен", canceled: "Отменён",
    error: "Ошибка оплаты", partially_refunded: "Частичный возврат", refunded: "Возвращён полностью",
};
const eventStates = {
    pending: "В обработке", submitting: "Отправляется", succeeded: "Успешно", canceled: "Отменено",
    error: "Ошибка", mismatch: "Расхождение", unavailable: "Нет данных",
};
const kinds = { payment: "Платёж", receipt: "Чек", refund: "Возврат" };
const moscow = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow", year: "numeric", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
});
const initialFilters = { q: "", status: "", page: 1 };
const number = (n) => n.toLocaleString("ru-RU");
const stamp = (date) => h("time", { dateTime: date }, moscow.format(new Date(date)));
function State({ value, payment = false }) {
    const tone = value === "succeeded" ? "good" : ["error", "mismatch"].includes(value) ? "bad" :
        ["pending", "submitting"].includes(value) ? "wait" : "neutral";
    return h("span", { class: "fin-state fin-" + tone }, (payment ? paymentStates : eventStates)[value] || value || "—");
}
function periodLabel(period) {
    const [date, hour] = period.split(" ");
    const [year, month, day] = date.split("-");
    return month ? (day ? day + "." : "") + month + "." + year + (hour ? " " + hour : "") : period;
}
function Revenue({ points, days }) {
    const [selection, select] = useState(null);
    const sum = points.reduce((s, p) => ({
        count: s.count + p.count, gross: s.gross + p.gross, refunds: s.refunds + p.refunds,
    }), { count: 0, gross: 0, refunds: 0 });
    const peak = Math.max(1, ...points.map(p => Math.max(p.gross, p.refunds)));
    const index = selection === null || !points[selection] ? points.length - 1 : selection;
    const focus = points[index];
    const measures = [
        ["После возвратов", rubles(sum.gross - sum.refunds)], ["Поступления", rubles(sum.gross)],
        ["Возвраты", rubles(sum.refunds)], ["Платежи", number(sum.count)],
    ];
    const unit = days === 1 ? "часам" : days === 365 ? "месяцам" : "дням";
    return h("section", { class: "fin-revenue", "aria-label": "\u0418\u0442\u043E\u0433\u0438 \u0437\u0430 \u043F\u0435\u0440\u0438\u043E\u0434" },
        h("dl", { class: "fin-measures" }, measures.map(([label, value]) => h("div", { key: label },
            h("dt", null, label),
            h("dd", null, value)))),
        h("div", { class: "fin-row" },
            h("h3", null,
                "\u0414\u0438\u043D\u0430\u043C\u0438\u043A\u0430 \u043F\u043E ",
                unit),
            h("div", { class: "fin-legend" },
                h("span", null, "\u041F\u043E\u0441\u0442\u0443\u043F\u043B\u0435\u043D\u0438\u044F"),
                h("span", null, "\u0412\u043E\u0437\u0432\u0440\u0430\u0442\u044B"))),
        focus && (sum.count || sum.gross || sum.refunds) ? h(Fragment, null,
            h("div", { class: "fin-chart", role: "group", "aria-label": "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043F\u0435\u0440\u0438\u043E\u0434, \u0447\u0442\u043E\u0431\u044B \u0443\u0432\u0438\u0434\u0435\u0442\u044C \u0441\u0443\u043C\u043C\u044B. \u0414\u043B\u044F \u043F\u0435\u0440\u0435\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0439\u0442\u0435 \u0441\u0442\u0440\u0435\u043B\u043A\u0438." }, points.map((p, i) => {
                const title = periodLabel(p.period) + " · Поступления " + rubles(p.gross) + " · Возвраты " + rubles(p.refunds) + " · Платежей " + number(p.count);
                return h("button", { type: "button", class: "fin-bar", key: p.period, "aria-label": title, title: title, "aria-pressed": i === index, tabIndex: i === index ? 0 : -1, onClick: () => select(i), onFocus: () => select(i), onKeyDown: e => {
                        const offset = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
                        if (!offset && e.key !== "Home" && e.key !== "End")
                            return;
                        e.preventDefault();
                        const next = e.key === "Home" ? 0 : e.key === "End" ? points.length - 1 : (i + offset + points.length) % points.length;
                        e.currentTarget.parentElement?.querySelectorAll(".fin-bar")[next]?.focus();
                    } },
                    h("span", { style: { height: (p.gross / peak * 100) + "%" } }),
                    h("span", { style: { height: (p.refunds / peak * 100) + "%" } }));
            })),
            h("div", { class: "fin-row fin-axis" },
                h("span", null, periodLabel(points[0].period)),
                points.length > 1 && h("span", null, periodLabel(points[points.length - 1].period))),
            h("div", { class: "fin-readout", role: "status" },
                h("button", { type: "button", class: "ghost fin-screen", "aria-label": "\u041F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0430\u044F \u0442\u043E\u0447\u043A\u0430 \u0433\u0440\u0430\u0444\u0438\u043A\u0430", disabled: index === 0, onClick: () => select(index - 1) }, "\u2190"),
                h("button", { type: "button", class: "ghost fin-screen", "aria-label": "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0430\u044F \u0442\u043E\u0447\u043A\u0430 \u0433\u0440\u0430\u0444\u0438\u043A\u0430", disabled: index === points.length - 1, onClick: () => select(index + 1) }, "\u2192"),
                h("strong", null, periodLabel(focus.period)),
                h("span", null,
                    "\u041F\u043E\u0441\u0442\u0443\u043F\u043B\u0435\u043D\u0438\u044F ",
                    rubles(focus.gross)),
                h("span", null,
                    "\u0412\u043E\u0437\u0432\u0440\u0430\u0442\u044B ",
                    rubles(focus.refunds)),
                h("span", null,
                    "\u041F\u043B\u0430\u0442\u0435\u0436\u0435\u0439 ",
                    number(focus.count)))) : h("p", null, "\u0417\u0430 \u044D\u0442\u043E\u0442 \u043F\u0435\u0440\u0438\u043E\u0434 \u0434\u0430\u043D\u043D\u044B\u0445 \u043D\u0435\u0442."),
        h("p", { class: "muted" }, "\u041F\u043E\u0441\u0442\u0443\u043F\u043B\u0435\u043D\u0438\u044F \u0438 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u044B \u0432 \u0440\u0443\u0431\u043B\u044F\u0445 \u043F\u043E \u0434\u0430\u0442\u0435 \u043E\u043F\u0435\u0440\u0430\u0446\u0438\u0438. \u0412\u0440\u0435\u043C\u044F \u043C\u043E\u0441\u043A\u043E\u0432\u0441\u043A\u043E\u0435. \u0424\u0438\u043B\u044C\u0442\u0440\u044B \u0437\u0430\u043A\u0430\u0437\u043E\u0432 \u043D\u0435 \u043C\u0435\u043D\u044F\u044E\u0442 \u0438\u0442\u043E\u0433\u0438 \u0438 \u0433\u0440\u0430\u0444\u0438\u043A."));
}
const remainder = (order) => order.amount_kopecks - order.refunded_kopecks;
function refundable(order) {
    return (order.status === "succeeded" || order.status === "partially_refunded") &&
        order.refund_state !== "pending" && order.refund_state !== "submitting" &&
        Number.isSafeInteger(remainder(order)) && remainder(order) > 0 && order.refunded_kopecks >= 0;
}
function RefundDialog({ order, busy, close, submit }) {
    const dialog = useRef(null);
    const [typed, setTyped] = useState("");
    const [review, setReview] = useState(false);
    const cancel = useRef(null);
    const exact = typed === order.id && typed.length > 0;
    useEffect(() => {
        const element = dialog.current;
        element?.showModal();
        return () => element?.close();
    }, []);
    useEffect(() => { if (review)
        cancel.current?.focus(); }, [review]);
    return h("dialog", { class: "fin-dialog", ref: dialog, "aria-labelledby": "fin-refund-title", onCancel: e => { e.preventDefault(); if (!busy)
            close(); } },
        h("p", { class: "muted" },
            "\u0412\u043E\u0437\u0432\u0440\u0430\u0442 \u00B7 \u0428\u0430\u0433 ",
            review ? 2 : 1,
            " \u0438\u0437 2"),
        h("h3", { id: "fin-refund-title" }, review ? "Подтвердите возврат" : "Проверьте заказ и сумму"),
        h("p", null,
            "\u041F\u043E\u043A\u0443\u043F\u0430\u0442\u0435\u043B\u044C @",
            order.username,
            " \u00B7 ",
            stamp(order.created_at)),
        h("p", null,
            "\u041D\u043E\u043C\u0435\u0440 \u0437\u0430\u043A\u0430\u0437\u0430 ",
            h("strong", { class: "fin-id" }, order.id)),
        h("p", null,
            "\u041E\u043F\u043B\u0430\u0447\u0435\u043D\u043E ",
            rubles(order.amount_kopecks),
            " \u00B7 \u0423\u0436\u0435 \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0435\u043D\u043E ",
            rubles(order.refunded_kopecks)),
        h("p", { class: "fin-warning" },
            "\u041A \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u0443 \u0432\u0435\u0441\u044C \u043E\u0441\u0442\u0430\u0442\u043E\u043A ",
            h("strong", null, rubles(remainder(order))),
            ". \u041F\u043E\u0441\u043B\u0435 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u044F \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u0430 \u043C\u043E\u043D\u0435\u0442\u044B \u0441\u043F\u0438\u0448\u0443\u0442\u0441\u044F \u0441 \u0431\u0430\u043B\u0430\u043D\u0441\u0430 \u043F\u043E\u043A\u0443\u043F\u0430\u0442\u0435\u043B\u044F. \u041F\u0440\u0438 \u043D\u0435\u0445\u0432\u0430\u0442\u043A\u0435 \u043C\u043E\u043D\u0435\u0442 \u0432\u043E\u0437\u043D\u0438\u043A\u043D\u0435\u0442 \u0434\u043E\u043B\u0433."),
        !review ? h(Fragment, null,
            h("label", null,
                "\u0412\u0432\u0435\u0434\u0438\u0442\u0435 \u043F\u043E\u043B\u043D\u044B\u0439 \u043D\u043E\u043C\u0435\u0440 \u0437\u0430\u043A\u0430\u0437\u0430",
                h("input", { autoComplete: "off", spellcheck: false, value: typed, onInput: e => setTyped(e.currentTarget.value) })),
            typed && !exact && h("p", { class: "muted" }, "\u041D\u043E\u043C\u0435\u0440 \u0434\u043E\u043B\u0436\u0435\u043D \u0441\u043E\u0432\u043F\u0430\u0434\u0430\u0442\u044C \u043F\u043E\u043B\u043D\u043E\u0441\u0442\u044C\u044E, \u0432\u043A\u043B\u044E\u0447\u0430\u044F \u0440\u0435\u0433\u0438\u0441\u0442\u0440.")) : h("p", null, "\u0417\u0430\u043F\u0440\u043E\u0441 \u043D\u0430 \u0432\u043E\u0437\u0432\u0440\u0430\u0442 \u0443\u0439\u0434\u0451\u0442 \u0432 \u042EKassa. \u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u0435\u0433\u043E \u0437\u0434\u0435\u0441\u044C \u0431\u0443\u0434\u0435\u0442 \u043D\u0435\u043B\u044C\u0437\u044F."),
        h("div", { class: "fin-actions" },
            h("button", { type: "button", class: "ghost", ref: cancel, onClick: close, disabled: busy }, "\u041E\u0442\u043C\u0435\u043D\u0430"),
            review ?
                h("button", { key: "send", type: "button", class: "fin-danger", disabled: !exact || busy, onClick: () => submit(typed) }, busy ? "Отправляем…" : "Вернуть " + rubles(remainder(order))) :
                h("button", { key: "review", type: "button", class: "primary", disabled: !exact, onClick: () => setReview(true) }, "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C \u0441\u0443\u043C\u043C\u0443")));
}
function Journal({ events, find }) {
    const [kind, setKind] = useState("");
    const [status, setStatus] = useState("");
    const [q, setQ] = useState("");
    const filtered = events.filter(e => (!kind || kind === e.kind) && (!status || status === e.status) &&
        e.payment_id.toLowerCase().includes(q.trim().toLowerCase()));
    return h("section", { "aria-label": "\u0416\u0443\u0440\u043D\u0430\u043B \u0441\u043E\u0431\u044B\u0442\u0438\u0439" },
        h("h3", null, "\u0416\u0443\u0440\u043D\u0430\u043B \u043F\u043B\u0430\u0442\u0435\u0436\u0435\u0439, \u0447\u0435\u043A\u043E\u0432 \u0438 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u043E\u0432"),
        h("p", { class: "muted" }, "\u0414\u043E 100 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0445 \u0441\u043E\u0431\u044B\u0442\u0438\u0439 \u0437\u0430 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u044B\u0439 \u043F\u0435\u0440\u0438\u043E\u0434. \u0423\u043A\u0430\u0437\u0430\u043D\u043E \u0432\u0440\u0435\u043C\u044F \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0438. \u0424\u0438\u043B\u044C\u0442\u0440\u044B \u0437\u0430\u043A\u0430\u0437\u043E\u0432 \u0437\u0434\u0435\u0441\u044C \u043D\u0435 \u0434\u0435\u0439\u0441\u0442\u0432\u0443\u044E\u0442."),
        h("div", { class: "fin-filters fin-screen" },
            h("label", null,
                "\u041D\u043E\u043C\u0435\u0440 \u0437\u0430\u043A\u0430\u0437\u0430",
                h("input", { placeholder: "\u041D\u0430\u0439\u0442\u0438 \u0432 \u0436\u0443\u0440\u043D\u0430\u043B\u0435", type: "search", value: q, onInput: e => setQ(e.currentTarget.value) })),
            h("label", null,
                "\u0421\u043E\u0431\u044B\u0442\u0438\u0435",
                h("select", { "aria-label": "\u0421\u043E\u0431\u044B\u0442\u0438\u0435", value: kind, onChange: e => setKind(e.currentTarget.value) },
                    h("option", { value: "" }, "\u0412\u0441\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u044F"),
                    Object.entries(kinds).map(([key, name]) => h("option", { key: key, value: key }, name)))),
            h("label", null,
                "\u0421\u0442\u0430\u0442\u0443\u0441 \u0441\u043E\u0431\u044B\u0442\u0438\u044F",
                h("select", { "aria-label": "\u0421\u0442\u0430\u0442\u0443\u0441 \u0441\u043E\u0431\u044B\u0442\u0438\u044F", value: status, onChange: e => setStatus(e.currentTarget.value) },
                    h("option", { value: "" }, "\u0412\u0441\u0435 \u0441\u0442\u0430\u0442\u0443\u0441\u044B"),
                    Object.entries(eventStates).map(([key, name]) => h("option", { key: key, value: key }, name))))),
        h("p", { class: "muted", role: "status" },
            "\u041F\u043E\u043A\u0430\u0437\u0430\u043D\u043E ",
            filtered.length,
            " \u0438\u0437 ",
            events.length,
            " \u00B7 ",
            kinds[kind] || "Все события",
            " \u00B7 ",
            eventStates[status] || "Все статусы",
            " ",
            q && " · " + q),
        !filtered.length && h("p", null, "\u041D\u0435\u0442 \u0441\u043E\u0431\u044B\u0442\u0438\u0439 \u043F\u043E \u0437\u0430\u0434\u0430\u043D\u043D\u044B\u043C \u0443\u0441\u043B\u043E\u0432\u0438\u044F\u043C."),
        h("ol", { class: "fin-list" }, filtered.map((event, i) => h("li", { key: i, class: "fin-entry" },
            stamp(event.observed_at),
            h("strong", null, kinds[event.kind] || event.kind),
            h(State, { value: event.status }),
            h("button", { type: "button", class: "link fin-id", title: "\u041D\u0430\u0439\u0442\u0438 \u0437\u0430\u043A\u0430\u0437", onClick: () => find(event.payment_id) }, event.payment_id)))));
}
function downloadWorkbook(encoded, days) {
    const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `socialnet-finance-${days}d-${new Date().toISOString().slice(0, 10)}.xlsx`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function reportURL(days, filters, exportFile = false) {
    const params = new URLSearchParams({
        days: String(days), q: filters.q, status: filters.status, page: exportFile ? "1" : String(filters.page),
    });
    if (exportFile)
        params.set("export", "xlsx");
    return endpoint + "?" + params;
}
function OrderList({ report, filters, busy, held, select, check, refund }) {
    const [draft, setDraft] = useState(filters.q);
    const pages = Math.max(1, Math.ceil(report.total / 25));
    const active = !!(filters.q || filters.status);
    return h("section", { "aria-label": "\u0417\u0430\u043A\u0430\u0437\u044B" },
        h("div", { class: "fin-row" },
            h("h3", null, "\u0417\u0430\u043A\u0430\u0437\u044B"),
            h("span", { class: "muted", role: "status" },
                "\u041D\u0430\u0439\u0434\u0435\u043D\u043E ",
                number(report.total))),
        h("form", { class: "fin-filters fin-screen", onSubmit: e => {
                e.preventDefault();
                select({ q: draft.trim(), status: filters.status, page: 1 });
            } },
            h("label", null,
                "\u041F\u043E\u0438\u0441\u043A \u0437\u0430\u043A\u0430\u0437\u043E\u0432",
                h("input", { type: "search", placeholder: "\u0417\u0430\u043A\u0430\u0437, \u043F\u043B\u0430\u0442\u0451\u0436 \u0438\u043B\u0438 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044C", title: "\u041D\u043E\u043C\u0435\u0440 \u0437\u0430\u043A\u0430\u0437\u0430, ID \u043F\u043B\u0430\u0442\u0435\u0436\u0430 \u042EKassa, \u043B\u043E\u0433\u0438\u043D \u0438\u043B\u0438 ID \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F", value: draft, maxLength: 100, onInput: e => setDraft(e.currentTarget.value), disabled: !!busy })),
            h("label", null,
                "\u0421\u0442\u0430\u0442\u0443\u0441 \u0437\u0430\u043A\u0430\u0437\u0430",
                h("select", { value: filters.status, disabled: !!busy, onChange: e => select({ q: draft.trim(), status: e.currentTarget.value, page: 1 }) },
                    h("option", { value: "" }, "\u0412\u0441\u0435 \u0441\u0442\u0430\u0442\u0443\u0441\u044B"),
                    Object.entries(paymentStates).map(([key, name]) => h("option", { key: key, value: key }, name)))),
            h("button", { type: "submit", class: "primary", disabled: !!busy }, "\u041D\u0430\u0439\u0442\u0438"),
            (active || draft) && h("button", { type: "button", class: "ghost", disabled: !!busy, onClick: () => { setDraft(""); select(initialFilters); } }, "\u0421\u0431\u0440\u043E\u0441\u0438\u0442\u044C")),
        h("p", { class: "muted" },
            "\u041F\u043E \u0434\u0430\u0442\u0435 \u0441\u043E\u0437\u0434\u0430\u043D\u0438\u044F \u00B7 \u0421\u0442\u0440\u0430\u043D\u0438\u0446\u0430 ",
            filters.page,
            " \u0438\u0437 ",
            pages,
            " \u00B7 ",
            paymentStates[filters.status] || "Все статусы",
            filters.q && " · Поиск «" + filters.q + "»"),
        !report.orders.length && h("p", null, "\u0417\u0430\u043A\u0430\u0437\u043E\u0432 \u043F\u043E \u0437\u0430\u0434\u0430\u043D\u043D\u044B\u043C \u0443\u0441\u043B\u043E\u0432\u0438\u044F\u043C \u043D\u0435\u0442. \u041F\u043E\u043F\u0440\u043E\u0431\u0443\u0439\u0442\u0435 \u0443\u0432\u0435\u043B\u0438\u0447\u0438\u0442\u044C \u043F\u0435\u0440\u0438\u043E\u0434 \u043F\u043E\u0438\u0441\u043A\u0430."),
        h("ol", { class: "fin-list" }, report.orders.map(item => h("li", { key: item.id, class: "fin-order" },
            h("div", { class: "fin-order-main" },
                h("strong", null,
                    "@",
                    item.username,
                    " \u00B7 ID ",
                    item.user_id),
                stamp(item.created_at),
                h("span", null,
                    "\u0417\u0430\u043A\u0430\u0437 ",
                    h("span", { class: "fin-id" }, item.id)),
                item.provider_id && h("span", null,
                    "\u042EKassa ",
                    h("span", { class: "fin-id" }, item.provider_id))),
            h("div", { class: "fin-money" },
                h("strong", null, rubles(item.amount_kopecks)),
                h("span", null, coins(item.coins)),
                item.refunded_kopecks > 0 && h("span", null,
                    "\u0412\u043E\u0437\u0432\u0440\u0430\u0449\u0435\u043D\u043E ",
                    rubles(item.refunded_kopecks))),
            h("div", { class: "fin-statuses" },
                h(State, { value: item.status, payment: true }),
                h("span", null,
                    "\u0427\u0435\u043A ",
                    h(State, { value: item.receipt })),
                item.refund_state && h("span", null,
                    "\u0412\u043E\u0437\u0432\u0440\u0430\u0442 ",
                    h(State, { value: item.refund_state }))),
            h("div", { class: "fin-actions fin-screen" },
                h("button", { type: "button", class: "ghost", disabled: !!busy, onClick: () => check(item) }, busy === "sync:" + item.id ? "Проверяем…" : "Проверить статус"),
                report.can_refund && refundable(item) && !held.has(item.id) &&
                    h("button", { type: "button", class: "ghost danger", disabled: !!busy, onClick: () => refund(item) }, "\u041E\u0444\u043E\u0440\u043C\u0438\u0442\u044C \u0432\u043E\u0437\u0432\u0440\u0430\u0442"),
                held.has(item.id) && refundable(item) && h("span", { class: "muted" }, "\u041F\u0435\u0440\u0435\u0434 \u043F\u043E\u0432\u0442\u043E\u0440\u043D\u044B\u043C \u0437\u0430\u043F\u0440\u043E\u0441\u043E\u043C \u043F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0441\u0442\u0430\u0442\u0443\u0441."))))),
        pages > 1 && h("nav", { class: "fin-row fin-screen", "aria-label": "\u0421\u0442\u0440\u0430\u043D\u0438\u0446\u044B \u0437\u0430\u043A\u0430\u0437\u043E\u0432" },
            h("button", { type: "button", class: "ghost", disabled: filters.page <= 1 || !!busy, onClick: () => select({ ...filters, page: filters.page - 1 }) }, "\u2190 \u041D\u0430\u0437\u0430\u0434"),
            h("span", null,
                filters.page,
                " / ",
                pages),
            h("button", { type: "button", class: "ghost", disabled: filters.page >= pages || !!busy, onClick: () => select({ ...filters, page: filters.page + 1 }) }, "\u0414\u0430\u043B\u0435\u0435 \u2192")));
}
export function FinanceTab() {
    const [days, setDays] = useState(30);
    const [filters, setFilters] = useState(initialFilters);
    const [journal, setJournal] = useState(false);
    const [revision, setRevision] = useState(0);
    const [result, setResult] = useState();
    const [busy, setBusy] = useState("");
    const [note, setNote] = useState("");
    const [error, setError] = useState(null);
    const [order, setOrder] = useState(null);
    const [held, setHeld] = useState(new Set());
    const lock = useRef(false);
    const list = useRef(null);
    const scroll = useRef(false);
    const url = reportURL(days, filters);
    const key = url + "#" + revision;
    const ready = result?.key === key;
    const report = ready ? result.data : undefined;
    useEffect(() => {
        const controller = new AbortController();
        get(url, controller.signal).then(data => {
            if (!controller.signal.aborted) {
                const last = Math.max(1, Math.ceil(data.total / 25));
                if (filters.page > last) {
                    setFilters({ ...filters, page: last });
                    return;
                }
                setResult({ key, data: { ...data, orders: data.orders || [], series: data.series || [], events: data.events || [] } });
            }
        }, reason => { if (!controller.signal.aborted)
            setResult({ key, error: reason }); });
        return () => controller.abort();
    }, [key]);
    useEffect(() => {
        if (ready && scroll.current) {
            scroll.current = false;
            list.current?.scrollIntoView({ block: "start" });
        }
    }, [ready, key]);
    function resetFeedback() { setNote(""); setError(null); }
    function update(filters) {
        resetFeedback();
        setJournal(false);
        setFilters(filters);
        scroll.current = true;
        setRevision(n => n + 1);
    }
    async function exportFile() {
        if (lock.current || !report)
            return;
        lock.current = true;
        setBusy("xlsx");
        resetFeedback();
        try {
            const { xlsx } = await get(reportURL(days, filters, true));
            downloadWorkbook(xlsx, days);
            setNote("Отчёт XLSX подготовлен.");
        }
        catch (e) {
            setError(e);
        }
        finally {
            lock.current = false;
            setBusy("");
        }
    }
    const pendingOrders = (report?.orders || []).filter(item => item.status === "pending" && item.provider_id);
    async function comparePending() {
        if (lock.current || !pendingOrders.length)
            return;
        lock.current = true;
        setBusy("compare");
        resetFeedback();
        try {
            const ids = pendingOrders.slice(0, 10).map(item => item.id);
            const counts = await post(endpoint + "/compare", { ids });
            setNote(`Сверено с ЮKassa на этой странице · ${ids.length}. Оплачено · ${counts.paid}. Ожидают · ${counts.pending}. Отменено · ${counts.canceled}. Расхождения · ${counts.mismatch}. Уже изменены · ${counts.changed}. Нет ответа · ${counts.unknown}. Балансы не менялись.`);
        }
        catch (e) {
            setError(e);
        }
        finally {
            lock.current = false;
            setBusy("");
        }
    }
    async function change(item, action, confirmID = "") {
        if (lock.current || !report)
            return;
        const refund = action === "refund";
        if (refund && (!report.can_refund || held.has(item.id) || item !== order || !refundable(item) || confirmID !== item.id))
            return;
        lock.current = true;
        setBusy(action + ":" + item.id);
        resetFeedback();
        if (refund)
            setHeld(prev => new Set(prev).add(item.id));
        try {
            await post(endpoint + "/" + encodeURIComponent(item.id) + "/" + action, refund ? { amount_kopecks: remainder(item), confirm_id: confirmID } : {});
            if (!refund)
                setHeld(prev => { const copy = new Set(prev); copy.delete(item.id); return copy; });
            setNote((refund ? "Запрос на возврат принят. Проверьте результат в журнале. " : "Статус проверен. ") + "Заказ " + item.id);
            scroll.current = true;
            setRevision(n => n + 1);
        }
        catch (e) {
            setError(e);
            if (refund)
                setNote("Статус возврата не подтверждён. Проверьте заказ " + item.id + " перед повторной отправкой.");
            list.current?.scrollIntoView({ block: "start" });
        }
        finally {
            setOrder(null);
            setBusy("");
            lock.current = false;
        }
    }
    return h("div", { class: "sn-finance", "aria-busy": !ready || !!busy },
        h("header", { class: "fin-row" },
            h("div", null,
                h("h2", null, "\u0424\u0438\u043D\u0430\u043D\u0441\u044B"),
                h("span", { class: "muted" },
                    "\u041F\u0440\u043E\u0434\u0430\u0436\u0438 \u043C\u043E\u043D\u0435\u0442 SocialNet \u00B7 ",
                    periods.find(([n]) => n === days)?.[1])),
            h("div", { class: "fin-actions fin-screen" },
                h("label", null,
                    h("span", { class: "sr-only" }, "\u041F\u0435\u0440\u0438\u043E\u0434 \u043E\u0442\u0447\u0451\u0442\u0430"),
                    h("select", { value: days, disabled: !!busy, onChange: e => {
                            resetFeedback();
                            setDays(+e.currentTarget.value);
                            setFilters({ ...filters, page: 1 });
                        } }, periods.map(([n, label]) => h("option", { value: n, key: n }, label)))),
                h("button", { type: "button", class: "ghost", disabled: !ready || !!busy, onClick: () => { resetFeedback(); setRevision(n => n + 1); } }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C"),
                pendingOrders.length > 0 && h("button", { type: "button", class: "ghost", disabled: !!busy, onClick: comparePending, title: "\u0421\u0440\u0430\u0432\u043D\u0438\u0442\u044C \u043F\u0435\u0440\u0432\u044B\u0435 10 \u043E\u0436\u0438\u0434\u0430\u044E\u0449\u0438\u0445 \u0437\u0430\u043A\u0430\u0437\u043E\u0432 \u043D\u0430 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0435 \u0441 \u042EKassa \u0431\u0435\u0437 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0431\u0430\u043B\u0430\u043D\u0441\u043E\u0432" }, busy === "compare" ? "Сверяем…" : "Сверить с ЮKassa · " + Math.min(10, pendingOrders.length)),
                h("button", { type: "button", class: "ghost", disabled: !report || !!busy, onClick: () => window.print() }, "\u041F\u0435\u0447\u0430\u0442\u044C / PDF"))),
        !ready && h(Loading, null),
        ready && h(ErrorLine, { error: result.error }),
        report && h(Revenue, { key: days, days: days, points: report.series }),
        h("div", { class: "fin-results", ref: list },
            h("div", { class: "fin-actions fin-view fin-screen" },
                h("button", { type: "button", class: "ghost", "aria-pressed": !journal, disabled: !!busy, onClick: () => setJournal(false) }, "\u0417\u0430\u043A\u0430\u0437\u044B"),
                h("button", { type: "button", class: "ghost", "aria-pressed": journal, disabled: !!busy, onClick: () => setJournal(true) }, "\u0416\u0443\u0440\u043D\u0430\u043B \u043E\u043F\u0435\u0440\u0430\u0446\u0438\u0439")),
            note && h("p", { class: "note", role: "status" }, note),
            h(ErrorLine, { error: error }),
            report && (journal ? h(Journal, { events: report.events, find: id => update({ ...initialFilters, q: id }) }) : h(Fragment, null,
                h("div", { class: "fin-export fin-screen" },
                    h("p", { class: "muted" }, "XLSX \u0432\u043A\u043B\u044E\u0447\u0430\u0435\u0442 \u0438\u0442\u043E\u0433\u0438 \u043F\u0435\u0440\u0438\u043E\u0434\u0430, \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u044F \u0438 \u0434\u043E 5 000 \u0437\u0430\u043A\u0430\u0437\u043E\u0432 \u043F\u043E \u043F\u0440\u0438\u043C\u0435\u043D\u0451\u043D\u043D\u044B\u043C \u0444\u0438\u043B\u044C\u0442\u0440\u0430\u043C. \u041D\u0430 \u043F\u0435\u0447\u0430\u0442\u044C \u0432\u044B\u0432\u043E\u0434\u0438\u0442\u0441\u044F \u0442\u0435\u043A\u0443\u0449\u0430\u044F \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0430."),
                    h("button", { type: "button", class: "ghost", disabled: !!busy || report.total > 5000, onClick: exportFile }, busy === "xlsx" ? "Готовим файл…" : "Скачать XLSX")),
                report.total > 5000 && h("p", { class: "fin-warning fin-screen" }, "\u041D\u0430\u0439\u0434\u0435\u043D\u043E \u0431\u043E\u043B\u044C\u0448\u0435 5 000 \u0437\u0430\u043A\u0430\u0437\u043E\u0432. \u0423\u0442\u043E\u0447\u043D\u0438\u0442\u0435 \u0444\u0438\u043B\u044C\u0442\u0440\u044B \u0434\u043B\u044F \u0432\u044B\u0433\u0440\u0443\u0437\u043A\u0438."),
                h(OrderList, { report: report, filters: filters, busy: busy, held: held, select: update, check: item => change(item, "sync"), refund: setOrder })))),
        order && report && h(RefundDialog, { order: order, busy: !!busy, close: () => setOrder(null), submit: typed => change(order, "refund", typed) }));
}

import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { Empty, ErrorLine, Loading, Time, useLoad } from "./ui.js";
const statuses = { open: "На рассмотрении", resolved: "Приняты меры", dismissed: "Отклонена" };
const decisions = { pending: "Обжалование отправлено", upheld: "Решение подтверждено", reopened: "Назначена повторная проверка" };
const types = { post: "Публикация", message: "Сообщение", comment: "Комментарий", user: "Профиль", community: "Сообщество", track: "Трек", video: "Видео", document: "Документ", article: "Статья", review: "Отзыв", companion: "Объявление", route_point: "Точка маршрута", route: "Маршрут" };
export function ReportHistory() {
    return h("section", { class: "library-panel stack", style: { marginBottom: "7rem" } },
        h("a", { href: "/help" }, "\u2190 \u041F\u043E\u043C\u043E\u0449\u044C"),
        h("h1", null, "\u041C\u043E\u0438 \u0436\u0430\u043B\u043E\u0431\u044B"),
        h("p", null, "\u0421\u043A\u0440\u044B\u0442\u0438\u0435 \u0432 \u043B\u0435\u043D\u0442\u0435 \u0432\u043B\u0438\u044F\u0435\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u043D\u0430 \u0442\u043E, \u0447\u0442\u043E \u0432\u0438\u0434\u0438\u0442\u0435 \u0432\u044B. \u0416\u0430\u043B\u043E\u0431\u0443 \u0440\u0430\u0441\u0441\u043C\u0430\u0442\u0440\u0438\u0432\u0430\u0435\u0442 \u043C\u043E\u0434\u0435\u0440\u0430\u0442\u043E\u0440. \u0415\u0433\u043E \u0440\u0435\u0448\u0435\u043D\u0438\u0435 \u043C\u043E\u0436\u043D\u043E \u043E\u0431\u0436\u0430\u043B\u043E\u0432\u0430\u0442\u044C \u043E\u0434\u0438\u043D \u0440\u0430\u0437."),
        h(ReceiptList, { staff: false }));
}
export function AppealQueue({ reload }) {
    return h("details", { class: "library-panel" },
        h("summary", null, "\u041E\u0431\u0436\u0430\u043B\u043E\u0432\u0430\u043D\u0438\u044F \u0434\u043B\u044F \u043D\u0435\u0437\u0430\u0432\u0438\u0441\u0438\u043C\u043E\u0439 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0438"),
        h("p", null, "\u0417\u0434\u0435\u0441\u044C \u0442\u043E\u043B\u044C\u043A\u043E \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u044F, \u043F\u043E \u043A\u043E\u0442\u043E\u0440\u044B\u043C \u0440\u0435\u0448\u0435\u043D\u0438\u0435 \u043F\u0440\u0438\u043D\u0438\u043C\u0430\u043B \u0434\u0440\u0443\u0433\u043E\u0439 \u043C\u043E\u0434\u0435\u0440\u0430\u0442\u043E\u0440. \u041F\u043E\u0432\u0442\u043E\u0440\u043D\u0430\u044F \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u0432\u043E\u0437\u0432\u0440\u0430\u0449\u0430\u0435\u0442 \u0436\u0430\u043B\u043E\u0431\u0443 \u0432 \u043E\u0447\u0435\u0440\u0435\u0434\u044C. \u0412\u0438\u0434\u0438\u043C\u043E\u0441\u0442\u044C \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u0430 \u043E\u0441\u0442\u0430\u0451\u0442\u0441\u044F \u043F\u0440\u0435\u0436\u043D\u0435\u0439."),
        h(ReceiptList, { staff: true, reload: reload }));
}
function ReceiptList({ staff, reload }) {
    const [before, page] = useState(0);
    const path = (staff ? "/mod/appeals" : "/reports/mine") + (before ? "?before=" + before : "");
    const list = useLoad(() => get(path), [path]);
    return h("div", { class: "stack", style: { overflowWrap: "anywhere" } },
        h("div", { class: "row" },
            h("button", { type: "button", class: "link", onClick: list.reload }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u0441\u043F\u0438\u0441\u043E\u043A"),
            before > 0 && h("button", { class: "link", onClick: () => page(0) }, "\u041A \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u043C")),
        list.error ? h(ErrorLine, { error: list.error }) : !list.data ? h(Loading, null) : !list.data.items.length ? h(Empty, null, "\u0421\u043F\u0438\u0441\u043E\u043A \u043F\u0443\u0441\u0442.") :
            list.data.items.map(r => h(ReceiptCard, { key: r.id, r: r, staff: staff, reload: () => { list.reload(); reload?.(); } })),
        list.data?.before && h("button", { class: "ghost", onClick: () => page(list.data.before) }, "\u0411\u043E\u043B\u0435\u0435 \u0440\u0430\u043D\u043D\u0438\u0435"));
}
function ReceiptCard({ r, staff, reload }) {
    const [text, setText] = useState("");
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    async function send(action) {
        if (!text.trim() || busy)
            return;
        setBusy(true);
        setError(null);
        try {
            if (staff)
                await post("/mod/reports/" + r.id + "/review-appeal", { action, reply: text.trim() });
            else
                await post("/reports/" + r.id + "/appeal", { text: text.trim() });
            setText("");
            reload();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("article", { class: "library-panel", "aria-label": "Жалоба №" + r.id },
        h("h3", null,
            "\u2116",
            r.id,
            " \u00B7 ",
            types[r.target_type] || "Материал",
            " \u00B7 ",
            statuses[r.status]),
        h(Time, { iso: r.created_at }),
        h("p", null, r.reason),
        r.explanation && h("p", null,
            h("strong", null, r.status === "open" ? "Первое решение" : "Решение"),
            " \u00B7 ",
            r.explanation),
        r.appeal_state && h("div", { role: "status" },
            h("strong", null, decisions[r.appeal_state]),
            h("p", null, r.appeal),
            r.appeal_reply && h("p", null,
                "\u041E\u0442\u0432\u0435\u0442 \u00B7 ",
                r.appeal_reply)),
        (staff || (!r.appeal_state && r.status !== "open")) && h("div", { class: "stack" },
            h("label", null,
                staff ? "Ответ заявителю" : "Почему вы не согласны с решением?",
                h("textarea", { rows: 3, maxLength: 1000, value: text, onInput: e => setText(e.currentTarget.value) })),
            h(ErrorLine, { error: error }),
            h("div", { class: "row" },
                h("button", { type: "button", class: "primary", disabled: busy || !text.trim(), onClick: () => void send("reopened") }, staff ? "На повторную проверку" : "Обжаловать решение"),
                staff && h("button", { type: "button", class: "ghost", disabled: busy || !text.trim(), onClick: () => void send("upheld") }, "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C \u0440\u0435\u0448\u0435\u043D\u0438\u0435"))));
}

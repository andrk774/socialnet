import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get } from "./api.js";
import { ErrorLine, Time } from "./ui.js";
export function ReportChat({ reportId }) {
    const [open, setOpen] = useState(false), [data, setData] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const dialog = useRef(null), trigger = useRef(null), request = useRef(0);
    useEffect(() => { if (!document.getElementById("message-report-styles")) {
        const link = document.createElement("link");
        link.id = "message-report-styles";
        link.rel = "stylesheet";
        link.href = "/static/message-reports.css";
        document.head.append(link);
    } return () => { request.current++; }; }, []);
    useEffect(() => { if (open)
        dialog.current?.showModal(); }, [open]);
    async function load(before, append = false) {
        const token = ++request.current;
        setBusy(true);
        setError(null);
        try {
            const page = await get(`/mod/reports/${reportId}/conversation?limit=50${before ? `&before=${before}` : ""}`);
            if (token !== request.current)
                return;
            setData(old => ({ ...page, items: append && old ? [...old.items, ...page.items.filter(m => !old.items.some(x => x.id === m.id))] : page.items }));
        }
        catch (e) {
            if (token === request.current) {
                setData(null);
                setError(e);
            }
        }
        finally {
            if (token === request.current)
                setBusy(false);
        }
    }
    function close() { request.current++; setData(null); setBusy(false); dialog.current?.close(); }
    return h(Fragment, null,
        h("button", { ref: trigger, class: "ghost", type: "button", onClick: () => { setOpen(true); void load(); } }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0447\u0430\u0442 \u043F\u043E \u0436\u0430\u043B\u043E\u0431\u0435"),
        open && h("dialog", { ref: dialog, class: "message-report-dialog report-chat-dialog", "aria-label": "\u0427\u0430\u0442 \u043F\u043E \u0436\u0430\u043B\u043E\u0431\u0435", onCancel: e => { e.preventDefault(); close(); }, onClose: () => { setOpen(false); setData(null); trigger.current?.focus(); } },
            h("header", null,
                h("h2", null,
                    "\u0427\u0430\u0442 \u043F\u043E \u0436\u0430\u043B\u043E\u0431\u0435 \u2116",
                    reportId),
                h("button", { type: "button", class: "ghost", onClick: close }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C")),
            h("p", null, "\u0418\u0441\u0442\u043E\u0440\u0438\u044F \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430 \u0442\u043E\u043B\u044C\u043A\u043E \u0434\u043B\u044F \u0447\u0442\u0435\u043D\u0438\u044F, \u043F\u043E\u043A\u0430 \u0436\u0430\u043B\u043E\u0431\u0430 \u043E\u0442\u043A\u0440\u044B\u0442\u0430. \u041A\u0430\u0436\u0434\u044B\u0439 \u0437\u0430\u043F\u0440\u043E\u0441 \u0437\u0430\u043F\u0438\u0441\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u0432 \u0436\u0443\u0440\u043D\u0430\u043B. \u0423\u0434\u0430\u043B\u0451\u043D\u043D\u044B\u0439 \u0438 \u0437\u0430\u0448\u0438\u0444\u0440\u043E\u0432\u0430\u043D\u043D\u044B\u0439 \u0442\u0435\u043A\u0441\u0442 \u043D\u0435 \u0440\u0430\u0441\u043A\u0440\u044B\u0432\u0430\u0435\u0442\u0441\u044F. \u0412\u043B\u043E\u0436\u0435\u043D\u0438\u044F \u043F\u043E\u043A\u0430\u0437\u0430\u043D\u044B \u043A\u043E\u043B\u0438\u0447\u0435\u0441\u0442\u0432\u043E\u043C, \u0431\u0435\u0437 \u0434\u043E\u0441\u0442\u0443\u043F\u0430 \u043A \u0444\u0430\u0439\u043B\u0430\u043C."),
            h(ErrorLine, { error: error }),
            error && h("button", { type: "button", class: "ghost", disabled: busy, onClick: () => void load() }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C"),
            data && h(Fragment, null,
                h("div", { class: "message-report-buttons" },
                    h("button", { type: "button", class: "ghost", disabled: busy, onClick: () => void load(data.target_id + 1) }, "\u041A \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044E \u0436\u0430\u043B\u043E\u0431\u044B"),
                    h("button", { type: "button", class: "ghost", disabled: busy, onClick: () => void load() }, "\u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F")),
                data.next_cursor && h("button", { type: "button", class: "ghost", disabled: busy, onClick: () => void load(data.next_cursor, true) }, "\u0417\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0431\u043E\u043B\u0435\u0435 \u0440\u0430\u043D\u043D\u0438\u0435"),
                h("ol", { class: "report-chat-messages" }, [...data.items].reverse().map(m => h("li", { key: m.id, class: m.id === data.target_id ? "reported" : "" },
                    h("div", null,
                        h("strong", null, m.author || `Пользователь #${m.sender_id}`),
                        " \u00B7 ",
                        h(Time, { iso: m.created_at }),
                        m.edited_at && h("span", null, " \u00B7 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u043E"),
                        m.id === data.target_id && h("b", null, " \u00B7 \u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435 \u0436\u0430\u043B\u043E\u0431\u044B")),
                    h("div", { class: "report-chat-text" }, m.deleted ? "Сообщение удалено" : m.encrypted ? "Зашифрованное сообщение: текст недоступен" : m.body || "Без текста"),
                    m.attachment_count > 0 && h("small", null,
                        "\u0412\u043B\u043E\u0436\u0435\u043D\u0438\u0439: ",
                        m.attachment_count)))),
                data.items.length === 0 && h("p", null, "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0439 \u043D\u0435\u0442.")),
            busy && h("p", { role: "status" }, "\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430 \u0438\u0441\u0442\u043E\u0440\u0438\u0438\u2026")));
}

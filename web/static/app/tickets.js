import { h, Fragment } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post, patch } from "./api.js";
import { ErrorLine, Loading, Time, useLoad } from "./ui.js";
export function TicketsPage({ staff = false }) {
    const base = staff ? "/admin/tickets" : "/tickets";
    const [selected, setSelected] = useState(null), [status, setStatus] = useState(""), [before, setBefore] = useState(0);
    const [subject, setSubject] = useState(""), [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const [query, setQuery] = useState(""), [search, setSearch] = useState("");
    const list = useLoad(() => get(`${base}?status=${status}&before=${before}&q=${encodeURIComponent(search)}`), [base, status, before, search]);
    async function create(e) { e.preventDefault(); if (busy)
        return; setBusy(true); setError(null); try {
        const t = await post(base, { subject, message });
        setSubject("");
        setMessage("");
        setSelected(t.id);
        list.reload();
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    if (selected !== null)
        return h(TicketThread, { key: `${base}:${selected}`, base: base, id: selected, back: () => { setSelected(null); list.reload(); } });
    return h("section", { class: "library-panel support-page" },
        h("h1", null, staff ? "Обращения пользователей" : "Поддержка"),
        h("p", { class: "muted" }, "\u041E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u044F \u0438 \u043E\u0442\u0432\u0435\u0442\u044B \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u044E\u0442\u0441\u044F \u0437\u0434\u0435\u0441\u044C. \u041E\u0431\u043D\u043E\u0432\u0438\u0442\u0435 \u0441\u043F\u0438\u0441\u043E\u043A, \u0447\u0442\u043E\u0431\u044B \u043F\u0440\u043E\u0432\u0435\u0440\u0438\u0442\u044C \u043D\u043E\u0432\u044B\u0435 \u043E\u0442\u0432\u0435\u0442\u044B."),
        !staff && h("form", { onSubmit: create },
            h("label", null,
                "\u0422\u0435\u043C\u0430",
                h("input", { required: true, maxLength: 200, value: subject, onInput: e => setSubject(e.currentTarget.value) })),
            h("label", null,
                "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435",
                h("textarea", { required: true, maxLength: 5000, value: message, onInput: e => setMessage(e.currentTarget.value) })),
            h("button", { class: "primary", disabled: busy || !subject.trim() || !message.trim() }, "\u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u0435")),
        h("form", { class: "support-search", onSubmit: e => { e.preventDefault(); setSearch(query.trim()); setBefore(0); } },
            h("label", null,
                "\u041F\u043E\u0438\u0441\u043A \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u0439",
                h("input", { type: "search", maxLength: 200, placeholder: "\u041D\u043E\u043C\u0435\u0440, \u0442\u0435\u043C\u0430 \u0438\u043B\u0438 \u0442\u0435\u043A\u0441\u0442 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F", value: query, onInput: e => setQuery(e.currentTarget.value) })),
            h("div", { class: "row" },
                h("button", { class: "primary" }, "\u041D\u0430\u0439\u0442\u0438"),
                (query || search) && h("button", { type: "button", class: "ghost", onClick: () => { setQuery(""); setSearch(""); setBefore(0); } }, "\u0421\u0431\u0440\u043E\u0441\u0438\u0442\u044C"))),
        h("div", { class: "row" },
            h("select", { "aria-label": "\u0421\u0442\u0430\u0442\u0443\u0441 \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u0439", value: status, onChange: e => { setStatus(e.currentTarget.value); setBefore(0); } },
                h("option", { value: "" }, "\u0412\u0441\u0435 \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u044F"),
                h("option", { value: "open" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044B\u0435"),
                h("option", { value: "closed" }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044B\u0435")),
            h("button", { class: "ghost", onClick: () => list.reload() }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C")),
        h(ErrorLine, { error: error || list.error }),
        !list.data && !list.error ? h(Loading, null) : list.data && h(Fragment, null,
            h("ul", { class: "files-list" }, list.data.items.map(t => h("li", { key: t.id },
                h("button", { class: "link", onClick: () => setSelected(t.id) },
                    "#",
                    t.id,
                    " \u2014 ",
                    t.subject),
                h("span", { class: "muted" },
                    t.status === "open" ? "Открыто" : "Закрыто",
                    staff ? ` · пользователь #${t.owner_id}` : "",
                    " \u00B7 ",
                    h(Time, { iso: t.updated_at }))))),
            !list.data.items.length && h("p", null, "\u041E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u0439 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442."),
            h("div", { class: "row" },
                before > 0 && h("button", { class: "ghost", onClick: () => setBefore(0) }, "\u0412 \u043D\u0430\u0447\u0430\u043B\u043E"),
                list.data.next_cursor > 0 && h("button", { class: "ghost", onClick: () => setBefore(list.data.next_cursor) }, "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0435"))));
}
function TicketThread({ base, id, back }) {
    const [after, setAfter] = useState(0), [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const data = useLoad(() => get(`${base}/${id}?after=${after}`), [base, id, after]);
    async function change(status) { if (busy)
        return; setBusy(true); setError(null); try {
        if (status)
            await patch(`${base}/${id}`, { status });
        else {
            await post(`${base}/${id}`, { message });
            setMessage("");
        }
        data.reload();
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    return h("section", { class: "library-panel support-page" },
        h("button", { class: "ghost", onClick: back }, "\u2190 \u041E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u044F"),
        h(ErrorLine, { error: error || data.error }),
        !data.data && !data.error ? h(Loading, null) : data.data && h(Fragment, null,
            h("h1", null,
                "#",
                id,
                " \u2014 ",
                data.data.ticket.subject),
            h("div", { class: "row" },
                h("span", null, data.data.ticket.status === "open" ? "Открыто" : "Закрыто"),
                h("button", { class: "ghost", disabled: busy, onClick: () => change(data.data.ticket.status === "open" ? "closed" : "open") }, data.data.ticket.status === "open" ? "Закрыть обращение" : "Открыть снова"),
                h("button", { class: "ghost", onClick: () => data.reload() }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C")),
            data.data.items.map(m => h("article", { class: "library-panel", key: m.id },
                h("strong", null, m.staff ? "Поддержка" : "Автор обращения"),
                " \u00B7 ",
                h(Time, { iso: m.created_at }),
                h("p", { style: { whiteSpace: "pre-wrap", overflowWrap: "anywhere" } }, m.body))),
            h("div", { class: "row" },
                after > 0 && h("button", { class: "ghost", onClick: () => setAfter(0) }, "\u041D\u0430\u0447\u0430\u043B\u043E \u043F\u0435\u0440\u0435\u043F\u0438\u0441\u043A\u0438"),
                data.data.next_cursor > 0 && h("button", { class: "ghost", onClick: () => setAfter(data.data.next_cursor) }, "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F")),
            data.data.ticket.status === "open" && h("form", { onSubmit: e => { e.preventDefault(); void change(); } },
                h("label", null,
                    "\u041E\u0442\u0432\u0435\u0442",
                    h("textarea", { required: true, maxLength: 5000, value: message, onInput: e => setMessage(e.currentTarget.value) })),
                h("button", { class: "primary", disabled: busy || !message.trim() }, "\u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C"))));
}

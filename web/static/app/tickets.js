import { SupportContext, contextFor } from "./supportcontext.js";
import { tr } from "./i18n.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState, useRef } from "../vendor/preact/hooks.js";
import { get, post, patch } from "./api.js";
import { query, navigate, usePath } from "./router.js";
import { ErrorLine, Loading, Time, useLoad } from "./ui.js";
const statuses = { open: "Открыто", triaged: "Принято", in_progress: "В работе", waiting: "Ожидает ответа", resolved: "Решено", closed: "Закрыто" };
const kinds = { support: "Вопрос в поддержку", bug: "Ошибка · Bug Tracker", appeal: "Апелляция" };
const priorities = { low: "Низкий", normal: "Обычный", high: "Высокий", critical: "Критический" };
function Options({ values }) { return h(Fragment, null, Object.entries(values).map(([value, label]) => h("option", { key: value, value: value }, tr(label)))); }
export function TicketsPage({ staff = false }) {
    const base = staff ? "/admin/tickets" : "/tickets", page = staff ? "/admin?tab=tickets" : "/support";
    const path = usePath(), selected = Number(query("ticket")) || null;
    const [status, setStatus] = useState(""), [kind, setKind] = useState(""), [priority, setPriority] = useState(""), [assignee, setAssignee] = useState(""), [before, setBefore] = useState(0);
    const article = query("article") || "";
    const requestID = useRef("");
    const [subject, setSubject] = useState(!staff && /^SN-[0-9]{3}$/.test(article) ? "Вопрос по статье " + article : ""), [message, setMessage] = useState(""), [newKind, setNewKind] = useState("support"), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const [searchText, setSearchText] = useState(""), [search, setSearch] = useState("");
    const list = useLoad(() => get(`${base}?status=${status}&kind=${kind}&priority=${priority}&before=${before}&q=${encodeURIComponent(search)}${assignee !== "" ? `&assignee_id=${encodeURIComponent(assignee)}` : ""}`), [base, status, kind, priority, assignee, before, search]);
    useEffect(() => { if (!selected)
        list.reload(); }, [path]);
    function open(id) { navigate(`${page}${staff ? "&" : "?"}ticket=${id}`); }
    async function create(e) {
        e.preventDefault();
        if (busy)
            return;
        setBusy(true);
        setError(null);
        try {
            const ctx = contextFor(e.currentTarget);
            if ([message.trim(), ctx.build, ctx.article ? "Статья " + ctx.article : "", ctx.link].filter(Boolean).join("\n").length + 1 > 5000)
                throw new Error("Сократите сообщение вместе со сведениями до 5000 символов.");
            if (!requestID.current)
                requestID.current = crypto.randomUUID();
            const t = await post(base, { subject, message, kind: newKind, request_id: requestID.current, context: ctx });
            requestID.current = "";
            setSubject("");
            setMessage("");
            open(t.id);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    if (selected !== null)
        return h(TicketThread, { key: `${base}:${selected}`, staff: staff, base: base, id: selected, back: () => navigate(page) });
    return h("section", { class: "library-panel support-page" },
        h("h1", null, staff ? "Поддержка и Bug Tracker" : "Поддержка"),
        h("p", { class: "muted" }, "\u0412\u043E\u043F\u0440\u043E\u0441\u044B, \u043E\u0448\u0438\u0431\u043A\u0438 \u0438 \u043E\u0442\u0432\u0435\u0442\u044B \u043A\u043E\u043C\u0430\u043D\u0434\u044B. \u041D\u043E\u0432\u044B\u0435 \u043E\u0442\u0432\u0435\u0442\u044B \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u0432 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F\u0445."),
        !staff && h("form", { onSubmit: create },
            h("label", null,
                "\u0422\u0438\u043F \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u044F",
                h("select", { value: newKind, onChange: e => setNewKind(e.currentTarget.value) },
                    h(Options, { values: kinds }))),
            h("label", null,
                tr("Тема"),
                h("input", { required: true, maxLength: 200, value: subject, onInput: e => setSubject(e.currentTarget.value) })),
            h("label", null,
                newKind === "bug" ? "Что произошло и как повторить ошибку" : "Сообщение",
                h("textarea", { required: true, maxLength: 5000, placeholder: newKind === "bug" ? "Шаги, ожидаемый результат и фактический результат" : "Опишите свой вопрос", value: message, onInput: e => setMessage(e.currentTarget.value) })),
            h(SupportContext, { article: article }),
            h("button", { class: "primary", disabled: busy || !subject.trim() || !message.trim() }, "\u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u0435")),
        h("form", { class: "support-search", onSubmit: e => { e.preventDefault(); setSearch(searchText.trim()); setBefore(0); } },
            h("label", null,
                tr("Поиск обращений"),
                h("input", { type: "search", maxLength: 200, placeholder: "\u041D\u043E\u043C\u0435\u0440, \u0442\u0435\u043C\u0430 \u0438\u043B\u0438 \u0442\u0435\u043A\u0441\u0442 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F", value: searchText, onInput: e => setSearchText(e.currentTarget.value) })),
            h("div", { class: "row" },
                h("button", { class: "primary" }, "\u041D\u0430\u0439\u0442\u0438"),
                (searchText || search) && h("button", { type: "button", class: "ghost", onClick: () => { setSearchText(""); setSearch(""); setBefore(0); } }, "\u0421\u0431\u0440\u043E\u0441\u0438\u0442\u044C \u043F\u043E\u0438\u0441\u043A"))),
        h("div", { class: "support-filters" },
            h("label", null,
                tr("Статус"),
                h("select", { value: status, onChange: e => { setStatus(e.currentTarget.value); setBefore(0); } },
                    h("option", { value: "" }, "\u0412\u0441\u0435 \u0441\u0442\u0430\u0442\u0443\u0441\u044B"),
                    h(Options, { values: statuses }))),
            h("label", null,
                "\u0422\u0438\u043F",
                h("select", { value: kind, onChange: e => { setKind(e.currentTarget.value); setBefore(0); } },
                    h("option", { value: "" }, "\u0412\u0441\u0435 \u0442\u0438\u043F\u044B"),
                    h(Options, { values: kinds }))),
            staff && h(Fragment, null,
                h("label", null,
                    tr("Приоритет"),
                    h("select", { value: priority, onChange: e => { setPriority(e.currentTarget.value); setBefore(0); } },
                        h("option", { value: "" }, "\u0412\u0441\u0435 \u043F\u0440\u0438\u043E\u0440\u0438\u0442\u0435\u0442\u044B"),
                        h(Options, { values: priorities }))),
                h("label", null,
                    "\u041E\u0442\u0432\u0435\u0442\u0441\u0442\u0432\u0435\u043D\u043D\u044B\u0439, ID",
                    h("input", { type: "number", min: "0", placeholder: "\u0412\u0441\u0435 \u00B7 0 \u2014 \u043D\u0435 \u043D\u0430\u0437\u043D\u0430\u0447\u0435\u043D", value: assignee, onInput: e => { setAssignee(e.currentTarget.value); setBefore(0); } }))),
            h("button", { class: "ghost", onClick: () => list.reload() }, tr("Обновить"))),
        h(ErrorLine, { error: error || list.error }),
        !list.data && !list.error ? h(Loading, null) : list.data && h(Fragment, null,
            h("ul", { class: "files-list" }, list.data.items.map(t => h("li", { key: t.id },
                h("button", { class: "link", onClick: () => open(t.id) },
                    "#",
                    t.id,
                    " \u2014 ",
                    t.subject),
                h("span", { class: "muted" },
                    kinds[t.kind],
                    " \u00B7 ",
                    tr(statuses[t.status]),
                    staff ? ` · ${priorities[t.priority]} · ответственный ${t.assignee_id ? `#${t.assignee_id}` : "не назначен"}` : "",
                    " \u00B7 ",
                    h(Time, { iso: t.updated_at }))))),
            !list.data.items.length && h("p", null, "\u041E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u0439 \u043F\u043E \u044D\u0442\u0438\u043C \u0443\u0441\u043B\u043E\u0432\u0438\u044F\u043C \u043D\u0435\u0442."),
            h("div", { class: "row" },
                before > 0 && h("button", { class: "ghost", onClick: () => setBefore(0) }, "\u0412 \u043D\u0430\u0447\u0430\u043B\u043E"),
                list.data.next_cursor > 0 && h("button", { class: "ghost", onClick: () => setBefore(list.data.next_cursor) }, "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0435"))));
}
function TicketThread({ staff, base, id, back }) {
    const [after, setAfter] = useState(0), [message, setMessage] = useState(""), [internal, setInternal] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const data = useLoad(() => get(`${base}/${id}?after=${after}`), [base, id, after]);
    async function change(changes) { if (busy || !data.data)
        return; setBusy(true); setError(null); try {
        if (changes)
            await patch(`${base}/${id}`, { ...changes, revision: data.data.ticket.revision });
        else {
            await post(`${base}/${id}`, { message, internal: staff && internal });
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
    const thread = data.data, closed = thread && ["closed", "resolved"].includes(thread.ticket.status);
    return h("section", { class: "library-panel support-page" },
        h("button", { class: "ghost", onClick: back }, "\u2190 \u041E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u044F"),
        h(ErrorLine, { error: error || data.error }),
        !thread && !data.error ? h(Loading, null) : thread && h(Fragment, null,
            h("h1", null,
                "#",
                id,
                " \u2014 ",
                thread.ticket.subject),
            h("p", { class: "muted" },
                kinds[thread.ticket.kind],
                " \u00B7 ",
                tr(statuses[thread.ticket.status]),
                staff ? ` · автор #${thread.ticket.owner_id}` : ""),
            h("div", { class: "support-filters" },
                thread.permissions.reply && (staff ? h("label", null,
                    tr("Статус"),
                    h("select", { disabled: busy, value: thread.ticket.status, onChange: e => void change({ status: e.currentTarget.value }) },
                        h(Options, { values: statuses }))) : h("button", { class: "ghost", disabled: busy, onClick: () => void change({ status: closed ? "open" : "closed" }) }, closed ? "Открыть снова" : "Закрыть обращение")),
                h("button", { class: "ghost", disabled: busy, onClick: () => { setError(null); data.reload(); } }, tr("Обновить"))),
            thread.permissions.assign && h(Assignment, { ticket: thread.ticket, busy: busy, change: change }),
            h("div", { class: "support-replies" }, thread.items.map(m => h("article", { class: `library-panel${m.internal ? " support-internal" : ""}`, key: m.id },
                h("strong", null,
                    m.internal ? "Закрытый комментарий" : m.staff ? "Поддержка" : "Автор обращения",
                    staff ? ` · #${m.author_id}` : ""),
                " \u00B7 ",
                h(Time, { iso: m.created_at }),
                h("p", { style: { whiteSpace: "pre-wrap", overflowWrap: "anywhere" } }, m.body)))),
            h("div", { class: "row" },
                after > 0 && h("button", { class: "ghost", onClick: () => setAfter(0) }, "\u041D\u0430\u0447\u0430\u043B\u043E \u043F\u0435\u0440\u0435\u043F\u0438\u0441\u043A\u0438"),
                thread.next_cursor > 0 && h("button", { class: "ghost", onClick: () => setAfter(thread.next_cursor) }, "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F")),
            !closed && thread.permissions.reply && h("form", { onSubmit: e => { e.preventDefault(); void change(); } },
                thread.permissions.internal && h("label", { class: "row" },
                    h("input", { type: "checkbox", checked: internal, onChange: e => setInternal(e.currentTarget.checked) }),
                    "\u0417\u0430\u043A\u0440\u044B\u0442\u044B\u0439 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439 \u2014 \u0442\u043E\u043B\u044C\u043A\u043E \u0434\u043B\u044F \u0441\u043E\u0442\u0440\u0443\u0434\u043D\u0438\u043A\u043E\u0432 \u0441 \u0434\u043E\u0441\u0442\u0443\u043F\u043E\u043C"),
                h("label", null,
                    internal ? "Закрытый комментарий" : "Ответ",
                    h("textarea", { required: true, maxLength: 5000, value: message, onInput: e => setMessage(e.currentTarget.value) })),
                h("button", { class: "primary", disabled: busy || !message.trim() }, internal ? "Сохранить комментарий" : "Отправить ответ"))));
}
function Assignment({ ticket, busy, change }) {
    const people = useLoad(() => get("/admin/tickets/assignees"), []);
    return h(Fragment, null,
        h("div", { class: "support-filters" },
            h("label", null,
                tr("Приоритет"),
                h("select", { disabled: busy, value: ticket.priority, onChange: e => void change({ priority: e.currentTarget.value }) },
                    h(Options, { values: priorities }))),
            h("label", null,
                tr("Ответственный"),
                h("select", { disabled: busy || !people.data, value: ticket.assignee_id ?? 0, onChange: e => void change({ assignee_id: Number(e.currentTarget.value) }) },
                    h("option", { value: "0" }, "\u041D\u0435 \u043D\u0430\u0437\u043D\u0430\u0447\u0435\u043D"),
                    ticket.assignee_id && !people.data?.items.some(u => u.id === ticket.assignee_id) && h("option", { value: ticket.assignee_id },
                        "#",
                        ticket.assignee_id,
                        " \u00B7 \u0432\u043D\u0435 \u0441\u043F\u0438\u0441\u043A\u0430"),
                    people.data?.items.map(u => h("option", { key: u.id, value: u.id },
                        u.first_name,
                        " ",
                        u.last_name,
                        " (@",
                        u.username,
                        ")"))))),
        h(ErrorLine, { error: people.error }),
        people.data?.more && h("p", { class: "muted" }, "\u041F\u043E\u043A\u0430\u0437\u0430\u043D\u044B \u043F\u0435\u0440\u0432\u044B\u0435 200 \u0441\u043E\u0442\u0440\u0443\u0434\u043D\u0438\u043A\u043E\u0432."));
}

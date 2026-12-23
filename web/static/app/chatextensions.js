import { ChatDialog } from "./chatdialog.js";
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { ApiError, get, post, del, patch } from "./api.js";
import { ErrorLine, RichText, useLoad } from "./ui.js";
export function ChatExtensions({ id, group }) {
    const path = `/conversations/${id}`;
    const topics = useLoad(() => group ? get(`${path}/topics`) : Promise.resolve({ items: [] }), [id, group]);
    const scheduled = useLoad(() => get(`${path}/scheduled-messages`), [id]);
    const [topic, setTopic] = useState(0), [title, setTitle] = useState(""), [body, setBody] = useState(""), [when, setWhen] = useState(""), [error, setError] = useState(null), [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
    const messages = useLoad(() => topic ? get(`${path}/topics/${topic}/messages`) : Promise.resolve({ items: [] }), [topic, id]);
    async function run(fn) { if (busy)
        return; setBusy(true); setError(null); setNotice(""); try {
        await fn();
        topics.reload();
        scheduled.reload();
        messages.reload();
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    const [moving, setMoving] = useState(), [newTime, setNewTime] = useState("");
    const statuses = { pending: "Ожидает отправки", sent: "Отправлено", failed: "Не отправлено", cancelled: "Отменено" };
    return h("section", { class: "chat-extensions" },
        h(ErrorLine, { error: error ?? topics.error ?? scheduled.error ?? messages.error }),
        notice && h("p", { class: "chat-feedback", role: "status" }, notice),
        group && h("div", { class: "chat-settings-card" },
            h("h3", null, "\u0422\u0435\u043C\u044B \u0431\u0435\u0441\u0435\u0434\u044B"),
            h("p", { class: "muted" }, "\u041E\u0442\u0434\u0435\u043B\u044C\u043D\u043E\u0435 \u043F\u0440\u043E\u0441\u0442\u0440\u0430\u043D\u0441\u0442\u0432\u043E \u0434\u043B\u044F \u043A\u0430\u0436\u0434\u043E\u0433\u043E \u043E\u0431\u0441\u0443\u0436\u0434\u0435\u043D\u0438\u044F."),
            h("form", { class: "topic-create", onSubmit: e => { e.preventDefault(); void run(async () => { await post(`${path}/topics`, { title: title.trim() }); setTitle(""); setNotice("Тема создана"); }); } },
                h("input", { "aria-label": "\u041D\u043E\u0432\u0430\u044F \u0442\u0435\u043C\u0430", placeholder: "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u043D\u043E\u0432\u043E\u0439 \u0442\u0435\u043C\u044B", maxLength: 100, required: true, disabled: busy, value: title, onInput: e => setTitle(e.currentTarget.value) }),
                h("button", { class: "primary", disabled: busy || !title.trim() }, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u0442\u0435\u043C\u0443")),
            h("label", null,
                "\u0422\u0435\u043C\u0430 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F",
                h("select", { disabled: busy, value: topic, onChange: e => setTopic(+e.currentTarget.value) },
                    h("option", { value: 0 }, "\u041E\u0431\u0449\u0438\u0439 \u0447\u0430\u0442"),
                    topics.data?.items.map(t => h("option", { key: t.id, value: t.id, disabled: t.closed },
                        t.title,
                        t.closed ? " (закрыта)" : "")))),
            topic > 0 && h("details", { class: "topic-history" },
                h("summary", null, "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0442\u0435\u043C\u044B"),
                h("button", { class: "ghost", onClick: () => messages.reload() }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0442\u0435\u043C\u044B"),
                messages.data?.items.slice().reverse().map(m => h("article", { key: m.id },
                    h("small", null,
                        "\u0423\u0447\u0430\u0441\u0442\u043D\u0438\u043A ",
                        m.sender_id),
                    h(RichText, { text: m.body ?? "" }))))),
        h("form", { class: "chat-settings-card schedule-compose", onSubmit: e => { e.preventDefault(); void run(async () => { const payload = { body: body.trim(), topic_id: topic || null }; if (when) {
                const date = new Date(when);
                validateWhen(date);
                await post(`${path}/scheduled-messages`, { ...payload, send_at: date.toISOString() });
                setNotice("Сообщение запланировано");
            }
            else {
                await post(`${path}/messages`, payload);
                setNotice("Сообщение отправлено");
            } setBody(""); setWhen(""); }); } },
            h("h3", null, "\u041F\u043E\u0434\u0433\u043E\u0442\u043E\u0432\u0438\u0442\u044C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435"),
            h("label", null,
                "\u0422\u0435\u043A\u0441\u0442",
                h("textarea", { placeholder: "\u041E \u0447\u0451\u043C \u0445\u043E\u0442\u0438\u0442\u0435 \u043D\u0430\u043F\u0438\u0441\u0430\u0442\u044C?", rows: 4, maxLength: 4000, required: true, disabled: busy, value: body, onInput: e => setBody(e.currentTarget.value) })),
            h("label", null,
                "\u041A\u043E\u0433\u0434\u0430 \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C",
                h("input", { type: "datetime-local", disabled: busy, value: when, onInput: e => setWhen(e.currentTarget.value) })),
            h("small", { class: "muted" }, "\u041C\u0435\u0441\u0442\u043D\u043E\u0435 \u0432\u0440\u0435\u043C\u044F, \u043E\u0442 30 \u0441\u0435\u043A\u0443\u043D\u0434 \u0434\u043E 365 \u0434\u043D\u0435\u0439 \u0432\u043F\u0435\u0440\u0451\u0434. \u041E\u0441\u0442\u0430\u0432\u044C\u0442\u0435 \u043F\u043E\u043B\u0435 \u043F\u0443\u0441\u0442\u044B\u043C, \u0447\u0442\u043E\u0431\u044B \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u0441\u0435\u0439\u0447\u0430\u0441."),
            h("button", { class: "primary", disabled: busy || !body.trim() }, busy ? "Сохраняем…" : when ? "Запланировать отправку" : "Отправить сейчас")),
        h("section", { class: "chat-settings-card" },
            h("div", { class: "chat-section-heading" },
                h("h3", null, "\u041C\u043E\u0438 \u043E\u0442\u043B\u043E\u0436\u0435\u043D\u043D\u044B\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F"),
                h("button", { class: "ghost", disabled: busy, onClick: () => scheduled.reload() }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C")),
            !scheduled.data && !scheduled.error && h("p", { class: "muted", role: "status" }, "\u0417\u0430\u0433\u0440\u0443\u0436\u0430\u0435\u043C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F\u2026"),
            scheduled.data?.items.length === 0 && h("div", { class: "chat-empty" },
                h("strong", null, "\u041F\u043E\u043A\u0430 \u043D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u0437\u0430\u043F\u043B\u0430\u043D\u0438\u0440\u043E\u0432\u0430\u043D\u043E"),
                h("p", null, "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0441 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u044B\u043C \u0432\u0440\u0435\u043C\u0435\u043D\u0435\u043C \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u0437\u0434\u0435\u0441\u044C.")),
            scheduled.data?.items.map(m => h("article", { key: m.id, class: "scheduled-item" },
                h("p", null, m.body),
                h("div", null,
                    h("span", { class: "schedule-status" }, statuses[m.status] ?? m.status),
                    h("time", { dateTime: m.send_at }, new Date(m.send_at).toLocaleString("ru-RU"))),
                m.error && h("p", null, "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0434\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C: \u043F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0434\u043E\u0441\u0442\u0443\u043F \u043A \u0431\u0435\u0441\u0435\u0434\u0435 \u0438 \u0442\u0435\u043C\u0435."),
                m.status === "pending" && (moving === m.id ?
                    h("form", { onSubmit: e => {
                            e.preventDefault();
                            void run(async () => {
                                const date = new Date(newTime);
                                validateWhen(date);
                                await patch(`${path}/scheduled-messages/${m.id}`, { send_at: date.toISOString() });
                                setNotice("Время отправки изменено");
                                setMoving(undefined);
                            });
                        } },
                        h("label", null,
                            "\u041F\u0435\u0440\u0435\u043D\u0435\u0441\u0442\u0438 \u043D\u0430",
                            h("input", { type: "datetime-local", required: true, disabled: busy, value: newTime, onInput: e => setNewTime(e.currentTarget.value) })),
                        h("button", { class: "primary", disabled: busy }, "\u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0432\u0440\u0435\u043C\u044F"),
                        h("button", { type: "button", disabled: busy, onClick: () => setMoving(undefined) }, "\u041D\u0430\u0437\u0430\u0434")) : h("button", { type: "button", disabled: busy, onClick: () => {
                        const date = new Date(m.send_at);
                        setNewTime(new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
                        setMoving(m.id);
                    } }, "\u041F\u0435\u0440\u0435\u043D\u0435\u0441\u0442\u0438")),
                m.status === "pending" && h("button", { class: "ghost", disabled: busy, onClick: () => run(() => del(`${path}/scheduled-messages/${m.id}`)) }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0443")))));
}
export function validateWhen(date) {
    const delay = date.getTime() - Date.now();
    if (!Number.isFinite(delay) || delay < 30000 || delay > 365 * 86400000)
        throw new ApiError(400, "local_validation", "Выберите время от 30 секунд до 365 дней вперёд.");
}
export function ScheduleDraft({ id, body, done }) {
    const [draft, setDraft] = useState(""), [when, setWhen] = useState("");
    const [busy, setBusy] = useState(false), [error, setError] = useState(null);
    function close() { if (!busy)
        setDraft(""); }
    async function schedule(e) {
        e.preventDefault();
        if (busy)
            return;
        setBusy(true);
        setError(null);
        try {
            const date = new Date(when);
            validateWhen(date);
            await post(`/conversations/${id}/scheduled-messages`, { body: draft, send_at: date.toISOString() });
            setDraft("");
            setWhen("");
            done(draft, date);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("div", null,
        h("button", { type: "button", class: "chip schedule-draft", "aria-label": "\u041E\u0442\u043B\u043E\u0436\u0438\u0442\u044C", title: "\u041E\u0442\u043B\u043E\u0436\u0438\u0442\u044C", onClick: () => { setError(null); setDraft(body); } },
            h("svg", { "aria-hidden": "true", width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round" },
                h("circle", { cx: "12", cy: "12", r: "9" }),
                h("path", { d: "M12 6v6l4 2" })),
            h("span", null, "\u041E\u0442\u043B\u043E\u0436\u0438\u0442\u044C")),
        draft && h(ChatDialog, { title: "\u041E\u0442\u043B\u043E\u0436\u0438\u0442\u044C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435", close: close },
            h("form", { class: "schedule-compose", onSubmit: schedule },
                h("p", { class: "chat-scheduled-preview" }, draft),
                h("label", null,
                    "\u0414\u0430\u0442\u0430 \u0438 \u0432\u0440\u0435\u043C\u044F \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0438",
                    h("input", { type: "datetime-local", disabled: busy, value: when, required: true, onInput: e => setWhen(e.currentTarget.value) })),
                h("p", { class: "muted" }, "\u041C\u0435\u0441\u0442\u043D\u043E\u0435 \u0432\u0440\u0435\u043C\u044F, \u043E\u0442 30 \u0441\u0435\u043A\u0443\u043D\u0434 \u0434\u043E 365 \u0434\u043D\u0435\u0439 \u0432\u043F\u0435\u0440\u0451\u0434. \u041F\u0435\u0440\u0435\u043D\u0435\u0441\u0442\u0438 \u0438\u043B\u0438 \u043E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0443 \u043C\u043E\u0436\u043D\u043E \u0432 \u043C\u0435\u043D\u044E \u0431\u0435\u0441\u0435\u0434\u044B."),
                h(ErrorLine, { error: error }),
                h("button", { class: "primary", disabled: busy || !when }, "\u0417\u0430\u043F\u043B\u0430\u043D\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0443"))));
}

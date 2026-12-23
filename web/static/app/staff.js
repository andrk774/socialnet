import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { del, fetchBlob, get, post, put } from "./api.js";
import { can } from "./session.js";
import { query } from "./router.js";
import { ErrorLine, Loading, Time, useLoad } from "./ui.js";
export function StaffAccessPanel() {
    const catalog = useLoad(() => get("/staff/permissions"), []);
    const [id, setID] = useState(query("user") || "");
    const [grant, setGrant] = useState(null);
    const [reason, setReason] = useState("");
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const [saved, setSaved] = useState(false);
    async function load() { setBusy(true); setError(null); setSaved(false); setGrant(null); try {
        setGrant(await get(`/staff/users/${Number(id)}/permissions`));
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    async function save() { if (!grant)
        return; setBusy(true); setError(null); setSaved(false); try {
        setGrant(await put(`/staff/users/${grant.user_id}/permissions`, { ...grant, reason }));
        setSaved(true);
        setReason("");
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    return h("section", { class: "staff-panel" },
        h("h2", null, "\u041F\u043E\u043B\u043D\u043E\u043C\u043E\u0447\u0438\u044F \u0441\u043E\u0442\u0440\u0443\u0434\u043D\u0438\u043A\u043E\u0432"),
        h("p", { class: "muted" }, "\u041F\u0440\u0430\u0432\u0430 \u0434\u0435\u0439\u0441\u0442\u0432\u0443\u044E\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u0432\u043D\u0443\u0442\u0440\u0438 SocialNet. \u0414\u043B\u044F \u043A\u0430\u0436\u0434\u043E\u0433\u043E \u0432\u0438\u0434\u0430 \u043F\u0440\u0438\u0432\u0430\u0442\u043D\u044B\u0445 \u0434\u0430\u043D\u043D\u044B\u0445 \u043D\u0443\u0436\u043D\u043E \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E\u0435 \u0440\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u0438\u0435. \u0418\u0441\u0442\u043E\u0440\u0438\u044F \u0430\u043A\u0442\u0438\u0432\u043D\u043E\u0441\u0442\u0438 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430 \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440\u0430\u043C \u0441 \u043F\u0440\u0430\u0432\u043E\u043C \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u0430 \u043A\u0430\u0440\u0442\u043E\u0447\u0435\u043A."),
        h("form", { class: "staff-lookup", onSubmit: e => { e.preventDefault(); void load(); } },
            h("label", null,
                "ID \u0441\u043E\u0442\u0440\u0443\u0434\u043D\u0438\u043A\u0430",
                h("input", { type: "number", min: "1", step: "1", required: true, disabled: busy, value: id, onInput: e => { setID(e.currentTarget.value); setGrant(null); setSaved(false); } })),
            h("button", { class: "ghost", disabled: busy }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u043E\u043B\u043D\u043E\u043C\u043E\u0447\u0438\u044F")),
        h(ErrorLine, { error: error || catalog.error }),
        saved && h("p", { role: "status" }, "\u041F\u043E\u043B\u043D\u043E\u043C\u043E\u0447\u0438\u044F \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u044B. \u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u0435 \u0437\u0430\u043F\u0438\u0441\u0430\u043D\u043E \u0432 \u0436\u0443\u0440\u043D\u0430\u043B."),
        grant && catalog.data && h("form", { onSubmit: e => { e.preventDefault(); void save(); } },
            h("div", { class: "staff-presets", role: "group", "aria-label": "\u041D\u0430\u0431\u043E\u0440\u044B \u043F\u0440\u0430\u0432" },
                h("strong", null, "\u041D\u0430\u0431\u043E\u0440\u044B \u043F\u0440\u0430\u0432"),
                h("div", null,
                    Object.entries(catalog.data.templates).map(([key, permissions]) => h("button", { type: "button", key: key, disabled: busy, onClick: () => setGrant({ ...grant, permissions }) }, { moderator: "Модерация", support: "Поддержка", translator: "Переводы" }[key] || key)),
                    h("button", { type: "button", class: "ghost", disabled: busy, onClick: () => setGrant({ ...grant, permissions: [] }) }, "\u0421\u043D\u044F\u0442\u044C \u0432\u0441\u0435")),
                h("small", { class: "muted" }, "\u041D\u0430\u0431\u043E\u0440 \u0437\u0430\u043C\u0435\u043D\u044F\u0435\u0442 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u044B\u0435 \u043F\u0440\u0430\u0432\u0430. \u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u043F\u0440\u0438\u043C\u0435\u043D\u044F\u0442\u0441\u044F \u043F\u043E\u0441\u043B\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u044F.")),
            h("p", { class: "staff-selection", role: "status" },
                "\u0421\u043E\u0442\u0440\u0443\u0434\u043D\u0438\u043A #",
                grant.user_id,
                " \u00B7 \u0412\u044B\u0431\u0440\u0430\u043D\u043E \u043F\u0440\u0430\u0432: ",
                grant.permissions.length),
            h("div", { class: "staff-permission-grid" }, [...new Set(catalog.data.items.map(p => p.group))].map(group => h("fieldset", { class: catalog.data.items.some(p => p.group === group && p.key.startsWith("private.")) ? "staff-private-permissions" : undefined, key: group, disabled: busy },
                h("legend", null, group),
                catalog.data.items.filter(p => p.group === group).map(p => h("label", { key: p.key },
                    h("input", { type: "checkbox", checked: grant.permissions.includes(p.key), onChange: e => setGrant({ ...grant, permissions: e.currentTarget.checked ? [...grant.permissions, p.key] : grant.permissions.filter(k => k !== p.key) }) }),
                    h("span", null, p.label)))))),
            h("div", { class: "staff-save" },
                h("label", null,
                    "\u041E\u0441\u043D\u043E\u0432\u0430\u043D\u0438\u0435 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F",
                    h("textarea", { required: true, minLength: 10, maxLength: 1000, disabled: busy, placeholder: "\u0423\u043A\u0430\u0436\u0438\u0442\u0435 \u043F\u0440\u0438\u0447\u0438\u043D\u0443 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u043F\u0440\u0430\u0432, \u043D\u0435 \u043C\u0435\u043D\u0435\u0435 10 \u0441\u0438\u043C\u0432\u043E\u043B\u043E\u0432", value: reason, onInput: e => setReason(e.currentTarget.value) })),
                h("button", { class: "primary", disabled: busy || reason.trim().length < 10 }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043F\u043E\u043B\u043D\u043E\u043C\u043E\u0447\u0438\u044F"))));
}
export function PrivateReviewPanel() {
    const [subject, setSubject] = useState(query("user") || "");
    const [scope, setScope] = useState(can("private.messages.read") ? "messages" : "photos");
    const [reason, setReason] = useState("");
    const [review, setReview] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [conversations, setConversations] = useState([]);
    const [messages, setMessages] = useState([]);
    const [photos, setPhotos] = useState([]);
    const [conversation, setConversation] = useState(null);
    const [cursor, setCursor] = useState(null);
    const [image, setImage] = useState("");
    const version = useRef(0);
    const active = useRef(null);
    const conversationCursor = useRef(null);
    function clear() { version.current++; active.current = null; conversationCursor.current = null; setReview(null); setConversations([]); setMessages([]); setPhotos([]); setConversation(null); setCursor(null); setImage(""); setBusy(false); }
    useEffect(() => () => { version.current++; const r = active.current; if (r)
        void del(`/staff/private/reviews/${r.id}`).catch(() => { }); }, []);
    useEffect(() => { if (!review)
        return; const timer = setTimeout(() => { clear(); setError(new Error("Срок служебного просмотра истёк. Укажите новое основание для продолжения.")); }, Math.max(0, new Date(review.expires_at).getTime() - Date.now())); return () => clearTimeout(timer); }, [review?.id]);
    useEffect(() => () => { if (image)
        URL.revokeObjectURL(image); }, [image]);
    async function run(task) { const generation = ++version.current; setBusy(true); setError(null); try {
        await task(generation);
    }
    catch (e) {
        if (generation === version.current) {
            const r = active.current;
            clear();
            setError(e);
            if (r)
                void del(`/staff/private/reviews/${r.id}`).catch(() => { });
        }
    }
    finally {
        if (generation === version.current)
            setBusy(false);
    } }
    async function open() { await run(async (generation) => { const r = await post("/staff/private/reviews", { subject_id: Number(subject), scope, reason }); if (generation !== version.current) {
        void del(`/staff/private/reviews/${r.id}`).catch(() => { });
        return;
    } active.current = r; setReview(r); const path = `/staff/private/reviews/${r.id}`; if (scope === "messages") {
        const result = await get(path + "/conversations");
        if (generation === version.current) {
            setConversations(result.items);
            conversationCursor.current = result.next_cursor;
            setCursor(result.next_cursor);
        }
    }
    else {
        const result = await get(path + "/photos");
        if (generation === version.current) {
            setPhotos(result.items);
            setCursor(result.next_cursor);
        }
    } }); }
    async function loadMessages(id, more = false) { if (!review)
        return; await run(async (generation) => { const result = await get(`/staff/private/reviews/${review.id}/conversations/${id}${more && cursor ? "?before=" + cursor : ""}`); if (generation === version.current) {
        setConversation(id);
        setMessages(more ? [...messages, ...result.items] : result.items);
        setCursor(result.next_cursor);
    } }); }
    async function more() { if (!review || !cursor)
        return; if (conversation !== null) {
        await loadMessages(conversation, true);
        return;
    } await run(async (generation) => { const path = `/staff/private/reviews/${review.id}`; if (review.scope === "photos") {
        const result = await get(`${path}/photos?before=${cursor}`);
        if (generation === version.current) {
            setPhotos([...photos, ...result.items]);
            setCursor(result.next_cursor);
        }
    }
    else {
        const result = await get(`${path}/conversations?before=${cursor}`);
        if (generation === version.current) {
            setConversations([...conversations, ...result.items]);
            conversationCursor.current = result.next_cursor;
            setCursor(result.next_cursor);
        }
    } }); }
    async function showPhoto(id) { if (!review)
        return; await run(async (generation) => { const blob = await fetchBlob(`/api/v1/staff/private/reviews/${review.id}/photos/${id}`); if (generation === version.current)
        setImage(URL.createObjectURL(blob)); }); }
    async function close() { const r = review; clear(); setError(null); if (r)
        try {
            await del(`/staff/private/reviews/${r.id}`);
        }
        catch (e) {
            setError(e);
        } }
    return h("section", { class: "staff-panel" },
        h("h2", null, "\u0421\u043B\u0443\u0436\u0435\u0431\u043D\u044B\u0439 \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440"),
        h("p", { class: "muted" }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F \u0438 \u043E\u0441\u043D\u043E\u0432\u0430\u043D\u0438\u0435. \u041F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D 30 \u043C\u0438\u043D\u0443\u0442; \u043E\u0442\u043A\u0440\u044B\u0442\u0438\u0435 \u0440\u0430\u0437\u0434\u0435\u043B\u043E\u0432 \u0438 \u0444\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u0439 \u0437\u0430\u043F\u0438\u0441\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u0432 \u0436\u0443\u0440\u043D\u0430\u043B."),
        h(ErrorLine, { error: error }),
        !review ? h("form", { class: "staff-review-form", onSubmit: e => { e.preventDefault(); void open(); } },
            h("label", null,
                "ID \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F",
                h("input", { required: true, type: "number", min: "1", value: subject, onInput: e => setSubject(e.currentTarget.value) })),
            h("label", null,
                "\u0420\u0430\u0437\u0434\u0435\u043B",
                h("select", { value: scope, onChange: e => setScope(e.currentTarget.value) },
                    can("private.messages.read") && h("option", { value: "messages" }, "\u041F\u0435\u0440\u0435\u043F\u0438\u0441\u043A\u0430"),
                    can("private.photos.read") && h("option", { value: "photos" }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044B\u0435 \u0444\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u0438"))),
            h("label", null,
                "\u041E\u0441\u043D\u043E\u0432\u0430\u043D\u0438\u0435 \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u0430",
                h("textarea", { required: true, minLength: 10, maxLength: 1000, placeholder: "\u041D\u043E\u043C\u0435\u0440 \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u044F \u0438 \u043F\u0440\u0438\u0447\u0438\u043D\u0430 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0438", value: reason, onInput: e => setReason(e.currentTarget.value) })),
            h("button", { disabled: busy, class: "primary" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0441\u043B\u0443\u0436\u0435\u0431\u043D\u044B\u0439 \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440")) : h(Fragment, null,
            h("div", { class: "staff-review-summary" },
                h("strong", null,
                    "\u041F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044C #",
                    review.subject_id,
                    " \u00B7 ",
                    review.scope === "messages" ? "Переписка" : "Фотографии"),
                h("p", null, review.reason),
                h("small", null,
                    "\u0414\u043E ",
                    new Date(review.expires_at).toLocaleTimeString("ru")),
                h("button", { onClick: () => void close() }, "\u0417\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u044C \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440")),
            review.scope === "messages" && conversation === null && h("ul", { class: "staff-records" }, conversations.map(c => h("li", { key: c.id },
                h("button", { disabled: busy, onClick: () => void loadMessages(c.id) },
                    c.title || `Диалог #${c.id}`,
                    h("small", null,
                        "\u0423\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0438: ",
                        c.members.map(n => `#${n}`).join(", ")))))),
            conversation !== null && h(Fragment, null,
                h("button", { disabled: busy, onClick: () => { setConversation(null); setMessages([]); setCursor(conversationCursor.current); } }, "\u041A \u0434\u0438\u0430\u043B\u043E\u0433\u0430\u043C"),
                h("ol", { class: "staff-records" }, messages.map(m => h("li", { key: m.id },
                    h("strong", null,
                        "#",
                        m.sender_id),
                    " ",
                    h(Time, { iso: m.created_at }),
                    h("p", { class: "staff-message-text" }, m.encrypted ? "Сквозное шифрование: содержимое недоступно серверу." : m.body),
                    m.attachment_count > 0 && h("small", null,
                        "\u0412\u043B\u043E\u0436\u0435\u043D\u0438\u0439: ",
                        m.attachment_count,
                        ". \u0424\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u0438 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u0432 \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E\u043C \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u0435.")))),
                !messages.length && !busy && h("p", null, "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0439 \u043D\u0435\u0442.")),
            review.scope === "photos" && h(Fragment, null,
                h("div", { class: "staff-photo-grid" }, photos.map(p => h("button", { key: p.id, disabled: busy, onClick: () => void showPhoto(p.id) },
                    h("span", { "aria-hidden": "true" }, "\u25A7"),
                    h("strong", null,
                        p.width,
                        " \u00D7 ",
                        p.height),
                    h(Time, { iso: p.created_at }),
                    h("small", null, p.purpose === "message" ? "Вложение переписки" : "Фотография")))),
                image && h("div", { class: "staff-photo-preview" },
                    h("button", { onClick: () => setImage("") }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0444\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u044E"),
                    h("img", { src: image, alt: "\u0424\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u044F \u0432 \u0441\u043B\u0443\u0436\u0435\u0431\u043D\u043E\u043C \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u0435" }))),
            cursor && h("button", { disabled: busy, onClick: () => void more() }, "\u0417\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0435\u0449\u0451")),
        busy && h(Loading, null));
}

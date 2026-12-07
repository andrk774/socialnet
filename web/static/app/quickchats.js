import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { fullName, get } from "./api.js";
import { Avatar, ErrorLine, useLoad } from "./ui.js";
import { Icon } from "./shellparts.js";
import { on } from "./realtime.js";
const title = (c) => c.peer ? fullName(c.peer) : c.title || "Беседа";
function lastMessage(c) {
    const m = c.last_message;
    if (!m)
        return "Начните разговор";
    if (m.deleted_at)
        return "Сообщение удалено";
    if (m.encrypted)
        return "Зашифрованное сообщение";
    return m.body || (m.attachments?.length ? "Вложение" : "Сообщение");
}
function ChatAvatar({ c, size = 42 }) {
    return c.peer ? h(Avatar, { user: c.peer, size: size }) : h("span", { class: "avatar avatar-letter quick-group", "aria-hidden": "true" }, title(c).slice(0, 1));
}
function safeService(s) {
    try {
        const u = new URL(s.url);
        return ["messenger", "cloudbox"].includes(s.id) && u.protocol === "https:" && !u.username && !u.password;
    }
    catch {
        return false;
    }
}
export function QuickChats({ path }) {
    const [collapsed, setCollapsed] = useState(false), [open, setOpen] = useState(false), [query, setQuery] = useState("");
    const dialog = useRef(null), trigger = useRef(null), search = useRef(null);
    const list = useLoad(() => get("/conversations"), [path]);
    const services = useLoad(() => open ? get("/auth/providers") : Promise.resolve(null), [open]);
    const events = useLoad(() => open ? get("/hikes") : Promise.resolve(null), [open]);
    useEffect(() => { setOpen(false); setQuery(""); }, [path]);
    useEffect(() => { const stops = [on("message", () => list.reload()), on("message_updated", () => list.reload())]; return () => stops.forEach(stop => stop()); }, []);
    useEffect(() => { if (open) {
        dialog.current?.showModal();
        list.reload();
    }
    else
        dialog.current?.close(); }, [open]);
    const close = () => { dialog.current?.close(); setOpen(false); trigger.current?.focus(); };
    const items = list.data?.items ?? [];
    const filtered = items.filter(c => title(c).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
    const upcoming = (events.data?.items ?? []).filter(e => Date.parse(e.starts_at) > Date.now()).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)).slice(0, 2);
    const connected = (services.data?.services ?? []).filter(safeService);
    const unread = items.reduce((sum, c) => sum + (c.unread || 0), 0);
    return h("aside", { class: "quick-chats", "aria-label": "\u0411\u044B\u0441\u0442\u0440\u044B\u0435 \u0447\u0430\u0442\u044B" },
        h("button", { class: "quick-chats-toggle", "aria-label": collapsed ? "Развернуть чаты" : "Свернуть чаты", "aria-expanded": !collapsed, onClick: () => setCollapsed(!collapsed) }, collapsed ? "»" : "«"),
        h("div", { class: "quick-chats-list" },
            !collapsed && items.slice(0, 3).map(c => h("a", { key: c.id, href: `/im/${c.id}`, title: title(c), "aria-label": `${title(c)}${c.unread ? `, непрочитанных: ${c.unread}` : ""}` },
                h(ChatAvatar, { c: c }),
                c.unread > 0 && h("span", { class: "quick-chat-badge" }, c.unread > 99 ? "99+" : c.unread))),
            h("button", { ref: trigger, class: "quick-chats-launch", title: "\u0427\u0430\u0442\u044B", "aria-label": "\u0427\u0430\u0442\u044B", "aria-haspopup": "dialog", "aria-expanded": open, "aria-controls": "quick-chats-dialog", onClick: () => setOpen(!open) },
                h(Icon, { name: "message" }),
                unread > 0 && h("span", { class: "quick-chat-badge" }, unread > 99 ? "99+" : unread))),
        h("dialog", { id: "quick-chats-dialog", ref: dialog, class: "quick-chat-window", "aria-labelledby": "quick-chat-title", onKeyDown: e => { if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                close();
            } }, onCancel: e => { e.preventDefault(); close(); }, onClose: () => setOpen(false), onClick: e => { if (e.target === e.currentTarget)
                close(); } },
            h("section", { class: "quick-chat-card" },
                h("header", null,
                    h("h2", { id: "quick-chat-title" }, "\u0427\u0430\u0442\u044B"),
                    h("button", { class: "icon-btn", "aria-label": "\u041D\u0430\u0439\u0442\u0438 \u0447\u0430\u0442", onClick: () => search.current?.focus() },
                        h(Icon, { name: "search" })),
                    h("a", { class: "icon-btn", href: "/search", title: "\u041D\u0430\u0439\u0442\u0438 \u0441\u043E\u0431\u0435\u0441\u0435\u0434\u043D\u0438\u043A\u0430", "aria-label": "\u041D\u0430\u0439\u0442\u0438 \u0441\u043E\u0431\u0435\u0441\u0435\u0434\u043D\u0438\u043A\u0430" },
                        h("svg", { class: "nav-icon", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "aria-hidden": "true" },
                            h("path", { d: "M14 4H4v16h16V10M12 12L22 2M16 2h6v6" }))),
                    h("button", { class: "icon-btn", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0447\u0430\u0442\u044B", onClick: close }, "\u00D7")),
                h("input", { ref: search, type: "search", placeholder: "\u041F\u043E\u0438\u0441\u043A \u0447\u0430\u0442\u043E\u0432", "aria-label": "\u041F\u043E\u0438\u0441\u043A \u0447\u0430\u0442\u043E\u0432", value: query, onInput: e => setQuery(e.currentTarget.value) }),
                h(ErrorLine, { error: list.error }),
                list.error && h("button", { class: "link", onClick: list.reload }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0443"),
                !list.data && !list.error && h("p", { role: "status" }, "\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430 \u0447\u0430\u0442\u043E\u0432\u2026"),
                h("div", { class: "quick-chat-results" }, filtered.map(c => h("a", { key: c.id, class: c.unread ? "quick-chat-row unread" : "quick-chat-row", href: `/im/${c.id}` },
                    h(ChatAvatar, { c: c }),
                    h("span", { class: "quick-chat-main" },
                        h("strong", null, title(c)),
                        h("span", { class: "quick-chat-preview" }, lastMessage(c)),
                        c.unread > 0 && h("span", { class: "quick-chat-open" },
                            "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0447\u0430\u0442 ",
                            h("span", { "aria-hidden": "true" }, "\u203A"))),
                    h("span", { class: "quick-chat-meta" },
                        c.last_message && h("time", { dateTime: c.last_message.created_at }, new Date(c.last_message.created_at).toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" })),
                        c.unread > 0 && h("b", { "aria-label": `Непрочитанных: ${c.unread}` }, c.unread > 99 ? "99+" : c.unread))))),
                list.data && !filtered.length && h("p", { class: "quick-chat-empty" }, query ? "Чаты не найдены. Попробуйте другое имя." : "Пока нет разговоров. Найдите собеседника, чтобы написать первое сообщение."),
                h("a", { class: "quick-chat-all", href: "/im" },
                    "\u0412\u0441\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F ",
                    h("span", { "aria-hidden": "true" }, "\u2192"))),
            h("section", { class: "quick-chat-card quick-events" },
                h("h2", null, "\u0411\u043B\u0438\u0436\u0430\u0439\u0448\u0438\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u044F"),
                upcoming.map(e => h("a", { key: e.id, href: `/events/${e.id}` },
                    h("time", { dateTime: e.starts_at },
                        h("strong", null, new Date(e.starts_at).getDate()),
                        h("span", null, new Date(e.starts_at).toLocaleDateString("ru", { month: "short" }))),
                    h("span", null,
                        h("strong", null, e.title),
                        h("small", null, e.place || "Открыть событие")),
                    h("span", { "aria-hidden": "true" }, "\u203A"))),
                !upcoming.length && h("p", { class: "muted" }, events.error ? "Не удалось загрузить события." : events.data ? "Ближайших событий пока нет." : "Загрузка событий…"),
                h("a", { class: "quick-chat-all", href: "/hikes" }, "\u0412\u0441\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u044F \u2192")),
            connected.length > 0 && h("section", { class: "quick-chat-card quick-mango" },
                h("span", { class: "quick-mango-fruit", "aria-hidden": "true" }, "\uD83E\uDD6D"),
                h("h2", null, "\u0412\u0430\u0448\u0435 \u043F\u0440\u043E\u0441\u0442\u0440\u0430\u043D\u0441\u0442\u0432\u043E Mango"),
                h("p", null, "\u041F\u043E\u0434\u043A\u043B\u044E\u0447\u0451\u043D\u043D\u044B\u0435 \u0441\u0435\u0440\u0432\u0438\u0441\u044B"),
                connected.map(s => h("a", { key: s.id, href: s.url, target: "_blank", rel: "noopener" },
                    h(Icon, { name: s.id === "messenger" ? "message" : "file" }),
                    h("span", null, s.label),
                    h("span", { "aria-hidden": "true" }, "\u203A"))))));
}

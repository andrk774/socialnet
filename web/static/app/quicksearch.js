import { celebrate, animateSocial } from "./socialmotion.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { del, fullName, get, post } from "./api.js";
import { rememberSearch } from "./searchhistory.js";
import { navigate } from "./router.js";
import { Icon } from "./shellparts.js";
import { Avatar } from "./ui.js";
import { translate, tr } from "./i18n.js";
const empty = { users: [], communities: [] };
function AddIcon({ person, done }) {
    return h("svg", { width: "23", height: "23", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }, done ? h("path", { d: "M5 12l4 4L19 6" }) : person
        ? h("path", { d: "M18 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M7 20a7 5 0 0 1 14 0ZM2 12h6M5 9v6" })
        : h("path", { d: "M8 12h8M12 8v8M8 3h8q5 0 5 5v8q0 5-5 5H8q-5 0-5-5V8q0-5 5-5Z" }));
}
export function QuickSearch({ user, path }) {
    const [query, setQuery] = useState("");
    const [open, setOpen] = useState(false);
    const [results, setResults] = useState(empty);
    const [recent, setRecent] = useState([]);
    const [loading, setLoading] = useState(false);
    const [failed, setFailed] = useState(false);
    const [busy, setBusy] = useState("");
    const [message, setMessage] = useState("");
    const [actions, setActions] = useState({});
    const input = useRef(null);
    const form = useRef(null);
    const q = query.trim(), length = Array.from(q).length;
    const valid = length >= 2 && length <= 64;
    const enabled = !!user.search_history_enabled;
    useEffect(() => { setOpen(false); setActions({}); }, [path]);
    useEffect(() => {
        if (!open)
            return;
        const outside = (e) => { if (!form.current?.contains(e.target))
            setOpen(false); };
        document.addEventListener("pointerdown", outside);
        document.addEventListener("focusin", outside);
        return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("focusin", outside); };
    }, [open]);
    useEffect(() => {
        setResults(empty);
        setRecent([]);
        setMessage("");
        setFailed(false);
        if (!open || (length > 0 && !valid)) {
            setLoading(false);
            return;
        }
        const controller = new AbortController(), signal = controller.signal;
        setLoading(true);
        async function load() {
            try {
                if (q) {
                    const value = await get("/search?type=quick&q=" + encodeURIComponent(q), signal);
                    if (!signal.aborted)
                        setResults(value);
                }
                else {
                    const [friends, groups, history] = await Promise.allSettled([
                        get("/friends/suggestions", signal),
                        get("/communities/popular", signal),
                        enabled ? get("/search/history", signal) : Promise.resolve({ items: [] })
                    ]);
                    if (signal.aborted)
                        return;
                    setResults({ users: friends.status === "fulfilled" ? friends.value.items || [] : [], communities: groups.status === "fulfilled" ? groups.value.items || [] : [] });
                    if (history.status === "fulfilled")
                        setRecent([...new Set((history.value.items || []).map(item => item.query))].slice(0, 10));
                    setFailed(friends.status === "rejected" && groups.status === "rejected");
                }
            }
            catch {
                if (!signal.aborted)
                    setFailed(true);
            }
            finally {
                if (!signal.aborted)
                    setLoading(false);
            }
        }
        const timer = window.setTimeout(() => void load(), q ? 220 : 110);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [open, q, enabled]);
    function submit(value) {
        const term = value.trim();
        if (term && (Array.from(term).length < 2 || Array.from(term).length > 64))
            return;
        setQuery(term);
        setOpen(false);
        input.current?.blur();
        if (term)
            rememberSearch(term);
        navigate(term ? "/search?q=" + encodeURIComponent(term) : "/search");
    }
    async function clear() {
        if (busy || !confirm("Очистить историю поиска? Сохранение новых запросов останется включённым."))
            return;
        setBusy("clear");
        try {
            await del("/search/history");
            setRecent([]);
            setMessage("История очищена");
        }
        catch {
            setMessage("Не удалось очистить историю");
        }
        finally {
            setBusy("");
        }
    }
    function action(id, person, status, name) {
        const key = (person ? "u" : "c") + id;
        const current = actions[key] || status;
        if (current === "self")
            return null;
        const done = person ? ["friends", "request_sent"].includes(current) : !!current;
        const label = done ? (["requested", "request_sent"].includes(current) ? "Заявка отправлена" : person ? "В друзьях" : "Вы участник")
            : person ? (current === "request_received" ? "Принять заявку" : "Добавить в друзья") : "Вступить в сообщество";
        const title = label + " · " + name;
        return h("button", { class: "qs-action", type: "button", "aria-label": title, title: title, disabled: done || !!busy, onClick: async () => {
                if (busy || done)
                    return;
                setBusy(key);
                setMessage("");
                try {
                    const r = await post(person ? "/users/" + id + "/friend" : "/communities/" + id + "/join");
                    celebrate(person ? "friends" : "subscriptions");
                    const next = person ? (r?.status === "friends" ? "friends" : "request_sent") : (r?.status === "requested" ? "requested" : "member");
                    setActions(old => ({ ...old, [key]: next }));
                    setMessage((next === "friends" ? "Теперь в друзьях" : next === "member" ? "Вы вступили в сообщество" : "Заявка отправлена") + " · " + name);
                }
                catch {
                    setMessage("Не удалось выполнить действие. Попробуйте ещё раз.");
                }
                finally {
                    setBusy("");
                }
            } }, busy === key ? "…" : h(AddIcon, { person: person, done: done }));
    }
    return h("form", { class: "search quick-search", ref: form, role: "search", onSubmit: e => { e.preventDefault(); submit(q); }, onKeyDown: e => {
            if (e.key === "Escape" && open) {
                e.preventDefault();
                input.current?.focus();
                setOpen(false);
            }
            if (!["ArrowDown", "ArrowUp"].includes(e.key))
                return;
            e.preventDefault();
            if (!open) {
                setOpen(true);
                return;
            }
            const links = Array.from(form.current.querySelectorAll("[data-result]"));
            if (!links.length)
                return;
            const i = links.indexOf(document.activeElement);
            const next = i < 0 ? (e.key === "ArrowDown" ? 0 : links.length - 1) : i + (e.key === "ArrowDown" ? 1 : -1);
            (links[next] || input.current)?.focus();
        } },
        h("label", { class: "sr-only", for: "q" }, "\u041F\u043E\u0438\u0441\u043A"),
        h(Icon, { name: "search" }),
        h("input", { ref: input, id: "q", type: "search", autocomplete: "off", placeholder: tr("Поиск"), value: query, "aria-expanded": open, "aria-controls": open ? "qs-results" : undefined, "aria-describedby": open && enabled ? "history-indicator" : undefined, onFocus: () => { setOpen(true); animateSocial(form.current?.querySelector(":scope > .nav-icon") ?? null, "search"); }, onClick: () => setOpen(true), onInput: e => { setQuery(e.currentTarget.value); setOpen(true); } }),
        query && h("button", { type: "button", class: "qs-clear", "aria-label": "\u041E\u0447\u0438\u0441\u0442\u0438\u0442\u044C \u0437\u0430\u043F\u0440\u043E\u0441", onClick: () => { setQuery(""); input.current?.focus(); setOpen(true); } }, "\u00D7"),
        open && h("div", { id: "qs-results", class: "qs-panel", "aria-label": "\u0411\u044B\u0441\u0442\u0440\u044B\u0439 \u043F\u043E\u0438\u0441\u043A" },
            valid && h("button", { class: "qs-all", "data-result": "", type: "submit" },
                "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0432\u0441\u0435 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u044B ",
                h("span", { "aria-hidden": "true" }, "\u203A")),
            !q && enabled && recent.length > 0 && h("section", null,
                h("div", { class: "qs-heading" },
                    h("strong", null, "\u041D\u0435\u0434\u0430\u0432\u043D\u0438\u0435"),
                    h("button", { type: "button", disabled: !!busy, onClick: clear }, "\u041E\u0447\u0438\u0441\u0442\u0438\u0442\u044C")),
                h("div", { class: "qs-recent" }, recent.map((term, i) => h("button", { key: term, "data-result": "", type: "button", title: term, onClick: () => submit(term) },
                    h("span", { class: "qs-tile qs-hue-" + i % 4, "aria-hidden": "true" }, Array.from(term)[0]?.toUpperCase()),
                    h("span", null, term))))),
            results.users.length > 0 && h("section", null,
                h("strong", null, "\u041B\u044E\u0434\u0438"),
                results.users.slice(0, 3).map(u => h("div", { class: "qs-row", key: "u" + u.id },
                    h("a", { "data-result": "", href: "/u/" + encodeURIComponent(u.username), onClick: () => setOpen(false) },
                        h(Avatar, { user: u, size: 46 }),
                        h("span", null,
                            fullName(u),
                            h("small", null, "@" + u.username + (u.mutual_count ? " · Общих друзей · " + u.mutual_count : "")))),
                    action(u.id, true, u.id === user.id ? "self" : u.status || "none", fullName(u))))),
            results.communities.length > 0 && h("section", null,
                h("strong", null, "\u0421\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430"),
                results.communities.slice(0, 3).map(c => h("div", { class: "qs-row", key: "c" + c.id },
                    h("a", { "data-result": "", href: "/c/" + encodeURIComponent(c.slug), onClick: () => setOpen(false) },
                        c.avatar_url ? h("img", { class: "avatar", width: "46", height: "46", alt: "", src: c.avatar_url }) : h("span", { class: "qs-initial", "aria-hidden": "true" }, c.name.slice(0, 1)),
                        h("span", null,
                            c.name,
                            h("small", null,
                                c.members_count.toLocaleString("ru-RU"),
                                " \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432",
                                c.description ? " · " + c.description : ""))),
                    action(c.id, false, c.my_role, c.name)))),
            h("div", { role: "status", class: "qs-note" }, message || (loading ? "Поиск…" : failed ? "Не удалось загрузить подсказки" : length === 1 ? "Введите ещё один символ" : length > 64 ? "Запрос не длиннее 64 символов" :
                !results.users.length && !results.communities.length ? (q ? "Люди и сообщества не найдены" : "Введите имя или название сообщества") : "")),
            enabled && h("a", { id: "history-indicator", href: "/search?history=1", onClick: () => setOpen(false) }, translate("history.indicator"))));
}

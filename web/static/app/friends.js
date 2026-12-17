import { celebrate } from "./socialmotion.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post, put, del, fullName } from "./api.js";
import { Avatar, Empty, ErrorLine, Loading } from "./ui.js";
import { Icon } from "./shellparts.js";
import { navigate, query } from "./router.js";
import { startCall } from "./calls.js";
const groups = [["university", "Друзья по вузу"], ["school", "Друзья по школе"], ["colleagues", "Коллеги"], ["close", "Близкие друзья"], ["family", "Родственники"]];
export function FriendsPage({ userId }) {
    const target = Number(query("user")) || userId;
    return h(FriendsHub, { key: target, target: target, self: target === userId });
}
function FriendsHub({ target, self }) {
    const [tab, setTab] = useState(query("tab") === "online" ? "online" : "friends"), [counts, setCounts] = useState({});
    const [filter, setFilter] = useState(""), [group, setGroup] = useState(""), [filters, setFilters] = useState(false);
    const [revision, refresh] = useState(0);
    const list = tab === "friends" || tab === "online";
    const heading = useRef(null);
    function switchTo(id) {
        setTab(id);
        setFilter("");
        setGroup("");
        setFilters(false);
        heading.current?.scrollIntoView({ block: "nearest" });
    }
    function findPeople() { navigate("/search?type=users" + (filter.trim().length >= 2 ? "&q=" + encodeURIComponent(filter.trim()) : "")); }
    function count(id, n) { setCounts(old => old[id] === n ? old : { ...old, [id]: n }); }
    const requests = [["incoming", "Входящие"], ["outgoing", "Исходящие"]];
    return h("section", { class: "friends-hub", "aria-label": "\u0414\u0440\u0443\u0437\u044C\u044F" },
        h("div", { class: self ? "friend-stream" : "friend-stream friend-public" },
            self && list && h(RequestPreview, { userId: target, open: () => switchTo("incoming"), accepted: () => refresh(v => v + 1) }),
            h("section", { class: "friend-directory" },
                h("div", { class: "friend-bar", ref: heading },
                    h("nav", { "aria-label": "\u0414\u0440\u0443\u0437\u044C\u044F \u0438 \u0437\u0430\u044F\u0432\u043A\u0438" }, (list ? [["friends", "Все друзья"], ["online", "Онлайн"]] : requests).map(([id, label]) => h("button", { key: id, type: "button", "aria-pressed": tab === id, onClick: () => switchTo(id) },
                        label,
                        counts[id] !== undefined && h("span", null, counts[id])))),
                    list ? h("button", { class: "primary friend-find", onClick: findPeople }, "\u041D\u0430\u0439\u0442\u0438 \u0434\u0440\u0443\u0437\u0435\u0439") :
                        h("button", { class: "friend-return", onClick: () => switchTo("friends") }, "\u041C\u043E\u0438 \u0434\u0440\u0443\u0437\u044C\u044F")),
                self && list && h("button", { class: "friend-mobile-requests", onClick: () => switchTo("incoming") },
                    "\u0417\u0430\u044F\u0432\u043A\u0438 \u0432 \u0434\u0440\u0443\u0437\u044C\u044F",
                    h(Icon, { name: "chevron" })),
                h("div", { class: "friend-search" },
                    h(Icon, { name: "search" }),
                    h("input", { type: "search", "aria-label": "\u041F\u043E\u0438\u0441\u043A \u0432 \u0441\u043F\u0438\u0441\u043A\u0435", placeholder: "\u0412\u0432\u0435\u0434\u0438\u0442\u0435 \u0437\u0430\u043F\u0440\u043E\u0441", maxLength: 64, value: filter, onInput: e => setFilter(e.currentTarget.value) }),
                    self && list && h("button", { "aria-label": "\u0424\u0438\u043B\u044C\u0442\u0440 \u043F\u043E \u0441\u043F\u0438\u0441\u043A\u0443", title: "\u0424\u0438\u043B\u044C\u0442\u0440 \u043F\u043E \u0441\u043F\u0438\u0441\u043A\u0443", "aria-expanded": filters, class: group ? "filtered" : "", onClick: () => setFilters(v => !v) },
                        h("svg", { viewBox: "0 0 24 24", width: "21", height: "21", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", "aria-hidden": "true" },
                            h("path", { d: "M3 7h10m5 0h3M3 17h3m5 0h10" }),
                            h("circle", { cx: "15.5", cy: "7", r: "2.5" }),
                            h("circle", { cx: "8.5", cy: "17", r: "2.5" })))),
                filters && h("label", { class: "friend-category" },
                    "\u0421\u043F\u0438\u0441\u043E\u043A",
                    h("select", { "aria-label": "\u0421\u043F\u0438\u0441\u043E\u043A", value: group, onChange: e => setGroup(e.currentTarget.value) },
                        h("option", { value: "" }, "\u0412\u0441\u0435 \u0441\u043F\u0438\u0441\u043A\u0438"),
                        groups.map(([key, label]) => h("option", { key: key, value: key }, label)))),
                group && !filters && h("button", { class: "friend-clear", onClick: () => setGroup("") },
                    groups.find(([id]) => id === group)?.[1],
                    " ",
                    h(Icon, { name: "close" })),
                h(FriendsList, { key: `${tab}:${revision}`, userId: target, self: self, tab: tab, filter: filter.trim().replace(/^@/, ""), group: group, onCount: count }))),
        self && h("aside", { class: "friends-sidebar" },
            h("nav", { "aria-label": "\u0420\u0430\u0437\u0434\u0435\u043B\u044B \u0434\u0440\u0443\u0437\u0435\u0439" },
                [["friends", "Мои друзья"], ["incoming", "Заявки в друзья"], ["outgoing", "Исходящие заявки"]].map(([id, label]) => h("button", { key: id, "aria-pressed": id === "friends" ? list : tab === id, onClick: () => switchTo(id) }, label)),
                h("button", { onClick: findPeople }, "\u041F\u043E\u0438\u0441\u043A \u0434\u0440\u0443\u0437\u0435\u0439")),
            h(FriendSuggestions, { key: revision })));
}
function RequestPreview({ userId, open, accepted }) {
    const [rows, setRows] = useState([]);
    const [busy, setBusy] = useState(false), [error, setError] = useState(null);
    useEffect(() => {
        const c = new AbortController();
        get("/friends/requests?direction=incoming&limit=2", c.signal)
            .then(r => { if (!c.signal.aborted)
            setRows(r.items ?? []); })
            .catch(() => { });
        return () => c.abort();
    }, [userId]);
    async function act(id, accept) {
        if (busy)
            return;
        setBusy(true);
        setError(null);
        try {
            await post(`/users/${id}/friend` + (accept ? "" : "/reject"));
            setRows(old => old.filter(r => r.id !== id));
            if (accept) {
                celebrate("friends");
                accepted();
            }
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    if (!rows.length)
        return null;
    return h("section", { class: "friend-inbox" },
        h("h2", null, "\u0417\u0430\u044F\u0432\u043A\u0438 \u0432 \u0434\u0440\u0443\u0437\u044C\u044F"),
        h(ErrorLine, { error: error }),
        rows.map(u => h("article", { key: u.id, class: "friend-request" },
            h("a", { href: `/u/${u.username}` },
                h(Avatar, { user: u, size: 62 }),
                h("strong", null, fullName(u))),
            h("div", null,
                h("button", { class: "primary", disabled: busy, onClick: () => void act(u.id, true) }, "\u041F\u0440\u0438\u043D\u044F\u0442\u044C \u0437\u0430\u044F\u0432\u043A\u0443"),
                h("button", { class: "link", disabled: busy, onClick: () => void act(u.id, false) }, "\u041E\u0442\u043A\u043B\u043E\u043D\u0438\u0442\u044C \u0437\u0430\u044F\u0432\u043A\u0443")))),
        h("button", { class: "all-requests", onClick: open },
            "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0432\u0441\u0435 \u0437\u0430\u044F\u0432\u043A\u0438 ",
            h(Icon, { name: "chevron" })));
}
function FriendsList({ userId, self, tab, filter, group, onCount }) {
    const [items, setItems] = useState([]), [next, setNext] = useState(null), [loading, setLoading] = useState(true), [busy, setBusy] = useState(null), [error, setError] = useState(null);
    const alive = useRef(true), pending = useRef(false);
    const [online, setOnline] = useState(null), [categories, setCategories] = useState([]);
    const isFriends = tab === "friends" || tab === "online";
    const endpoint = isFriends ? `/users/${userId}/friends?` : `/friends/requests?direction=${tab}&`;
    async function load(after = 0) { if (pending.current)
        return; pending.current = true; setLoading(true); setError(null); try {
        let cursor = after;
        const all = [], seen = new Set();
        do {
            const data = await get(`${endpoint}limit=100&after=${cursor}`);
            if (!alive.current)
                return;
            all.push(...(data.items || []));
            cursor = data.next_cursor ?? 0;
            if (cursor && seen.has(cursor))
                throw Error("Повтор страницы друзей. Повторите загрузку.");
            seen.add(cursor);
            if (all.length > 10000)
                throw Error("Слишком большой список для этого экрана.");
        } while (cursor);
        setItems(all);
        setNext(null);
        if (self && isFriends) {
            const c = await get("/friends/categories");
            if (alive.current)
                setCategories(c.items);
        }
    }
    catch (e) {
        if (alive.current)
            setError(e);
    }
    finally {
        pending.current = false;
        if (alive.current)
            setLoading(false);
    } }
    useEffect(() => { void load(); return () => { alive.current = false; }; }, []);
    useEffect(() => { if (!loading)
        onCount(isFriends ? "friends" : tab, items.length); }, [items, loading]);
    useEffect(() => { if (!isFriends)
        return; let stop = false; setOnline(null); async function refresh() { if (document.hidden)
        return; try {
        const result = new Set();
        for (let n = 0; n < items.length; n += 100) {
            const p = await post("/presence", { ids: items.slice(n, n + 100).map(u => u.id) });
            if (stop)
                return;
            p.items.filter(x => x.online === true).forEach(x => result.add(x.user_id));
        }
        if (!stop) {
            setOnline(result);
            onCount("online", result.size);
        }
    }
    catch (e) {
        if (!stop)
            setError(e);
    } } void refresh(); const timer = setInterval(() => void refresh(), 30000); return () => { stop = true; clearInterval(timer); }; }, [items]);
    async function act(id, action) { if (busy !== null)
        return; if (action === "remove" && !confirm("Удалить этого человека из друзей?"))
        return; setBusy(id); setError(null); try {
        if (action === "accept") {
            await post(`/users/${id}/friend`);
            celebrate("friends");
        }
        else if (action === "reject")
            await post(`/users/${id}/friend/reject`);
        else
            await del(`/users/${id}/friend`);
        if (alive.current)
            setItems(old => old.filter(u => u.id !== id));
    }
    catch (e) {
        if (alive.current)
            setError(e);
    }
    finally {
        if (alive.current)
            setBusy(null);
    } }
    async function category(id, key, checked) { if (busy !== null)
        return; setBusy(id); setError(null); const old = categories.find(x => x.id === id)?.categories || []; try {
        const r = await put(`/friends/${id}/categories`, { categories: checked ? [...old, key] : old.filter(x => x !== key) });
        if (alive.current)
            setCategories(all => [...all.filter(x => x.id !== id), { id, categories: r.categories }]);
    }
    catch (e) {
        if (alive.current)
            setError(e);
    }
    finally {
        if (alive.current)
            setBusy(null);
    } }
    const visible = items.filter(u => (tab !== "online" || online?.has(u.id)) && (!filter || `${fullName(u)} ${u.username}`.toLowerCase().includes(filter.toLowerCase())) && (!group || categories.find(x => x.id === u.id)?.categories.includes(group)));
    return h("div", null,
        h(ErrorLine, { error: error }),
        !loading && !items.length && !error && h(Empty, null, tab === "friends" ? "Пока нет друзей. Найдите знакомых через поиск или загляните во входящие заявки." : "Здесь пока нет заявок."),
        !loading && items.length > 0 && visible.length === 0 && h(Empty, null, tab === "online" ? online === null ? "Проверяем статусы…" : "Никто не показывает статус «Онлайн»." : "В этом списке нет совпадений."),
        h("div", { class: "friends-rows" }, visible.map(u => h("article", { class: "person-card", key: u.id },
            h("a", { href: `/u/${u.username}`, class: "person-identity" },
                h("span", { class: "friend-avatar" },
                    h(Avatar, { user: u, size: 76 }),
                    online?.has(u.id) && h("span", { class: "friend-online", "aria-label": "\u041E\u043D\u043B\u0430\u0439\u043D" })),
                h("span", null,
                    h("strong", null, fullName(u)),
                    !/^id_[0-9a-f]{20,}$/i.test(u.username) && h("small", { title: "@" + u.username },
                        "@",
                        u.username))),
            h("div", { class: isFriends ? "person-actions direct-actions" : "person-actions" }, isFriends ? h(Fragment, null,
                h("a", { class: "ghost-link friend-message", href: `/im/u/${u.id}`, title: "\u041D\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435", "aria-label": `Написать сообщение · ${fullName(u)}` },
                    h(Icon, { name: "message" }),
                    h("span", null, "\u041D\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435")),
                h("button", { class: "ghost friend-call", title: "\u041F\u043E\u0437\u0432\u043E\u043D\u0438\u0442\u044C", "aria-label": `Позвонить · ${fullName(u)}`, onClick: () => startCall(u) },
                    h(Icon, { name: "phone" }),
                    h("span", null, "\u041F\u043E\u0437\u0432\u043E\u043D\u0438\u0442\u044C"))) : tab === "incoming" ? h(Fragment, null,
                h("button", { class: "primary", disabled: busy !== null, onClick: () => void act(u.id, "accept") }, "\u041F\u0440\u0438\u043D\u044F\u0442\u044C"),
                h("button", { class: "ghost", disabled: busy !== null, onClick: () => void act(u.id, "reject") }, "\u041E\u0442\u043A\u043B\u043E\u043D\u0438\u0442\u044C")) : h("button", { class: "ghost", disabled: busy !== null, onClick: () => void act(u.id, "cancel") }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u0437\u0430\u044F\u0432\u043A\u0443")),
            self && isFriends && h(FriendMenu, { user: u, categories: categories.find(x => x.id === u.id)?.categories || [], busy: busy !== null, remove: () => void act(u.id, "remove"), setCategory: (key, v) => void category(u.id, key, v) })))),
        loading && h(Loading, null),
        !loading && (next !== null || error) && h("button", { class: "ghost", onClick: () => void load(next ?? 0) }, error ? "Повторить" : "Показать ещё"));
}
function FriendMenu({ user, categories, busy, remove, setCategory }) {
    const ref = useRef(null);
    useEffect(() => { const outside = (e) => { if (ref.current && !ref.current.contains(e.target))
        ref.current.open = false; }; const esc = (e) => { if (e.key === "Escape" && ref.current?.open) {
        ref.current.open = false;
        ref.current.querySelector('summary')?.focus();
    } }; document.addEventListener('pointerdown', outside); document.addEventListener('keydown', esc); return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', esc); }; }, []);
    return h("details", { ref: ref, class: "friend-menu" },
        h("summary", { "aria-label": `Действия: ${fullName(user)}` }, "\u22EF"),
        h("div", null,
            h("a", { href: `/friends?user=${user.id}` }, "\u041F\u043E\u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u0434\u0440\u0443\u0437\u0435\u0439"),
            h("button", { class: "friend-remove", disabled: busy, onClick: remove }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0438\u0437 \u0434\u0440\u0443\u0437\u0435\u0439"),
            h("details", null,
                h("summary", null, "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0441\u043F\u0438\u0441\u043A\u0438"),
                h("p", { class: "muted" }, "\u041C\u0435\u0442\u043A\u0438 \u0432\u0438\u0434\u043D\u044B \u0442\u043E\u043B\u044C\u043A\u043E \u0432\u0430\u043C."),
                groups.map(([key, label]) => h("label", null,
                    h("input", { type: "checkbox", disabled: busy, checked: categories.includes(key), onChange: e => setCategory(key, e.currentTarget.checked) }),
                    label)))));
}
function FriendSuggestions() {
    const [expanded, expand] = useState(false);
    const [items, setItems] = useState(null), [error, setError] = useState(null), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0);
    useEffect(() => { let active = true; get("/friends/suggestions").then(r => { if (active)
        setItems(r.items); }, e => { if (active)
        setError(e); }); return () => { active = false; }; }, [revision]);
    return h("section", null,
        h("h2", null, "\u0412\u043E\u0437\u043C\u043E\u0436\u043D\u044B\u0435 \u0434\u0440\u0443\u0437\u044C\u044F"),
        h(ErrorLine, { error: error }),
        error && h("button", { class: "ghost", onClick: () => { setError(null); setRevision(v => v + 1); } }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C"),
        items === null && !error ? h(Loading, null) : items?.length === 0 ? h("p", { class: "muted" }, "\u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0439 \u043F\u043E \u043E\u0431\u0449\u0438\u043C \u0437\u043D\u0430\u043A\u043E\u043C\u0441\u0442\u0432\u0430\u043C. \u041D\u0430\u0439\u0434\u0438\u0442\u0435 \u0447\u0435\u043B\u043E\u0432\u0435\u043A\u0430 \u043F\u043E \u0438\u043C\u0435\u043D\u0438.") : items?.slice(0, expanded ? items.length : 5).map(u => h("article", { key: u.id },
            h("a", { class: "person-identity", href: `/u/${u.username}` },
                h(Avatar, { user: u, size: 44 }),
                h("span", null,
                    h("strong", null, fullName(u)),
                    h("small", null,
                        "\u041E\u0431\u0449\u0438\u0445 \u0434\u0440\u0443\u0437\u0435\u0439: ",
                        u.mutual_count))),
            h("button", { class: "add-person", title: "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0432 \u0434\u0440\u0443\u0437\u044C\u044F", "aria-label": `Добавить в друзья · ${fullName(u)}`, disabled: busy, onClick: async () => { if (busy)
                    return; setBusy(true); setError(null); try {
                    await post(`/users/${u.id}/friend`);
                    celebrate("friends");
                    setItems(old => old?.filter(x => x.id !== u.id) || []);
                }
                catch (e) {
                    setError(e);
                }
                finally {
                    setBusy(false);
                } } },
                h(Icon, { name: "plus" })))),
        items && items.length > 5 && h("button", { class: "ghost all-suggestions", onClick: () => expand(!expanded) }, expanded ? "Свернуть" : "Показать всех"));
}

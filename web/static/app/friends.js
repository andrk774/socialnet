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
    const target = Number(query("user")) || userId, self = target === userId;
    const [tab, setTab] = useState("friends"), [find, setFind] = useState(""), [counts, setCounts] = useState({}), [filter, setFilter] = useState(""), [group, setGroup] = useState("");
    return h("section", { class: "people-page" },
        h("header", { class: "hub-heading" },
            h("div", null,
                h("span", { class: "eyebrow" }, "\u0412\u0410\u0428 \u041A\u0420\u0423\u0413"),
                h("h1", null, "\u0414\u0440\u0443\u0437\u044C\u044F"),
                h("p", { class: "muted" }, "\u041B\u044E\u0434\u0438, \u0441 \u043A\u043E\u0442\u043E\u0440\u044B\u043C\u0438 \u0445\u043E\u0447\u0435\u0442\u0441\u044F \u043E\u0441\u0442\u0430\u0432\u0430\u0442\u044C\u0441\u044F \u043D\u0430 \u0441\u0432\u044F\u0437\u0438")),
            h(Icon, { name: "people" })),
        h("nav", { class: "hub-tabs", "aria-label": "\u0414\u0440\u0443\u0437\u044C\u044F \u0438 \u0437\u0430\u044F\u0432\u043A\u0438" }, [["friends", "Все друзья"], ["online", "Онлайн"], ...(self ? [["incoming", "Входящие"], ["outgoing", "Исходящие"]] : [])].map(([id, label]) => h("button", { class: tab === id ? "active" : "", "aria-pressed": tab === id, onClick: () => { setTab(id); setFilter(""); setGroup(""); } },
            label,
            counts[id] !== undefined && h("span", null,
                " \u00B7 ",
                counts[id])))),
        h("form", { class: "hub-search", onSubmit: e => { e.preventDefault(); if (find.trim().length >= 2)
                navigate(`/search?q=${encodeURIComponent(find.trim())}&type=users`); } },
            h(Icon, { name: "search" }),
            h("input", { "aria-label": "\u041F\u043E\u0438\u0441\u043A \u043B\u044E\u0434\u0435\u0439", value: find, onInput: e => setFind(e.currentTarget.value), placeholder: "\u041D\u0430\u0439\u0442\u0438 \u0447\u0435\u043B\u043E\u0432\u0435\u043A\u0430 \u0432 SocialNet", minLength: 2, maxLength: 64 }),
            h("button", { class: "primary", disabled: find.trim().length < 2 }, "\u041D\u0430\u0439\u0442\u0438")),
        h("div", { class: "friends-layout" },
            h("div", null,
                h("div", { class: "friends-filter" },
                    h("label", null,
                        "\u041F\u043E\u0438\u0441\u043A \u0432 \u0441\u043F\u0438\u0441\u043A\u0435",
                        h("input", { value: filter, placeholder: "\u0418\u043C\u044F \u0438\u043B\u0438 \u0438\u043C\u044F \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B", onInput: e => setFilter(e.currentTarget.value) })),
                    self && ["friends", "online"].includes(tab) && h("label", null,
                        "\u0421\u043F\u0438\u0441\u043E\u043A",
                        h("select", { value: group, onChange: e => setGroup(e.currentTarget.value) },
                            h("option", { value: "" }, "\u0412\u0441\u0435 \u0441\u043F\u0438\u0441\u043A\u0438"),
                            groups.map(([key, label]) => h("option", { value: key }, label))))),
                h(FriendsList, { key: `${target}:${tab}`, userId: target, self: self, tab: tab, filter: filter, group: group, onCount: (name, n) => setCounts(old => old[name] === n ? old : { ...old, [name]: n }) })),
            h("aside", { class: "friends-sidebar" },
                h("nav", { "aria-label": "\u0420\u0430\u0437\u0434\u0435\u043B\u044B \u0434\u0440\u0443\u0437\u0435\u0439" },
                    [["friends", "Мои друзья"], ["incoming", "Заявки в друзья"], ["outgoing", "Исходящие заявки"]].filter(([key]) => self || key === "friends").map(([key, label]) => h("button", { "aria-pressed": tab === key, onClick: () => { setTab(key); setFilter(""); setGroup(""); } }, label)),
                    h("button", { onClick: () => document.querySelector('[aria-label="Поиск людей"]')?.focus() }, "\u041D\u0430\u0439\u0442\u0438 \u0434\u0440\u0443\u0437\u0435\u0439")),
                self && h(FriendSuggestions, null))));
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
                    h(Avatar, { user: u, size: 72 }),
                    online?.has(u.id) && h("span", { class: "friend-online", "aria-label": "\u041E\u043D\u043B\u0430\u0439\u043D" })),
                h("span", null,
                    h("strong", null, fullName(u)),
                    h("small", null,
                        "@",
                        u.username))),
            h("div", { class: "person-actions" }, isFriends ? h(Fragment, null,
                h("a", { class: "ghost-link", href: `/im/u/${u.id}` }, "\u041D\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435"),
                h("button", { class: "ghost", onClick: () => startCall(u) }, "\u041F\u043E\u0437\u0432\u043E\u043D\u0438\u0442\u044C")) : tab === "incoming" ? h(Fragment, null,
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
    const [items, setItems] = useState(null), [error, setError] = useState(null), [busy, setBusy] = useState(false), [revision, setRevision] = useState(0);
    useEffect(() => { let active = true; get("/friends/suggestions").then(r => { if (active)
        setItems(r.items); }, e => { if (active)
        setError(e); }); return () => { active = false; }; }, [revision]);
    return h("section", null,
        h("h2", null, "\u0412\u043E\u0437\u043C\u043E\u0436\u043D\u044B\u0435 \u0434\u0440\u0443\u0437\u044C\u044F"),
        h(ErrorLine, { error: error }),
        error && h("button", { class: "ghost", onClick: () => { setError(null); setRevision(v => v + 1); } }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C"),
        items === null && !error ? h(Loading, null) : items?.length === 0 ? h("p", { class: "muted" }, "\u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0439 \u043F\u043E \u043E\u0431\u0449\u0438\u043C \u0437\u043D\u0430\u043A\u043E\u043C\u0441\u0442\u0432\u0430\u043C. \u041D\u0430\u0439\u0434\u0438\u0442\u0435 \u0447\u0435\u043B\u043E\u0432\u0435\u043A\u0430 \u043F\u043E \u0438\u043C\u0435\u043D\u0438.") : items?.slice(0, 5).map(u => h("article", { key: u.id },
            h("a", { class: "person-identity", href: `/u/${u.username}` },
                h(Avatar, { user: u, size: 44 }),
                h("strong", null, fullName(u))),
            h("small", null,
                "\u041E\u0431\u0449\u0438\u0445 \u0434\u0440\u0443\u0437\u0435\u0439: ",
                u.mutual_count),
            h("button", { class: "ghost", disabled: busy, onClick: async () => { if (busy)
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
                } } }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C"))));
}

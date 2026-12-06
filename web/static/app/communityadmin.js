import { h, Fragment } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post, put, patch, del, fullName, ApiError } from "./api.js";
import { Avatar, ErrorLine, Loading, useLoad } from "./ui.js";
import { CommunityAppearance } from "./communityappearance.js";
import { CommunitySections } from "./communitysections.js";
import { CommunityApps } from "./appdirectory.js";
const roles = { owner: "Владелец", admin: "Администратор", moderator: "Модератор", editor: "Редактор", member: "Участник", visitor: "Посетитель" };
const tabs = [["settings", "Настройки"], ["sections", "Разделы"], ["members", "Подписчики"], ["leaders", "Руководители"], ["requests", "Заявки на вступление"], ["invitations", "Приглашения"], ["bans", "Чёрный список"], ["messages", "Сообщения"], ["bot", "Настройки для бота"], ["apps", "Приложения"], ["api", "Работа с API"], ["audit", "Журнал действий"]];
const events = { message_new: "Входящие сообщения", wall_post_new: "Новые записи", wall_reply_new: "Комментарии к записям", group_join: "Вступление в сообщество", group_leave: "Выход из сообщества" };
export function CommunityAdmin({ slug }) {
    const c = useLoad(() => get(`/communities/by-slug/${encodeURIComponent(slug)}`), [slug]);
    const initial = new URLSearchParams(location.search).get("tab") ?? "settings";
    const [tab, setTab] = useState(tabs.some(x => x[0] === initial) ? initial : "settings");
    if (c.error)
        return h(ErrorLine, { error: c.error });
    if (!c.data)
        return h(Loading, null);
    const com = c.data;
    if (!["owner", "admin"].includes(com.my_role))
        return h("section", { class: "cm-card" },
            h("h1", null, "\u0423\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u043E\u043C"),
            h("p", null, "\u042D\u0442\u043E\u0442 \u0440\u0430\u0437\u0434\u0435\u043B \u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D \u0432\u043B\u0430\u0434\u0435\u043B\u044C\u0446\u0443 \u0438 \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440\u0430\u043C."),
            h("a", { href: `/c/${slug}` }, "\u0412\u0435\u0440\u043D\u0443\u0442\u044C\u0441\u044F \u043A \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0435"));
    function select(t) { setTab(t); history.replaceState(null, "", `?tab=${t}`); }
    return h("div", { class: "community-admin" },
        h("main", { class: "cm-main", key: tab }, tab === "settings" ? h(General, { c: com, reload: c.reload }) : tab === "sections" ? h("section", { class: "cm-card" },
            h("h1", null, "\u0420\u0430\u0437\u0434\u0435\u043B\u044B \u0438 \u043F\u0440\u0430\u0432\u0430 \u0434\u043E\u0441\u0442\u0443\u043F\u0430"),
            h(CommunitySections, { id: com.id, role: com.my_role })) : tab === "apps" ? h("section", { class: "cm-card" },
            h(CommunityApps, { id: com.id })) : ["members", "leaders", "requests", "invitations", "bans"].includes(tab) ? h(People, { c: com, tab: tab }) : tab === "audit" ? h(Audit, { id: com.id }) : tab === "api" ? h(Integrations, { id: com.id }) : h(MessageSettings, { id: com.id, bot: tab === "bot" })),
        h("aside", { class: "cm-sidebar" },
            h("div", { class: "cm-card" },
                h("div", { class: "cm-identity" },
                    h("span", { class: "community-avatar" }, com.name.slice(0, 1)),
                    h("div", null,
                        h("strong", null, com.name),
                        h("a", { href: `/c/${slug}` }, "\u0432\u0435\u0440\u043D\u0443\u0442\u044C\u0441\u044F \u043A \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0435"))),
                h("nav", { "aria-label": "\u0423\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u043E\u043C" }, tabs.map(([id, title]) => h("button", { "aria-current": tab === id ? "page" : undefined, class: tab === id ? "selected" : "", onClick: () => select(id) }, title))))));
}
function General({ c, reload }) {
    const [name, setName] = useState(c.name), [description, setDescription] = useState(c.description), [visibility, setVisibility] = useState(c.visibility), [error, setError] = useState(null), [saved, setSaved] = useState(false), [busy, setBusy] = useState(false);
    return h("section", { class: "cm-card" },
        h("h1", null, "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438"),
        h(CommunityAppearance, { id: c.id, avatar: c.avatar_url, cover: c.cover_url, reload: reload }),
        h("form", { class: "cm-form", onSubmit: async (e) => { e.preventDefault(); setBusy(true); setSaved(false); try {
                await patch(`/communities/${c.id}`, { name, description, ...(c.my_role === "owner" ? { visibility } : {}) });
                setSaved(true);
                reload();
            }
            catch (e) {
                setError(e);
            }
            finally {
                setBusy(false);
            } } },
            h("label", null,
                "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435",
                h("input", { required: true, maxLength: 100, value: name, onInput: e => setName(e.currentTarget.value) })),
            h("label", null,
                "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435",
                h("textarea", { maxLength: 2000, value: description, onInput: e => setDescription(e.currentTarget.value) })),
            h("label", null,
                "\u0422\u0438\u043F \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430",
                h("select", { disabled: c.my_role !== "owner", value: visibility, onChange: e => setVisibility(e.currentTarget.value) },
                    h("option", { value: "open" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u043E\u0435"),
                    h("option", { value: "closed" }, "\u0417\u0430\u043A\u0440\u044B\u0442\u043E\u0435"))),
            h(ErrorLine, { error: error }),
            h("footer", null,
                h("button", { class: "primary", disabled: busy }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C"),
                saved && h("span", { role: "status" }, "\u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u044B"))));
}
function People({ c, tab }) {
    const [after, setAfter] = useState(0), [q, setQ] = useState(""), [username, setUsername] = useState(""), [reason, setReason] = useState(""), [error, setError] = useState(null), [busy, setBusy] = useState(false);
    const endpoint = tab === "leaders" ? "members" : tab;
    const list = useLoad(() => get(`/communities/${c.id}/${endpoint}?limit=50&after=${after}`), [c.id, endpoint, after]);
    async function run(fn) { if (busy)
        return; setBusy(true); setError(null); try {
        await fn();
        list.reload();
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    const items = list.data?.items.filter(u => (tab !== "leaders" || u.role !== "member") && (`${fullName(u)} ${u.username}`.toLowerCase().includes(q.toLowerCase()))) ?? [];
    return h("section", { class: "cm-card" },
        h("h1", null, tabs.find(t => t[0] === tab)?.[1]),
        (tab === "invitations" || tab === "bans") && h("form", { class: "cm-add", onSubmit: e => { e.preventDefault(); void run(async () => { await post(`/communities/${c.id}/${tab}`, { username, reason }); setUsername(""); setReason(""); }); } },
            h("label", null,
                "\u0418\u043C\u044F \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F",
                h("input", { required: true, placeholder: "username", value: username, onInput: e => setUsername(e.currentTarget.value) })),
            tab === "bans" && h("label", null,
                "\u041F\u0440\u0438\u0447\u0438\u043D\u0430",
                h("input", { maxLength: 500, value: reason, onInput: e => setReason(e.currentTarget.value) })),
            h("button", { class: "primary", disabled: busy }, tab === "bans" ? "Заблокировать" : "Пригласить")),
        h("label", { class: "cm-search" },
            "\u041F\u043E\u0438\u0441\u043A \u043D\u0430 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0435",
            h("input", { type: "search", placeholder: "\u041F\u043E\u0438\u0441\u043A \u043F\u043E \u0438\u043C\u0435\u043D\u0438", value: q, onInput: e => setQ(e.currentTarget.value) })),
        h(ErrorLine, { error: error ?? list.error }),
        !list.data && !list.error ? h(Loading, null) : !items.length ? h("p", { class: "cm-empty" }, "\u0417\u0434\u0435\u0441\u044C \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u0435\u0439.") : items.map(u => h("article", { class: "cm-person", key: u.id },
            h(Avatar, { user: u, size: 52 }),
            h("div", { class: "cm-person-body" },
                h("a", { href: `/u/${u.username}` }, fullName(u)),
                h("span", { class: "muted" }, roles[u.role] ?? `@${u.username}`),
                h("div", { class: "cm-actions" }, tab === "requests" ? h(Fragment, null,
                    h("button", { disabled: busy, onClick: () => run(() => post(`/communities/${c.id}/requests/${u.id}/approve`)) }, "\u041F\u0440\u0438\u043D\u044F\u0442\u044C"),
                    h("button", { disabled: busy, onClick: () => run(() => post(`/communities/${c.id}/requests/${u.id}/reject`)) }, "\u041E\u0442\u043A\u043B\u043E\u043D\u0438\u0442\u044C")) : tab === "invitations" || tab === "bans" ? h("button", { disabled: busy, onClick: () => run(() => post(`/communities/${c.id}/${tab}`, { username: u.username, remove: true })) }, tab === "bans" ? "Разблокировать" : "Отозвать приглашение") : h(Fragment, null,
                    h("a", { href: `/im/u/${u.id}` }, "\u041D\u0430\u043F\u0438\u0441\u0430\u0442\u044C"),
                    u.role !== "owner" && (c.my_role === "owner" || u.role !== "admin") && h("details", { class: "cm-popover" },
                        h("summary", null, "\u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0440\u043E\u043B\u044C \u00B7\u00B7\u00B7"),
                        h("div", null,
                            Object.entries(roles).filter(([r]) => !["owner", "visitor"].includes(r) && (r !== "admin" || c.my_role === "owner")).map(([r, label]) => h("button", { disabled: busy, onClick: () => run(() => put(`/communities/${c.id}/members/${u.id}/role`, { role: r })) },
                                label,
                                r === u.role ? " ✓" : "")),
                            h("hr", null),
                            h("button", { disabled: busy, onClick: () => { if (confirm(`Удалить ${fullName(u)} из сообщества?`))
                                    void run(() => del(`/communities/${c.id}/members/${u.id}`)); } }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0438\u0437 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430"),
                            h("button", { disabled: busy, onClick: () => { if (confirm(`Заблокировать ${fullName(u)}?`))
                                    void run(() => post(`/communities/${c.id}/bans`, { username: u.username })); } }, "\u0412 \u0447\u0451\u0440\u043D\u044B\u0439 \u0441\u043F\u0438\u0441\u043E\u043A")))))))),
        h("footer", null,
            h("button", { disabled: !after, onClick: () => setAfter(0) }, "\u0412 \u043D\u0430\u0447\u0430\u043B\u043E"),
            h("button", { disabled: !list.data?.items.length || list.data.items.length < 50, onClick: () => setAfter(list.data.items.at(-1).id) }, "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0430\u044F \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0430")));
}
function MessageSettings({ id, bot }) {
    const load = useLoad(() => get(`/communities/${id}/management`), [id]);
    return h("section", { class: "cm-card" },
        h("h1", null, bot ? "Настройки для бота" : "Сообщения"),
        h(ErrorLine, { error: load.error }),
        load.data ? h(SettingsForm, { key: JSON.stringify(load.data), id: id, initial: load.data, mode: bot ? "bot" : "messages" }) : !load.error && h(Loading, null));
}
function SettingsForm({ id, initial, mode }) {
    const [v, setV] = useState(initial), [error, setError] = useState(null), [saved, setSaved] = useState(false), [busy, setBusy] = useState(false);
    return h("form", { class: "cm-form", onSubmit: async (e) => { e.preventDefault(); setBusy(true); setSaved(false); try {
            await put(`/communities/${id}/management`, v);
            setSaved(true);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        } } },
        mode === "messages" ? h(Fragment, null,
            h("label", { class: "cm-toggle" },
                "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430",
                h("input", { type: "checkbox", role: "switch", checked: v.messages_enabled, onChange: e => setV({ ...v, messages_enabled: e.currentTarget.checked }) })),
            h("p", { class: "muted" }, "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u043F\u043E\u0441\u0442\u0443\u043F\u0430\u044E\u0442 \u0431\u043E\u0442\u0443 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430. \u0414\u043B\u044F \u0440\u0430\u0431\u043E\u0442\u044B \u0441\u043E\u0437\u0434\u0430\u0439\u0442\u0435 \u043A\u043B\u044E\u0447 \u0432 \u0440\u0430\u0437\u0434\u0435\u043B\u0435 \u00AB\u0420\u0430\u0431\u043E\u0442\u0430 \u0441 API\u00BB.")) : mode === "bot" ? h(Fragment, null,
            h("label", { class: "cm-toggle" },
                "\u0412\u043E\u0437\u043C\u043E\u0436\u043D\u043E\u0441\u0442\u0438 \u0431\u043E\u0442\u0430",
                h("input", { type: "checkbox", role: "switch", checked: v.bot_enabled, onChange: e => setV({ ...v, bot_enabled: e.currentTarget.checked }) })),
            h("p", { class: "muted" }, "\u041E\u0442\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435 \u0437\u0430\u043F\u0440\u0435\u0449\u0430\u0435\u0442 \u043E\u0431\u043C\u0435\u043D \u043B\u0438\u0447\u043D\u044B\u043C\u0438 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F\u043C\u0438 \u0441 \u0431\u043E\u0442\u043E\u043C.")) : h(Fragment, null,
            h("label", { class: "cm-toggle" },
                "Long Poll API",
                h("input", { type: "checkbox", role: "switch", checked: v.longpoll_enabled, onChange: e => setV({ ...v, longpoll_enabled: e.currentTarget.checked }) })),
            h(EventChoices, { value: v.events, change: events => setV({ ...v, events }) }),
            h("p", null,
                "\u041F\u043E\u043B\u0443\u0447\u0435\u043D\u0438\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u0439 \u0441 \u0430\u0432\u0442\u043E\u0440\u0438\u0437\u0430\u0446\u0438\u0435\u0439 \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440\u0430: ",
                h("code", null,
                    "GET /api/v1/communities/",
                    id,
                    "/longpoll?after=0&wait=20")),
            h("p", { class: "muted" }, "\u041F\u0435\u0440\u0435\u0434\u0430\u0432\u0430\u0439\u0442\u0435 cursor \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0435\u043C\u0443 \u0437\u0430\u043F\u0440\u043E\u0441\u0443 \u043A\u0430\u043A after. \u0414\u043E 100 \u0441\u043E\u0431\u044B\u0442\u0438\u0439 \u0437\u0430 \u043E\u0442\u0432\u0435\u0442, \u043E\u0436\u0438\u0434\u0430\u043D\u0438\u0435 \u0434\u043E 20 \u0441\u0435\u043A\u0443\u043D\u0434, \u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0435 7 \u0434\u043D\u0435\u0439. \u042D\u0442\u043E API socialnet.")),
        h(ErrorLine, { error: error }),
        h("footer", null,
            h("button", { class: "primary", disabled: busy }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C"),
            saved && h("span", { role: "status" }, "\u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u044B")));
}
function EventChoices({ value, change }) { return h("fieldset", { class: "cm-events" },
    h("legend", null, "\u0422\u0438\u043F\u044B \u0441\u043E\u0431\u044B\u0442\u0438\u0439"),
    Object.entries(events).map(([key, title]) => h("label", null,
        h("input", { type: "checkbox", checked: value.includes(key), onChange: e => change(e.currentTarget.checked ? [...value, key] : value.filter(v => v !== key)) }),
        title))); }
function Integrations({ id }) {
    const [tab, setTab] = useState("tokens");
    const settings = useLoad(() => get(`/communities/${id}/management`), [id]);
    return h("section", { class: "cm-card" },
        h("nav", { class: "cm-tabs", "aria-label": "API \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430" }, [["tokens", "Ключи доступа"], ["callback", "Callback API"], ["longpoll", "Long Poll API"]].map(([k, t]) => h("button", { "aria-pressed": tab === k, onClick: () => setTab(k) }, t))),
        tab === "tokens" ? h(Tokens, { id: id }) : tab === "callback" ? h(Callback, { id: id }) : h(Fragment, null,
            h("h1", null, "Long Poll API"),
            h(ErrorLine, { error: settings.error }),
            settings.data && h(SettingsForm, { id: id, initial: settings.data, mode: "longpoll" })));
}
function Tokens({ id }) {
    const load = useLoad(() => get(`/communities/${id}/bot/tokens`), [id]);
    const [name, setName] = useState(""), [token, setToken] = useState(""), [scopes, setScopes] = useState(["messages"]), [error, setError] = useState(null), [busy, setBusy] = useState(false);
    return h(Fragment, null,
        h("h1", null, "\u041A\u043B\u044E\u0447\u0438 \u0434\u043E\u0441\u0442\u0443\u043F\u0430"),
        h("form", { class: "cm-form", onSubmit: async (e) => { e.preventDefault(); setBusy(true); try {
                const r = await post(`/communities/${id}/bot/tokens`, { name, scopes });
                setToken(r.token);
                load.reload();
            }
            catch (e) {
                setError(e);
            }
            finally {
                setBusy(false);
            } } },
            h("label", null,
                "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u043A\u043B\u044E\u0447\u0430",
                h("input", { required: true, maxLength: 100, value: name, onInput: e => setName(e.currentTarget.value) })),
            h("fieldset", null,
                h("legend", null, "\u041F\u0440\u0430\u0432\u0430 \u0434\u043E\u0441\u0442\u0443\u043F\u0430"),
                ["messages", "wall"].map(s => h("label", null,
                    h("input", { type: "checkbox", checked: scopes.includes(s), onChange: e => setScopes(e.currentTarget.checked ? [...scopes, s] : scopes.filter(x => x !== s)) }),
                    s === "messages" ? "Сообщения" : "Записи"))),
            h("button", { class: "primary", disabled: busy || !scopes.length }, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u043A\u043B\u044E\u0447")),
        token && h("div", { class: "cm-notice" },
            h("p", null, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0435 \u043A\u043B\u044E\u0447: \u043F\u043E\u0432\u0442\u043E\u0440\u043D\u043E \u043E\u043D \u043D\u0435 \u043F\u043E\u043A\u0430\u0437\u044B\u0432\u0430\u0435\u0442\u0441\u044F."),
            h("input", { "aria-label": "\u041D\u043E\u0432\u044B\u0439 \u043A\u043B\u044E\u0447 \u0434\u043E\u0441\u0442\u0443\u043F\u0430", readOnly: true, value: token }),
            h("button", { onClick: () => setToken("") }, "\u0421\u043A\u0440\u044B\u0442\u044C \u043A\u043B\u044E\u0447")),
        h(ErrorLine, { error: error ?? load.error }),
        load.data?.items.map(t => h("div", { class: "cm-person" },
            h("div", { class: "cm-person-body" },
                h("strong", null, t.name),
                h("span", null, t.scopes.join(", "))),
            h("button", { onClick: () => { if (confirm("Отозвать ключ?"))
                    void del(`/communities/${id}/bot/tokens/${t.id}`).then(load.reload, setError); } }, "\u041E\u0442\u043E\u0437\u0432\u0430\u0442\u044C"))),
        load.data?.items.length === 0 && h("p", { class: "cm-empty" }, "\u0417\u0434\u0435\u0441\u044C \u0431\u0443\u0434\u0443\u0442 \u043F\u043E\u043A\u0430\u0437\u0430\u043D\u044B \u0441\u043E\u0437\u0434\u0430\u043D\u043D\u044B\u0435 \u043A\u043B\u044E\u0447\u0438."));
}
function Callback({ id }) {
    const load = useLoad(() => get(`/communities/${id}/callback`).catch(e => { if (e instanceof ApiError && e.status === 404)
        return null; throw e; }), [id]);
    return h(Fragment, null,
        h("h1", null, "Callback API"),
        h(ErrorLine, { error: load.error }),
        load.data === undefined ? !load.error && h(Loading, null) : h(CallbackForm, { key: JSON.stringify(load.data), id: id, data: load.data, reload: load.reload }));
}
function CallbackForm({ id, data, reload }) {
    const [url, setURL] = useState(data?.server.url ?? ""), [secret, setSecret] = useState(""), [selected, setSelected] = useState(data?.server.events ?? ["message_new"]), [error, setError] = useState(null), [result, setResult] = useState(null), [busy, setBusy] = useState(false), [tab, setTab] = useState("settings");
    async function save(e) { e.preventDefault(); setBusy(true); try {
        setResult(await put(`/communities/${id}/callback`, { url, secret, events: selected }));
        setSecret("");
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    return h(Fragment, null,
        h("nav", { class: "cm-tabs" }, [["settings", "Настройки сервера"], ["events", "Типы событий"], ["requests", "Запросы"]].map(([k, t]) => h("button", { "aria-pressed": tab === k, onClick: () => setTab(k) }, t))),
        h(ErrorLine, { error: error }),
        tab === "requests" ? h(Fragment, null,
            data?.recent.map(d => h("p", null,
                d.type,
                " \u00B7 ",
                d.status,
                " ",
                d.last_error)),
            !data?.recent.length && h("p", { class: "cm-empty" }, "\u0417\u0430\u043F\u0440\u043E\u0441\u043E\u0432 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442.")) : h("form", { class: "cm-form", onSubmit: save },
            tab === "settings" ? h(Fragment, null,
                h("label", null,
                    "\u0410\u0434\u0440\u0435\u0441 \u0441\u0435\u0440\u0432\u0435\u0440\u0430",
                    h("input", { type: "url", pattern: "https://.*", required: true, value: url, onInput: e => setURL(e.currentTarget.value), placeholder: "https://example.com/callback" })),
                h("label", null,
                    "\u041D\u043E\u0432\u044B\u0439 \u0441\u0435\u043A\u0440\u0435\u0442\u043D\u044B\u0439 \u043A\u043B\u044E\u0447",
                    h("input", { type: "password", autoComplete: "new-password", value: secret, onInput: e => setSecret(e.currentTarget.value) })),
                h("p", { class: "muted" }, "\u041F\u0440\u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0438 \u043A\u043E\u043D\u0444\u0438\u0433\u0443\u0440\u0430\u0446\u0438\u0438 \u043D\u0443\u0436\u043D\u043E \u043F\u043E\u0432\u0442\u043E\u0440\u043D\u043E\u0435 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u0435. \u0415\u0441\u043B\u0438 \u0441\u0435\u043A\u0440\u0435\u0442 \u043D\u0435 \u0443\u043A\u0430\u0437\u0430\u043D, \u0431\u0443\u0434\u0435\u0442 \u0441\u043E\u0437\u0434\u0430\u043D \u043D\u043E\u0432\u044B\u0439."),
                h("p", null,
                    "\u0421\u0442\u0430\u0442\u0443\u0441: ",
                    result ? "Ожидает подтверждения" : data?.server.status ?? "Не настроен")) : h(EventChoices, { value: selected, change: setSelected }),
            h("footer", null,
                h("button", { class: "primary", disabled: busy }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0441\u0435\u0440\u0432\u0435\u0440"))),
        (result || data) && h("div", { class: "cm-notice" },
            h("p", null, "\u041E\u0442\u0432\u0435\u0442 \u0441\u0435\u0440\u0432\u0435\u0440\u0430 \u043D\u0430 \u0441\u043E\u0431\u044B\u0442\u0438\u0435 confirmation \u0434\u043E\u043B\u0436\u0435\u043D \u0441\u043E\u0434\u0435\u0440\u0436\u0430\u0442\u044C \u0441\u0442\u0440\u043E\u043A\u0443:"),
            h("code", null, result?.confirmation_code ?? data?.confirmation_code),
            result?.secret && h("label", null,
                "\u041D\u043E\u0432\u044B\u0439 \u0441\u0435\u043A\u0440\u0435\u0442",
                h("input", { readOnly: true, value: result.secret })),
            h("p", null,
                h("button", { disabled: busy, onClick: async () => { setBusy(true); try {
                        await post(`/communities/${id}/callback/confirm`);
                        reload();
                    }
                    catch (e) {
                        setError(e);
                    }
                    finally {
                        setBusy(false);
                    } } }, "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C"))),
        data && h("button", { onClick: () => { if (confirm("Удалить Callback-сервер?"))
                void del(`/communities/${id}/callback`).then(reload, setError); } }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0441\u0435\u0440\u0432\u0435\u0440"));
}
function Audit({ id }) {
    const [role, setRole] = useState(""), [action, setAction] = useState(""), [days, setDays] = useState("0"), [before, setBefore] = useState(0);
    const list = useLoad(() => get(`/communities/${id}/audit?role=${role}&action=${encodeURIComponent(action)}&days=${days}&before=${before}`), [id, role, action, days, before]);
    const labels = { management: "Настройки сообщений и API", members: "Участники и роли", bans: "Чёрный список", invitations: "Приглашения", callback: "Callback API", bot: "Ключи бота", sections: "Разделы", apps: "Приложения" };
    return h("section", { class: "cm-card" },
        h("h1", null, "\u0416\u0443\u0440\u043D\u0430\u043B \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0439"),
        h("div", { class: "cm-filters" },
            h("select", { "aria-label": "\u0422\u0438\u043F \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F", value: action, onChange: e => { setAction(e.currentTarget.value); setBefore(0); } },
                h("option", { value: "" }, "\u0412\u0441\u0435 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F"),
                Object.entries(labels).map(([k, t]) => h("option", { value: k }, t))),
            h("select", { "aria-label": "\u0420\u043E\u043B\u044C \u0430\u0432\u0442\u043E\u0440\u0430", value: role, onChange: e => { setRole(e.currentTarget.value); setBefore(0); } },
                h("option", { value: "" }, "\u0412\u0441\u0435 \u0440\u043E\u043B\u0438"),
                Object.entries(roles).map(([k, t]) => h("option", { value: k }, t))),
            h("select", { "aria-label": "\u041F\u0435\u0440\u0438\u043E\u0434 \u0436\u0443\u0440\u043D\u0430\u043B\u0430", value: days, onChange: e => { setDays(e.currentTarget.value); setBefore(0); } },
                h("option", { value: "0" }, "\u0412\u0441\u0451 \u0432\u0440\u0435\u043C\u044F"),
                h("option", { value: "1" }, "\u0417\u0430 \u0441\u0443\u0442\u043A\u0438"),
                h("option", { value: "7" }, "\u0417\u0430 \u043D\u0435\u0434\u0435\u043B\u044E"),
                h("option", { value: "30" }, "\u0417\u0430 \u043C\u0435\u0441\u044F\u0446"))),
        h(ErrorLine, { error: list.error }),
        list.data?.items.map(x => h("article", { class: "cm-log" },
            h("time", null, new Date(x.created_at).toLocaleString()),
            h("strong", null, labels[x.action.split("/")[1]] ?? "Изменение сообщества"),
            h("p", null,
                h("a", { href: `/u/${x.username}` },
                    "@",
                    x.username),
                " \u00B7 ",
                roles[x.role]),
            h("small", null, x.action))),
        list.data?.items.length === 0 && h("p", { class: "cm-empty" }, "\u0417\u0430 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u044B\u0439 \u043F\u0435\u0440\u0438\u043E\u0434 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0439 \u043D\u0435\u0442."),
        h("footer", null,
            h("button", { disabled: !before, onClick: () => setBefore(0) }, "\u041A \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u043C"),
            h("button", { disabled: !list.data || list.data.items.length < 50, onClick: () => setBefore(list.data.items.at(-1).id) }, "\u0420\u0430\u043D\u0435\u0435")));
}

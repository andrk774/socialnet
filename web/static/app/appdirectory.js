import { botDirectory, openBotPanel } from "./botpanel.js";
import { HostedCreate, HostedEditor } from "./hostedapps.js";
import { MiniRuntime } from "./miniruntime.js";
import { AndroidRuntime } from "./androidruntime.js";
import { StoreBrand, StoreFacts, StoreIcon, appColor, storeKinds } from "./storeparts.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post, put, del } from "./api.js";
import { useMe } from "./session.js";
import { ErrorLine, Loading, useLoad, RichText } from "./ui.js";
const kinds = { miniapp: "Мини-приложение", game: "Игра", plugin: "Плагин для сообществ" };
function DirectoryBots() {
    const [filter, setFilter] = useState("");
    const matches = botDirectory.filter(b => (b.name + " " + b.about).toLowerCase().includes(filter.trim().toLowerCase()));
    return h("details", { class: "directory-bots" },
        h("summary", null, "\u0421\u043B\u0443\u0436\u0435\u0431\u043D\u044B\u0435 \u0431\u043E\u0442\u044B Mango"),
        h("input", { type: "search", placeholder: "\u041D\u0430\u0439\u0442\u0438 \u043F\u043E\u043C\u043E\u0449\u043D\u0438\u043A\u0430", "aria-label": "\u041D\u0430\u0439\u0442\u0438 \u043F\u043E\u043C\u043E\u0449\u043D\u0438\u043A\u0430", value: filter, onInput: e => setFilter(e.currentTarget.value) }),
        matches.map(bot => h("button", { key: bot.id, type: "button", onClick: () => openBotPanel("", bot.id) },
            h("strong", null, bot.name),
            h("small", null, bot.about))),
        !matches.length && h("small", null, "\u041D\u0435\u0442 \u0441\u043E\u0432\u043F\u0430\u0434\u0435\u043D\u0438\u0439"),
        h("small", null, "\u041E\u0442\u043A\u0440\u043E\u0435\u0442\u0441\u044F \u043F\u0430\u043D\u0435\u043B\u044C \u043F\u043E\u0440\u0442\u0430\u043B\u0430. \u0414\u043E\u0441\u0442\u0443\u043F \u0437\u0430\u0432\u0438\u0441\u0438\u0442 \u043E\u0442 \u0443\u0447\u0451\u0442\u043D\u043E\u0439 \u0437\u0430\u043F\u0438\u0441\u0438 \u0438 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043A \u0431\u043E\u0442\u043E\u0432."));
}
export function AppDirectory({ onCreate }) {
    const [view, setView] = useState("all"), [kind, setKind] = useState(""), [category, setCategory] = useState(""), [q, setQ] = useState(""), [selected, setSelected] = useState(0), [creating, setCreating] = useState(false), [hostedCreating, setHostedCreating] = useState(false), [name, setName] = useState(""), [newCategory, setNewCategory] = useState("Другое"), [error, setError] = useState(null), [busy, setBusy] = useState(false);
    const categories = useLoad(() => get("/app-directory/categories"), []);
    const list = useLoad(() => get(`/app-directory?view=${view}&kind=${kind}&category=${encodeURIComponent(category)}&q=${encodeURIComponent(q)}`), [view, kind, category, q]);
    function select(v, k = "") { setView(v); setKind(k); setCategory(""); setSelected(0); setCreating(false); setHostedCreating(false); }
    return h("div", { class: "developer-doc-layout" },
        h("aside", { class: "library-panel" },
            h("nav", null,
                [["all", "Все приложения"], ["owned", "Созданные"], ["managed", "В управлении"], ["invitations", "Приглашения"], ["catalog", "Каталог приложений"]].map(([v, title]) => h("button", { class: view === v && !kind ? "active" : "", onClick: () => select(v) }, title)),
                h("button", { onClick: () => select("catalog", "plugin") }, "\u041F\u043B\u0430\u0433\u0438\u043D\u044B \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432")),
            h(DirectoryBots, null),
            h("hr", null),
            h("button", { class: "primary", onClick: () => { setSelected(0); setCreating(false); setHostedCreating(true); } }, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u0441 JavaScript"),
            h("button", { class: "ghost", onClick: onCreate }, "\u041F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0432\u043D\u0435\u0448\u043D\u0438\u0439 \u0441\u0430\u0439\u0442"),
            h("button", { class: "ghost", onClick: () => { setSelected(0); setHostedCreating(false); setCreating(true); } }, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u0431\u0435\u0437 \u043A\u043E\u0434\u0430"),
            h("p", null,
                h("a", { href: "/developers?tab=oauth" }, "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 OAuth \u0438 \u043A\u043B\u044E\u0447\u0438")),
            h("p", { class: "hint" }, "\u0420\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u044B \u0443\u043F\u0440\u0430\u0432\u043B\u044F\u044E\u0442 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u043E\u0439 \u0438 \u0441\u043E\u0434\u0435\u0440\u0436\u0438\u043C\u044B\u043C. \u041A\u043B\u044E\u0447\u0438 \u0438 \u0430\u0434\u0440\u0435\u0441\u0430 \u0432\u043E\u0437\u0432\u0440\u0430\u0442\u0430 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u0442\u043E\u043B\u044C\u043A\u043E \u0432\u043B\u0430\u0434\u0435\u043B\u044C\u0446\u0443.")),
        h("section", { class: "library-panel" },
            h(ErrorLine, { error: error ?? categories.error }),
            hostedCreating ? h(HostedCreate, { onCancel: () => setHostedCreating(false), onCreated: id => { setHostedCreating(false); setSelected(id); list.reload(); } }) : creating ? h("form", { class: "stack", onSubmit: async (e) => { e.preventDefault(); if (busy)
                    return; setBusy(true); try {
                    const a = await post("/app-directory/nocode", { name, category: newCategory });
                    setCreating(false);
                    setSelected(a.id);
                    list.reload();
                }
                catch (e) {
                    setError(e);
                }
                finally {
                    setBusy(false);
                } } },
                h("h1", null, "\u0421\u043E\u0437\u0434\u0430\u043D\u0438\u0435 \u0431\u0435\u0437 \u043A\u043E\u0434\u0430"),
                h("p", null, "\u0421\u0442\u0440\u0430\u043D\u0438\u0446\u0430 \u0441 \u0442\u0435\u043A\u0441\u0442\u043E\u043C \u0438 \u043A\u043D\u043E\u043F\u043A\u0430\u043C\u0438-\u0441\u0441\u044B\u043B\u043A\u0430\u043C\u0438 \u0432\u043D\u0443\u0442\u0440\u0438 socialnet. \u041F\u0440\u043E\u0438\u0437\u0432\u043E\u043B\u044C\u043D\u044B\u0439 HTML \u0438 \u0441\u043A\u0440\u0438\u043F\u0442\u044B \u043D\u0435 \u0432\u044B\u043F\u043E\u043B\u043D\u044F\u044E\u0442\u0441\u044F."),
                h("label", null,
                    "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F",
                    h("input", { required: true, minLength: 3, maxLength: 34, value: name, onInput: e => setName(e.currentTarget.value) })),
                h("label", null,
                    "\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F",
                    h("select", { value: newCategory, onChange: e => setNewCategory(e.currentTarget.value) }, categories.data?.miniapp.map(c => h("option", null, c)))),
                h("button", { disabled: busy }, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0443")) : selected ? h(ListingEditor, { key: selected, id: selected, categories: categories.data ?? {}, onBack: () => { setSelected(0); list.reload(); } }) : h(Fragment, null,
                h("p", null,
                    h("a", { href: "/services" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043C\u0430\u0433\u0430\u0437\u0438\u043D \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0439")),
                h("h1", null, view === "catalog" ? "Каталог приложений" : view === "invitations" ? "Приглашения" : view === "managed" ? "Приложения в управлении" : "Мои приложения"),
                h("div", { class: "stack" },
                    h("label", null,
                        "\u041F\u043E\u0438\u0441\u043A \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0439",
                        h("input", { type: "search", value: q, onInput: e => setQ(e.currentTarget.value) })),
                    h("label", null,
                        "\u0422\u0438\u043F \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F",
                        h("select", { value: kind, onChange: e => { setKind(e.currentTarget.value); setCategory(""); } },
                            h("option", { value: "" }, "\u0412\u0441\u0435 \u0442\u0438\u043F\u044B"),
                            Object.entries(kinds).map(([k, t]) => h("option", { value: k }, t)))),
                    kind && h("label", null,
                        "\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F",
                        h("select", { value: category, onChange: e => setCategory(e.currentTarget.value) },
                            h("option", { value: "" }, "\u0412\u0441\u0435 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u0438"),
                            categories.data?.[kind]?.map(c => h("option", null, c))))),
                h(ErrorLine, { error: list.error }),
                !list.data && !list.error ? h(Loading, null) : list.data?.items.length === 0 ? h("p", { class: "empty" }, "\u0417\u0434\u0435\u0441\u044C \u043F\u043E\u043A\u0430 \u043F\u0443\u0441\u0442\u043E. \u0421\u043E\u0437\u0434\u0430\u0439\u0442\u0435 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u0438\u043B\u0438 \u0438\u0437\u043C\u0435\u043D\u0438\u0442\u0435 \u0444\u0438\u043B\u044C\u0442\u0440\u044B.") : list.data?.items.map(a => h("article", { class: "developer-app", key: a.id },
                    h("h2", null, a.name),
                    h("p", { class: "muted" },
                        kinds[a.kind],
                        " \u00B7 ",
                        a.category,
                        " \u00B7 ",
                        a.published ? "Опубликовано" : "Черновик",
                        a.hosted_code ? " · HTML/CSS/JS" : a.no_code ? " · Без кода" : ""),
                    h("p", null, a.description),
                    view === "invitations" ? h("div", { class: "row" },
                        h("button", { onClick: () => post(`/app-directory/${a.id}/invitation`, { accept: true }).then(list.reload, setError) }, "\u041F\u0440\u0438\u043D\u044F\u0442\u044C \u043F\u0440\u0438\u0433\u043B\u0430\u0448\u0435\u043D\u0438\u0435"),
                        h("button", { onClick: () => post(`/app-directory/${a.id}/invitation`, { accept: false }).then(list.reload, setError) }, "\u041E\u0442\u043A\u043B\u043E\u043D\u0438\u0442\u044C")) : h("div", { class: "row" },
                        view !== "catalog" && h("button", { onClick: () => setSelected(a.id) }, "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C"),
                        a.published && h("a", { href: `/mini-apps/${a.id}` }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435")))))));
}
function ListingEditor({ id, categories, onBack }) {
    const data = useLoad(() => get(`/app-directory/${id}`), [id]);
    if (data.error)
        return h(ErrorLine, { error: data.error });
    if (!data.data)
        return h(Loading, null);
    return h(EditForm, { key: `${id}:${data.data.revision}`, initial: data.data, categories: categories, reload: data.reload, onBack: onBack });
}
function EditForm({ initial, categories, reload, onBack }) {
    const me = useMe();
    const owner = me?.id === initial.owner_id;
    const [a, setA] = useState(initial), [busy, setBusy] = useState(false), [error, setError] = useState(null), [username, setUsername] = useState("");
    const editors = useLoad(() => owner ? get(`/app-directory/${a.id}/editors`) : Promise.resolve({ items: [] }), [a.id, owner]);
    function block(i, patch) { setA({ ...a, blocks: a.blocks.map((b, j) => j === i ? { ...b, ...patch } : b) }); }
    return h(Fragment, null,
        h("button", { class: "link", onClick: onBack }, "\u2190 \u041A \u0441\u043F\u0438\u0441\u043A\u0443"),
        h("h1", null, a.name),
        h(ErrorLine, { error: error }),
        h("form", { class: "stack", onSubmit: async (e) => { e.preventDefault(); if (busy)
                return; setBusy(true); setError(null); try {
                await put(`/app-directory/${a.id}`, a);
                reload();
            }
            catch (e) {
                setError(e);
            }
            finally {
                setBusy(false);
            } } },
            h("label", null,
                "\u0422\u0438\u043F \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F",
                h("select", { disabled: a.no_code && !a.hosted_code, value: a.kind, onChange: e => { const kind = e.currentTarget.value; setA({ ...a, kind, category: categories[kind]?.[0] ?? "" }); } }, Object.entries(kinds).filter(([k]) => !a.hosted_code || k !== "plugin").map(([k, t]) => h("option", { value: k }, t)))),
            h("label", null,
                "\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F",
                h("select", { value: a.category, onChange: e => setA({ ...a, category: e.currentTarget.value }) }, categories[a.kind]?.map(c => h("option", null, c)))),
            h("label", null,
                "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435",
                h("textarea", { rows: 4, maxLength: 3000, value: a.description, onInput: e => setA({ ...a, description: e.currentTarget.value }) })),
            !a.no_code && h("label", null,
                "\u0410\u0434\u0440\u0435\u0441 \u0437\u0430\u043F\u0443\u0441\u043A\u0430 (HTTPS)",
                h("input", { type: "url", value: a.launch_url, onInput: e => setA({ ...a, launch_url: e.currentTarget.value }) })),
            a.hosted_code && h(HostedEditor, { code: a.hosted_code, onChange: hosted_code => setA({ ...a, hosted_code }), id: a.id, revision: initial.revision, name: a.name }),
            a.no_code && !a.hosted_code && h("section", null,
                h("h2", null, "\u0421\u043E\u0434\u0435\u0440\u0436\u0438\u043C\u043E\u0435 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B"),
                a.blocks.map((b, i) => h("fieldset", null,
                    h("legend", null,
                        "\u0411\u043B\u043E\u043A ",
                        i + 1),
                    h("label", null,
                        "\u0412\u0438\u0434 \u0431\u043B\u043E\u043A\u0430",
                        h("select", { value: b.kind, onChange: e => block(i, { kind: e.currentTarget.value }) },
                            h("option", { value: "text" }, "\u0422\u0435\u043A\u0441\u0442"),
                            h("option", { value: "link" }, "\u041A\u043D\u043E\u043F\u043A\u0430-\u0441\u0441\u044B\u043B\u043A\u0430"))),
                    h("label", null,
                        "\u0422\u0435\u043A\u0441\u0442 \u0431\u043B\u043E\u043A\u0430",
                        h("textarea", { required: true, maxLength: 2000, value: b.text, onInput: e => block(i, { text: e.currentTarget.value }) })),
                    b.kind === "link" && h("label", null,
                        "\u0421\u0441\u044B\u043B\u043A\u0430 HTTPS",
                        h("input", { type: "url", required: true, value: b.url ?? "", onInput: e => block(i, { url: e.currentTarget.value }) })),
                    h("div", { class: "row" },
                        h("button", { type: "button", disabled: i === 0, onClick: () => { const blocks = [...a.blocks]; [blocks[i - 1], blocks[i]] = [blocks[i], blocks[i - 1]]; setA({ ...a, blocks }); } }, "\u0412\u044B\u0448\u0435"),
                        h("button", { type: "button", onClick: () => setA({ ...a, blocks: a.blocks.filter((_, j) => j !== i) }) }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0431\u043B\u043E\u043A")))),
                h("button", { type: "button", disabled: a.blocks.length >= 30, onClick: () => setA({ ...a, blocks: [...a.blocks, { kind: "text", text: "" }] }) }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0431\u043B\u043E\u043A")),
            h("label", null,
                h("input", { type: "checkbox", disabled: !owner, checked: a.published, onChange: e => setA({ ...a, published: e.currentTarget.checked }) }),
                " \u041E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u0442\u044C \u0432 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0435"),
            !owner && h("p", null, "\u0414\u043B\u044F \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u044F \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u0439 \u043E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u043D\u043D\u043E\u0439 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438 \u0441\u043D\u0430\u0447\u0430\u043B\u0430 \u0441\u043D\u0438\u043C\u0438\u0442\u0435 \u0435\u0451 \u0441 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438 \u0441 \u043F\u043E\u043C\u043E\u0449\u044C\u044E \u0432\u043B\u0430\u0434\u0435\u043B\u044C\u0446\u0430."),
            h("button", { class: "primary", disabled: busy }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0443"),
            h("a", { href: `/mini-apps/${a.id}` }, "\u041F\u0440\u0435\u0434\u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440")),
        owner && h("details", null,
            h("summary", null, "\u0420\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u044B \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F"),
            h("p", null, "\u041F\u0440\u0438\u0433\u043B\u0430\u0448\u0435\u043D\u0438\u0435 \u043F\u043E\u044F\u0432\u043B\u044F\u0435\u0442\u0441\u044F \u0432 \u043A\u0430\u0431\u0438\u043D\u0435\u0442\u0435 \u0430\u0434\u0440\u0435\u0441\u0430\u0442\u0430. \u041E\u043D\u043E \u043D\u0435 \u0434\u0430\u0451\u0442 \u0434\u043E\u0441\u0442\u0443\u043F\u0430 \u043A OAuth-\u043A\u043B\u044E\u0447\u0430\u043C."),
            h(ErrorLine, { error: editors.error }),
            h("form", { class: "row", onSubmit: e => { e.preventDefault(); void post(`/app-directory/${a.id}/editors`, { username }).then(() => { setUsername(""); editors.reload(); }, setError); } },
                h("input", { "aria-label": "\u0418\u043C\u044F \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0430", required: true, value: username, onInput: e => setUsername(e.currentTarget.value) }),
                h("button", null, "\u041F\u0440\u0438\u0433\u043B\u0430\u0441\u0438\u0442\u044C \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0430")),
            editors.data?.items.map(x => h("p", null,
                "@",
                x.username,
                " \u2014 ",
                x.accepted ? "Принято" : "Ожидает ответа",
                " ",
                h("button", { onClick: () => post(`/app-directory/${a.id}/editors`, { username: x.username, remove: true }).then(editors.reload, setError) }, "\u041E\u0442\u043E\u0437\u0432\u0430\u0442\u044C \u0434\u043E\u0441\u0442\u0443\u043F")))),
        owner && h("button", { class: "link", onClick: () => { if (confirm("Удалить приложение, его карточку, приглашения и отозвать OAuth-доступ?"))
                void del(`/apps/${a.id}`).then(onBack, setError); } }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435"));
}
export function AppLaunch({ id }) {
    const user = useMe();
    const data = useLoad(() => get(`/app-directory/${id}`), [id]);
    const a = data.data?.id === id ? data.data : undefined;
    const groups = useLoad(() => a?.kind === "plugin" ? get("/communities?limit=100") : Promise.resolve({ items: [] }), [a?.kind]);
    const [community, setCommunity] = useState(""), [error, setError] = useState(null), [done, setDone] = useState(false), [busy, setBusy] = useState(false);
    return h("section", { class: "app-store store-app-detail" },
        h("header", { class: "store-header" },
            h(StoreBrand, null),
            h("a", { class: "store-developer-link", href: "/developers?tab=apps" }, "\u041A\u0430\u0431\u0438\u043D\u0435\u0442 \u0440\u0430\u0437\u0440\u0430\u0431\u043E\u0442\u0447\u0438\u043A\u0430")),
        h("a", { class: "store-back", href: "/services" }, "\u0412\u0441\u0435 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F"),
        h(ErrorLine, { error: error ?? data.error }),
        !a && !data.error ? h(Loading, null) : a && h(Fragment, null,
            h("div", { class: "store-detail-heading" },
                h("div", null,
                    h("span", { class: "store-eyebrow" },
                        storeKinds[a.kind] ?? "ПРИЛОЖЕНИЕ",
                        !a.published ? " · Предпросмотр черновика" : " · В КАТАЛОГЕ SOCIALNET"),
                    h("h1", null, a.name),
                    h("p", { class: "store-publisher" }, a.category),
                    h("p", null, a.description || "Приложение сообщества socialnet")),
                h(StoreIcon, { name: a.kind === "game" ? "game" : a.kind === "plugin" ? "plugin" : "apps", color: appColor(a.id), large: true })),
            h(StoreFacts, { category: a.category, kind: storeKinds[a.kind] ?? a.kind, access: a.hosted_code ? "Код в SocialNet" : a.no_code ? "Страница в socialnet" : "В браузере" }),
            h("div", { class: "store-actions" },
                h("button", { class: "store-primary", disabled: !a.no_code && !a.launch_url, onClick: () => { const target = document.getElementById("store-app-content"); target?.scrollIntoView({ behavior: "smooth", block: "start" }); target?.focus({ preventScroll: true }); } }, "\u041F\u0435\u0440\u0435\u0439\u0442\u0438 \u043A \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044E"),
                (a.editor || a.owner_id === user?.id) && h("a", { class: "store-secondary", href: "/developers?tab=apps" }, "\u0423\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435\u043C")),
            h(AndroidRuntime, { key: a.id, id: a.id, name: a.name }),
            h("div", { class: "store-detail-columns" },
                h("div", null,
                    h("section", { class: "store-section" },
                        h("h2", null, "\u041E\u0431 \u044D\u0442\u043E\u043C \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0438"),
                        h("div", { class: "store-description" }, a.description ? h(RichText, { text: a.description }) : h("p", null, "\u0420\u0430\u0437\u0440\u0430\u0431\u043E\u0442\u0447\u0438\u043A \u043F\u043E\u043A\u0430 \u043D\u0435 \u0434\u043E\u0431\u0430\u0432\u0438\u043B \u043E\u043F\u0438\u0441\u0430\u043D\u0438\u0435.")),
                        h("span", { class: "store-category-label" }, a.category)),
                    h("section", { class: "store-runtime store-section", id: "store-app-content", tabIndex: -1 },
                        h("h2", null, a.no_code ? a.name : "Запуск приложения"),
                        a.hosted_code ? h(MiniRuntime, { key: `${a.id}:${a.revision}`, url: `/app-directory/${a.id}/launch`, name: a.name, hosted: true }) : a.no_code ? a.blocks.length ? a.blocks.map((b, i) => b.kind === "text" ? h("p", { key: i, class: "post-text" },
                            h(RichText, { text: b.text })) : h("p", { key: i },
                            h("a", { class: "store-primary", href: b.url, target: "_blank", rel: "noopener noreferrer" }, b.text))) : h("p", null, "\u0412 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0438 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0441\u043E\u0434\u0435\u0440\u0436\u0438\u043C\u043E\u0433\u043E.") : a.launch_url ? h(MiniRuntime, { key: a.launch_url, url: a.launch_url, name: a.name }) : h("p", { class: "store-notice" }, "\u0420\u0430\u0437\u0440\u0430\u0431\u043E\u0442\u0447\u0438\u043A \u0435\u0449\u0451 \u043D\u0435 \u0443\u043A\u0430\u0437\u0430\u043B \u0430\u0434\u0440\u0435\u0441 \u0437\u0430\u043F\u0443\u0441\u043A\u0430."))),
                h("aside", { class: "store-detail-aside" },
                    h("h2", null, "\u0418\u043D\u0444\u043E\u0440\u043C\u0430\u0446\u0438\u044F"),
                    h("dl", null,
                        h("dt", null, "\u0422\u0438\u043F"),
                        h("dd", null, storeKinds[a.kind]),
                        h("dt", null, "\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F"),
                        h("dd", null, a.category),
                        h("dt", null, "\u041F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044F"),
                        h("dd", null, a.published ? "Доступно в каталоге" : "Черновик")),
                    h("p", null, a.hosted_code ? "HTML, CSS и JavaScript хранятся в SocialNet и запускаются в изолированном окне без доступа к аккаунту." : a.no_code ? "Текст и ссылки открываются на странице socialnet." : "Внешнее приложение открывается отдельно. Доступ к вашему аккаунту автоматически не предоставляется."))),
            a.kind === "plugin" && a.published && h("section", { class: "store-section" },
                h("h2", null, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0432 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u043E"),
                h(ErrorLine, { error: groups.error }),
                h("form", { class: "stack", onSubmit: async (e) => { e.preventDefault(); if (busy)
                        return; setBusy(true); setError(null); try {
                        await post(`/communities/${community}/apps`, { app_id: id });
                        setDone(true);
                    }
                    catch (e) {
                        setError(e);
                    }
                    finally {
                        setBusy(false);
                    } } },
                    h("label", null,
                        "\u0421\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u043E",
                        h("select", { "aria-label": "\u0421\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u043E", required: true, value: community, onChange: e => { setCommunity(e.currentTarget.value); setDone(false); } },
                            h("option", { value: "" }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u043E"),
                            groups.data?.items.filter(c => ["owner", "admin"].includes(c.my_role)).map(c => h("option", { key: c.id, value: c.id }, c.name)))),
                    h("p", { class: "hint" }, "\u041F\u043B\u0430\u0433\u0438\u043D \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u0432 \u0440\u0430\u0437\u0434\u0435\u043B\u0435 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0439 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u043E\u0433\u043E \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430."),
                    h("button", { class: "store-primary", disabled: !community || busy }, busy ? "Добавляем…" : "Добавить плагин"),
                    done && h("p", { role: "status" }, "\u041F\u043B\u0430\u0433\u0438\u043D \u0434\u043E\u0431\u0430\u0432\u043B\u0435\u043D")))));
}
export function CommunityApps({ id }) {
    const list = useLoad(() => get(`/communities/${id}/apps`), [id]);
    const [error, setError] = useState(null);
    if (!list.data?.items.length && !list.data?.can_manage)
        return null;
    return h("section", { class: "library-panel" },
        h("h2", null, "\u041F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430"),
        h(ErrorLine, { error: error ?? list.error }),
        list.data?.items.map(a => h("p", null,
            h("a", { href: `/mini-apps/${a.id}` }, a.name),
            list.data?.can_manage && h("button", { onClick: () => post(`/communities/${id}/apps`, { app_id: a.id, remove: true }).then(list.reload, setError) }, "\u0423\u0431\u0440\u0430\u0442\u044C"))),
        list.data?.can_manage && h("a", { href: "/developers?tab=apps" }, "\u0412\u044B\u0431\u0440\u0430\u0442\u044C \u043F\u043B\u0430\u0433\u0438\u043D \u0432 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0435"));
}

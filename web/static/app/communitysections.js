import { WelcomeChannels } from "./interest-channels.js";
import { Discussions } from "./discussions.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, post, put, del } from "./api.js";
import { ErrorLine, RichText, useLoad } from "./ui.js";
const sections = [["wiki", "Wiki"], ["discussions", "Обсуждения"], ["photos", "Фото"], ["videos", "Видео"], ["files", "Файлы"], ["events", "События"]];
const roles = [["everyone", "Все"], ["member", "Участник"], ["editor", "Редактор"], ["moderator", "Модератор"], ["admin", "Администратор"], ["owner", "Владелец"]];
export function CommunitySections({ id, role }) {
    const [channel, setChannel] = useState(0);
    const [section, setSection] = useState(() => new URLSearchParams(location.search).get("section") === "files" ? "files" : "wiki");
    return h("section", null,
        ["owner", "admin"].includes(role) && h(CommunityEditors, { id: id, role: role }),
        h("div", { class: "row" }, sections.map(([key, title]) => h("button", { class: section === key ? "chip active" : "chip", onClick: () => { setSection(key); setChannel(0); } }, title))),
        section !== "discussions" && role && h(WelcomeChannels, { key: id, id: id, open: value => { setSection("discussions"); setChannel(value); } }),
        section === "discussions" && h(Discussions, { key: id, id: id, initial: channel }),
        h(SectionContent, { key: `${id}:${section}`, id: id, section: section }));
}
function CommunityEditors({ id, role }) {
    const [after, setAfter] = useState(0);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const members = useLoad(() => get(`/communities/${id}/members?limit=50&after=${after}`), [id, after]);
    return h("details", null,
        h("summary", null, "\u041A\u043E\u043C\u0430\u043D\u0434\u0430 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430"),
        h(ErrorLine, { error: error ?? members.error }),
        members.data?.items.map(m => h("label", { key: m.id },
            "@",
            m.username,
            h("select", { "aria-label": `Роль ${m.username}`, value: m.role, disabled: busy || m.role === "owner" || (role !== "owner" && m.role === "admin"), onChange: async (e) => { setBusy(true); setError(null); try {
                    await put(`/communities/${id}/members/${m.id}/role`, { role: e.currentTarget.value });
                    members.reload();
                }
                catch (e) {
                    setError(e);
                }
                finally {
                    setBusy(false);
                } } }, roles.filter(([v]) => v !== "everyone" && (role === "owner" || v !== "admin" || m.role === "admin")).map(([v, title]) => h("option", { value: v, disabled: v === "owner" }, title))))),
        h("div", { class: "row" },
            after > 0 && h("button", { onClick: () => setAfter(0) }, "\u0412 \u043D\u0430\u0447\u0430\u043B\u043E"),
            members.data?.items.length === 50 && h("button", { onClick: () => setAfter(members.data.items[49].id) }, "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0435 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0438")));
}
function SectionContent({ id, section }) {
    const path = `/communities/${id}/sections/${section}`;
    const data = useLoad(() => get(path), [path]);
    useEffect(() => {
        const page = Number(new URLSearchParams(location.search).get("page"));
        if (page && data.data)
            document.getElementById("page-" + page)?.scrollIntoView({ block: "center" });
    }, [data.data]);
    const [edit, setEdit] = useState(null);
    const [history, setHistory] = useState([]);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    async function run(fn) { setBusy(true); setError(null); try {
        await fn();
        data.reload();
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    return h("div", { class: "stack" },
        h(ErrorLine, { error: error ?? data.error }),
        data.data?.can_manage && h("details", null,
            h("summary", null, "\u041F\u0440\u0430\u0432\u0430 \u0440\u0430\u0437\u0434\u0435\u043B\u0430"),
            h("p", null, "\u041F\u0440\u0430\u0432\u0430 \u0434\u0435\u0439\u0441\u0442\u0432\u0443\u044E\u0442 \u043D\u0430 \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B \u044D\u0442\u043E\u0433\u043E \u0440\u0430\u0437\u0434\u0435\u043B\u0430. \u0417\u0430\u043A\u0440\u044B\u0442\u043E\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u043E \u043E\u0441\u0442\u0430\u0451\u0442\u0441\u044F \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u043C \u0442\u043E\u043B\u044C\u043A\u043E \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430\u043C."),
            ["read_role", "write_role"].map(key => h("label", null,
                key === "read_role" ? "Чтение" : "Редактирование",
                h("select", { disabled: busy, value: data.data.permissions[key], onChange: e => { const p = { ...data.data.permissions, [key]: e.currentTarget.value }; void run(() => put(`${path}/permissions`, p)); } }, roles.filter(([v]) => key === "read_role" || v !== "everyone").map(([value, title]) => h("option", { value: value }, title)))))),
        data.data?.can_write && h("button", { onClick: () => setEdit({ id: 0, title: "", body: "", revision: 0 }) }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B"),
        edit && h("form", { class: "stack", onSubmit: e => { e.preventDefault(); void run(async () => { await (edit.id ? put(`${path}/${edit.id}`, edit) : post(path, edit)); setEdit(null); }); } },
            h("input", { "aria-label": "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435", required: true, maxLength: 120, value: edit.title, onInput: e => setEdit({ ...edit, title: e.currentTarget.value }) }),
            h("textarea", { "aria-label": "\u0421\u043E\u0434\u0435\u0440\u0436\u0438\u043C\u043E\u0435", rows: 8, maxLength: 20000, placeholder: "\u0422\u0435\u043A\u0441\u0442 \u0438 \u0441\u0441\u044B\u043B\u043A\u0438 \u043D\u0430 \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B", value: edit.body, onInput: e => setEdit({ ...edit, body: e.currentTarget.value }) }),
            h("div", { class: "row" },
                h("button", { disabled: busy }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C"),
                h("button", { type: "button", onClick: () => setEdit(null) }, "\u041E\u0442\u043C\u0435\u043D\u0430"))),
        data.data?.items.map(p => h("article", { class: "post", id: "page-" + p.id, key: p.id },
            h("h3", null, p.title),
            h("div", { class: "post-text" },
                h(RichText, { text: p.body })),
            h("small", null,
                "\u0412\u0435\u0440\u0441\u0438\u044F ",
                p.revision),
            h("div", { class: "row" },
                h("button", { onClick: () => run(async () => setHistory((await get(`${path}/${p.id}/history`)).items)) }, "\u0418\u0441\u0442\u043E\u0440\u0438\u044F"),
                data.data?.can_write && h(Fragment, null,
                    h("button", { onClick: () => setEdit({ ...p }) }, "\u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C"),
                    h("button", { onClick: () => { if (confirm("Удалить материал и историю?"))
                            void run(() => del(`${path}/${p.id}`)); } }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C"))))),
        history.length > 0 && h("details", { open: true },
            h("summary", null, "\u0418\u0441\u0442\u043E\u0440\u0438\u044F \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u0439"),
            h("button", { onClick: () => setHistory([]) }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C"),
            history.map(p => h("article", null,
                h("h4", null,
                    p.title,
                    " \u00B7 \u0432\u0435\u0440\u0441\u0438\u044F ",
                    p.revision),
                h("div", { class: "post-text" },
                    h(RichText, { text: p.body }))))));
}

import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post, put } from "./api.js";
import { ErrorLine, Time, useLoad } from "./ui.js";
import { translate as t, useLocale } from "./i18n.js";
function Pager({ offset, next, change }) {
    return h("div", { class: "row" },
        offset > 0 && h("button", { onClick: () => change(Math.max(0, offset - 20)) }, t("forum.prev")),
        next !== null && h("button", { onClick: () => change(next) }, t("forum.next")));
}
export function Discussions({ id }) {
    useLocale();
    const base = `/communities/${id}/topics`;
    const [offset, page] = useState(0);
    const data = useLoad(() => get(base + "?offset=" + offset), [base, offset]);
    const [title, setTitle] = useState(""), [body, setBody] = useState("");
    const [error, setError] = useState(null), [busy, setBusy] = useState(false);
    async function save(topic, patch) {
        setError(null);
        setBusy(true);
        try {
            if (topic)
                await put(base + "/" + topic, patch);
            else {
                await post(base, { title, body });
                setTitle("");
                setBody("");
            }
            if (offset)
                page(0);
            else
                data.reload();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("section", null,
        h("h2", null, t("forum.topics")),
        h(ErrorLine, { error: error || data.error }),
        data.data?.can_write && h("form", { onSubmit: e => { e.preventDefault(); void save(); } },
            h("input", { required: true, maxLength: 120, disabled: busy, "aria-label": t("forum.title"), placeholder: t("forum.title"), value: title, onInput: e => setTitle(e.currentTarget.value) }),
            h("textarea", { required: true, maxLength: 10000, disabled: busy, "aria-label": t("forum.text"), value: body, onInput: e => setBody(e.currentTarget.value) }),
            h("button", { class: "primary", disabled: busy }, t("forum.create"))),
        data.data?.items.map(topic => h("article", { key: topic.id, class: "card" },
            h("h3", null,
                topic.pinned && "📌 ",
                topic.title,
                " ",
                topic.closed && t("forum.closed")),
            h(EntryText, { item: topic }),
            data.data?.can_moderate && h("div", { class: "row" },
                h("button", { disabled: busy, onClick: () => void save(topic.id, { pinned: !topic.pinned }) }, t(topic.pinned ? "forum.unpin" : "forum.pin")),
                h("button", { disabled: busy, onClick: () => void save(topic.id, { closed: !topic.closed }) }, t(topic.closed ? "forum.open" : "forum.close"))),
            h(Replies, { path: base + "/" + topic.id + "/replies", closed: topic.closed }))),
        data.data && h(Pager, { offset: offset, next: data.data.next_offset, change: page }));
}
function EntryText({ item }) {
    return h("div", null,
        h("small", null,
            "#",
            item.author_id,
            " \u00B7 ",
            h(Time, { iso: item.created_at })),
        h("p", { style: { whiteSpace: "pre-wrap", overflowWrap: "anywhere" } }, item.body));
}
function Replies({ path, closed }) {
    const [open, setOpen] = useState(false);
    return h("div", null,
        h("button", { class: "link", "aria-expanded": open, onClick: () => setOpen(!open) }, t("forum.replies")),
        open && h(ReplyList, { path: path, closed: closed }));
}
function ReplyList({ path, closed }) {
    const [offset, page] = useState(0), [body, setBody] = useState("");
    const [error, setError] = useState(null), [busy, setBusy] = useState(false);
    const data = useLoad(() => get(path + "?offset=" + offset), [path, offset]);
    async function send() {
        setBusy(true);
        setError(null);
        try {
            await post(path, { body });
            setBody("");
            data.reload();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("section", null,
        h(ErrorLine, { error: error || data.error }),
        data.data?.items.map(item => h(EntryText, { key: item.id, item: item })),
        data.data && h(Pager, { offset: offset, next: data.data.next_offset, change: page }),
        !closed && data.data?.can_write && h("form", { onSubmit: e => { e.preventDefault(); void send(); } },
            h("textarea", { required: true, maxLength: 10000, disabled: busy, value: body, "aria-label": t("forum.reply"), onInput: e => setBody(e.currentTarget.value) }),
            h("button", { disabled: busy }, t("forum.reply"))));
}

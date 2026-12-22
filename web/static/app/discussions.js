import { InterestChannels, useChannels } from "./interest-channels.js";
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
const tags = { question: "Вопрос", discussion: "Обсуждение", announcement: "Объявление" };
export function Discussions({ id, initial = 0 }) {
    useLocale();
    const base = `/communities/${id}/topics`;
    const [offset, page] = useState(0);
    const channels = useChannels(id);
    const [channel, setChannel] = useState(initial ? String(initial) : ""), [filter, setFilter] = useState("");
    const [tag, setTag] = useState("discussion"), [query, setQuery] = useState(""), [search, setSearch] = useState("");
    const params = new URLSearchParams({ offset: String(offset), channel, tag: filter, q: search }).toString();
    const data = useLoad(() => get(base + "?" + params), [base, params]);
    function selectChannel(value) { setChannel(value); page(0); setSearch(""); setQuery(""); setFilter(""); }
    const current = channels.items.find(c => String(c.id) === channel);
    const [title, setTitle] = useState(""), [body, setBody] = useState("");
    const [error, setError] = useState(null), [busy, setBusy] = useState(false);
    async function save(topic, patch) {
        setError(null);
        setBusy(true);
        try {
            if (topic)
                await put(base + "/" + topic, patch);
            else {
                await post(base, { title, body, tag, channel_id: current?.id });
                setTitle("");
                setBody("");
                selectChannel(current ? String(current.id) : "");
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
        h(InterestChannels, { channels: channels, open: value => selectChannel(String(value)), onChange: () => { selectChannel(""); data.reload(); } }),
        h("form", { class: "forum-filters", onSubmit: e => { e.preventDefault(); page(0); setSearch(query.trim()); } },
            h("select", { "aria-label": "\u041A\u0430\u043D\u0430\u043B \u043E\u0431\u0441\u0443\u0436\u0434\u0435\u043D\u0438\u0439", value: channel, onChange: e => selectChannel(e.currentTarget.value) },
                h("option", { value: "" }, "\u0412\u0441\u0435 \u043A\u0430\u043D\u0430\u043B\u044B"),
                channels.data?.member && h("option", { value: "mine" }, "\u041C\u043E\u0438 \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438"),
                channels.items.map(c => h("option", { key: c.id, value: String(c.id) },
                    "# ",
                    c.title))),
            h("select", { "aria-label": "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0442\u0435\u043C\u044B", value: filter, onChange: e => { setFilter(e.currentTarget.value); page(0); } },
                h("option", { value: "" }, "\u0412\u0441\u0435 \u0442\u0435\u043C\u044B"),
                h("option", { value: "unresolved" }, "\u0411\u0435\u0437 \u0440\u0435\u0448\u0435\u043D\u0438\u044F"),
                h("option", { value: "solved" }, "\u0421 \u0440\u0435\u0448\u0435\u043D\u0438\u0435\u043C"),
                h("option", { value: "announcement" }, "\u041E\u0431\u044A\u044F\u0432\u043B\u0435\u043D\u0438\u044F"),
                h("option", { value: "discussion" }, "\u041E\u0431\u0441\u0443\u0436\u0434\u0435\u043D\u0438\u044F"),
                h("option", { value: "question" }, "\u0412\u043E\u043F\u0440\u043E\u0441\u044B")),
            h("input", { type: "search", maxLength: 120, "aria-label": "\u041F\u043E\u0438\u0441\u043A \u043F\u043E \u0442\u0435\u043C\u0430\u043C", placeholder: "\u041F\u043E\u0438\u0441\u043A \u043F\u043E \u0442\u0435\u043C\u0430\u043C", value: query, onInput: e => setQuery(e.currentTarget.value) }),
            h("button", { class: "ghost" }, "\u041D\u0430\u0439\u0442\u0438 \u0442\u0435\u043C\u0443")),
        h(ErrorLine, { error: error || data.error || channels.error }),
        data.data?.items.length === 0 && h("p", { class: "muted" }, "\u041F\u043E\u0434\u0445\u043E\u0434\u044F\u0449\u0438\u0445 \u0442\u0435\u043C \u043F\u043E\u043A\u0430 \u043D\u0435\u0442."),
        data.data?.can_write && h("form", { onSubmit: e => { e.preventDefault(); void save(); } },
            h("label", null,
                current ? "Новая тема в канале «" + current.title + "»" : "Новая тема в общих обсуждениях",
                h("select", { "aria-label": "\u0422\u0438\u043F \u0442\u0435\u043C\u044B", value: tag, onChange: e => setTag(e.currentTarget.value) },
                    h("option", { value: "discussion" }, "\u041E\u0431\u0441\u0443\u0436\u0434\u0435\u043D\u0438\u0435"),
                    h("option", { value: "question" }, "\u0412\u043E\u043F\u0440\u043E\u0441"),
                    data.data.can_moderate && h("option", { value: "announcement" }, "\u041E\u0431\u044A\u044F\u0432\u043B\u0435\u043D\u0438\u0435"))),
            h("input", { required: true, maxLength: 120, disabled: busy, "aria-label": t("forum.title"), placeholder: t("forum.title"), value: title, onInput: e => setTitle(e.currentTarget.value) }),
            h("textarea", { required: true, maxLength: 10000, disabled: busy, "aria-label": t("forum.text"), value: body, onInput: e => setBody(e.currentTarget.value) }),
            h("button", { class: "primary", disabled: busy }, t("forum.create"))),
        data.data?.items.map(topic => h("article", { key: topic.id, class: "card" },
            h("div", { class: "forum-meta" },
                topic.channel_id && h("strong", null,
                    "# ",
                    channels.items.find(c => c.id === topic.channel_id)?.title),
                h("span", null, tags[topic.tag]),
                topic.badge && h("span", null,
                    "\u0418\u043D\u0442\u0435\u0440\u0435\u0441 \u00B7 ",
                    topic.badge),
                topic.solution_id && h("span", null, "\u2713 \u0420\u0435\u0448\u0435\u043D\u043E")),
            h("h3", null,
                topic.pinned && "📌 ",
                topic.title,
                " ",
                topic.closed && t("forum.closed")),
            h(EntryText, { item: topic }),
            topic.solution && h("div", { class: "forum-solution" },
                h("strong", null, "\u041F\u043E\u043B\u0435\u0437\u043D\u044B\u0439 \u043E\u0442\u0432\u0435\u0442"),
                h("p", null, topic.solution),
                topic.can_solve && h("button", { class: "link", disabled: busy, onClick: () => void save(topic.id, { solution_id: 0 }) }, "\u0421\u043D\u044F\u0442\u044C \u043E\u0442\u043C\u0435\u0442\u043A\u0443")),
            data.data?.can_moderate && h("div", { class: "row" },
                h("button", { disabled: busy, onClick: () => void save(topic.id, { pinned: !topic.pinned }) }, t(topic.pinned ? "forum.unpin" : "forum.pin")),
                h("button", { disabled: busy, onClick: () => void save(topic.id, { closed: !topic.closed }) }, t(topic.closed ? "forum.open" : "forum.close"))),
            h(Replies, { path: base + "/" + topic.id + "/replies", closed: topic.closed, solve: topic.tag === "question" && topic.can_solve ? (replyId) => void save(topic.id, { solution_id: replyId }) : undefined }))),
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
function Replies({ path, closed, solve }) {
    const [open, setOpen] = useState(false);
    return h("div", null,
        h("button", { class: "link", "aria-expanded": open, onClick: () => setOpen(!open) }, t("forum.replies")),
        open && h(ReplyList, { path: path, closed: closed, solve: solve }));
}
function ReplyList({ path, closed, solve }) {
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
        data.data?.items.map(item => h("div", { key: item.id },
            h(EntryText, { item: item }),
            solve && h("button", { class: "link", onClick: () => solve(item.id) }, "\u041E\u0442\u043C\u0435\u0442\u0438\u0442\u044C \u043A\u0430\u043A \u0440\u0435\u0448\u0435\u043D\u0438\u0435"))),
        data.data && h(Pager, { offset: offset, next: data.data.next_offset, change: page }),
        !closed && data.data?.can_write && h("form", { onSubmit: e => { e.preventDefault(); void send(); } },
            h("textarea", { required: true, maxLength: 10000, disabled: busy, value: body, "aria-label": t("forum.reply"), onInput: e => setBody(e.currentTarget.value) }),
            h("button", { disabled: busy }, t("forum.reply"))));
}

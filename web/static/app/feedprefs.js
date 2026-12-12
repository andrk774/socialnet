import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { translate as t, useLocale } from "./i18n.js";
import { get, put } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
const terms = (s) => s.split(",").map(x => x.trim()).filter(Boolean);
export function FeedPreferences({ onSaved, source }) {
    useLocale();
    const data = useLoad(() => get("/feed/preferences"), []);
    if (data.error)
        return h(ErrorLine, { error: data.error });
    if (!data.data)
        return h(Loading, null);
    return h(PreferenceForm, { initial: data.data, source: source, onSaved: onSaved });
}
function PreferenceForm({ initial, onSaved, source }) {
    const [topics, setTopics] = useState(initial.topics.join(", "));
    const [hiddenTopics, setHiddenTopics] = useState(initial.hidden_topics.join(", "));
    const [words, setWords] = useState(initial.hidden_words.join(", "));
    const [authors, setAuthors] = useState(initial.hidden_authors.join(", "));
    const tags = [...new Set(Array.from((source?.text ?? "").matchAll(/(?:^|[^\p{L}\p{N}_])#([\p{L}\p{N}_]{1,64})(?![\p{L}\p{N}_])/gu), x => x[1].toLowerCase()))];
    const without = (value, tag) => terms(value).filter(x => x.replace(/^#/, "").toLowerCase() !== tag).join(", ");
    function toggle(tag, hide) {
        const current = hide ? hiddenTopics : topics;
        const filtered = without(current, tag);
        const active = terms(filtered).length !== terms(current).length;
        (hide ? setHiddenTopics : setTopics)(active ? filtered : [...terms(filtered), tag].join(", "));
        if (!active)
            (hide ? setTopics : setHiddenTopics)(without(hide ? topics : hiddenTopics, tag));
    }
    const author = String(source?.author.id);
    const excluded = terms(authors).includes(author);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [saved, setSaved] = useState(false);
    async function save(e) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        setSaved(false);
        try {
            const ids = terms(authors).map(Number);
            if (ids.some(id => !Number.isSafeInteger(id) || id <= 0))
                throw new Error(t("feed.invalid"));
            await put("/feed/preferences", { topics: terms(topics), hidden_topics: terms(hiddenTopics), hidden_words: terms(words), hidden_authors: ids });
            setSaved(true);
            onSaved();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("form", { class: "stack feed-preferences-form", onSubmit: save },
        source && h("fieldset", { disabled: busy },
            h("legend", null, t("feed.why")),
            h("p", null, reasonText(source.recommendation_reason ?? "")),
            h("button", { type: "button", class: "chip", "aria-pressed": excluded, onClick: () => setAuthors((excluded ? terms(authors).filter(x => x !== author) : [...terms(authors), author]).join(", ")) },
                t(excluded ? "feed.restoreAuthor" : "feed.hideAuthor"),
                " @",
                source.author.username),
            tags.map(tag => h("div", { class: "row", key: tag },
                h("button", { type: "button", class: "chip", "aria-pressed": without(topics, tag) !== terms(topics).join(", "), onClick: () => toggle(tag, false) },
                    t("feed.interest"),
                    " #",
                    tag),
                h("button", { type: "button", class: "chip", "aria-pressed": without(hiddenTopics, tag) !== terms(hiddenTopics).join(", "), onClick: () => toggle(tag, true) },
                    t("feed.exclude"),
                    " #",
                    tag)))),
        h("p", { class: "hint" }, t("feed.hint")),
        h("label", null,
            t("feed.topics"),
            h("input", { disabled: busy, value: topics, onInput: e => setTopics(e.currentTarget.value) })),
        h("label", null,
            t("feed.hidden"),
            h("input", { disabled: busy, value: hiddenTopics, onInput: e => setHiddenTopics(e.currentTarget.value) })),
        h("label", null,
            t("feed.words"),
            h("input", { disabled: busy, value: words, onInput: e => setWords(e.currentTarget.value) })),
        h("label", null,
            t("feed.authors"),
            h("input", { disabled: busy, value: authors, onInput: e => setAuthors(e.currentTarget.value) })),
        h(ErrorLine, { error: error }),
        h("button", { class: "primary", disabled: busy }, t(busy ? "feed.saving" : "feed.save")),
        saved && h("p", { role: "status" }, t("feed.saved")));
}
export function reasonText(reason) {
    const keys = { "По вашим интересам": "feed.match", "Похоже на понравившееся": "feed.likes", "Новое и популярное": "feed.popular" };
    return keys[reason] ? t(keys[reason]) : reason;
}

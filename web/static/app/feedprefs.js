import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { translate as t, useLocale } from "./i18n.js";
import { get, put, post } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
const defaults = ["музыка", "путешествия", "спорт", "игры", "технологии", "фото", "кино"];
const topic = (value) => value.trim().replace(/^#/, "").toLowerCase();
const valid = (tag) => /^[\p{L}\p{N}_]{1,64}$/u.test(tag);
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
    const en = useLocale() === "en";
    const supportsLess = Array.isArray(initial.reduced_topics);
    const levels = supportsLess ? ["hide", "less", "normal", "more"] : ["hide", "normal", "more"];
    const labels = en ? { hide: "Hide", less: "Less often", normal: "Normal", more: "More often" }
        : { hide: "Скрыть", less: "Реже", normal: "Обычно", more: "Чаще" };
    const [reduced, setReduced] = useState(initial.reduced_topics?.join(", ") ?? "");
    const [confirmReset, setConfirmReset] = useState(false);
    const [topics, setTopics] = useState(initial.topics.join(", "));
    const [hiddenTopics, setHiddenTopics] = useState(initial.hidden_topics.join(", "));
    const [words, setWords] = useState(initial.hidden_words.join(", "));
    const [authors, setAuthors] = useState(initial.hidden_authors.join(", "));
    const tags = [...new Set(Array.from((source?.text ?? "").matchAll(/(?:^|[^\p{L}\p{N}_])#([\p{L}\p{N}_]{1,64})(?![\p{L}\p{N}_])/gu), x => x[1].toLowerCase()))];
    const matched = tags.filter(tag => initial.topics.some(x => x.replace(/^#/, "").toLowerCase() === tag));
    const reasons = {
        reduced_topic: en ? "You chose to see this topic less often." : "Вы выбрали «Реже» для одной из тем записи.",
        source: "Вы ставили реакции на записи этого автора или сообщества.",
        similar_tags: "Темы этой публикации встречались в записях, которые вам понравились.",
        learned_up: "Модель подняла запись в ленте по вашим реакциям и отметкам «Не интересно» на записи с похожими темами или из этого источника.",
        learned_down: "Модель понизила приоритет этой записи с учётом ваших реакций и отметок «Не интересно».",
        seen: "Вы уже видели эту запись, поэтому её приоритет ниже."
    };
    const factors = source?.recommendation_factors?.map(key => reasons[key]).filter(Boolean) ?? [];
    const explanation = {
        "По вашим интересам": matched.length ? "В записи есть выбранные вами темы — " + matched.map(tag => "#" + tag).join(", ") + "." : "При подборе учитывались сохранённые интересы.",
        "Похоже на понравившееся": "Вы отмечали похожие темы, записи этого автора или сообщества.",
        "Новое и популярное": "На место в ленте влияют время публикации, реакции и комментарии.",
        "Сначала свежие": "В этой подборке записи упорядочены по времени публикации.",
    };
    const normalized = (value) => [...new Set(terms(value).map(topic))];
    const hide = normalized(hiddenTopics), less = normalized(reduced), more = normalized(topics);
    const level = (tag) => hide.includes(tag) ? "hide" : less.includes(tag) ? "less" : more.includes(tag) ? "more" : "normal";
    // Keep slider positions stable, including custom topics switched back to normal.
    const [edited, setEdited] = useState([]);
    const sliders = [...new Set([...tags, ...initial.topics, ...(initial.reduced_topics ?? []), ...initial.hidden_topics,
            ...defaults, ...edited, ...more, ...less, ...hide].map(topic).filter(valid))];
    function choose(tag, value) {
        const change = (current, on) => [
            ...terms(current).filter(x => topic(x) !== tag), ...(on ? [tag] : [])
        ].join(", ");
        setTopics(change(topics, value === "more"));
        setReduced(change(reduced, value === "less"));
        setHiddenTopics(change(hiddenTopics, value === "hide"));
        if (!edited.includes(tag))
            setEdited(old => [...old, tag]);
        setSaved(false);
    }
    const author = String(source?.author.id);
    const excluded = terms(authors).includes(author);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [saved, setSaved] = useState(false);
    async function save(e) {
        e.preventDefault();
        if (busy || confirmReset)
            return;
        setBusy(true);
        setError(null);
        setSaved(false);
        try {
            const ids = terms(authors).map(Number);
            if (ids.some(id => !Number.isSafeInteger(id) || id <= 0))
                throw new Error(t("feed.invalid"));
            if ([more, less, hide, ids, terms(words)].some(values => values.length > 100) || ![...more, ...less, ...hide].every(valid))
                throw new Error(en ? "Up to 100 items per field. Tags may contain 1–64 letters, digits or underscores." :
                    "До 100 значений в каждом поле. В теме допустимы от 1 до 64 букв, цифр или подчёркиваний.");
            const prefs = { topics: more.filter(tag => level(tag) === "more"), hidden_topics: hide,
                hidden_words: terms(words), hidden_authors: ids };
            if (supportsLess)
                prefs.reduced_topics = less.filter(tag => level(tag) === "less");
            await put("/feed/preferences", prefs);
            setTopics(prefs.topics.join(", "));
            setReduced(prefs.reduced_topics?.join(", ") ?? "");
            setHiddenTopics(hide.join(", "));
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
    async function reset() {
        if (!supportsLess || !confirmReset || busy)
            return;
        setBusy(true);
        setSaved(false);
        setError(null);
        try {
            const response = await post("/feed/recommendations/reset", { confirm: true });
            if (!response.reset)
                throw new Error(en ? "Could not reset recommendations." : "Не удалось сбросить рекомендации.");
            setConfirmReset(false);
            setTopics("");
            setReduced("");
            setEdited([]);
            const stored = await get("/feed/preferences");
            setHiddenTopics(stored.hidden_topics.join(", "));
            setWords(stored.hidden_words.join(", "));
            setAuthors(stored.hidden_authors.join(", "));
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
    return h("form", { class: "stack feed-preferences-form", onSubmit: save, onInput: () => setSaved(false) },
        source && h("fieldset", { disabled: busy },
            h("legend", null, t("feed.why")),
            h("p", null,
                h("strong", null, reasonText(source.recommendation_reason ?? ""))),
            factors.length > 0 && h("ul", null, factors.map(text => h("li", { key: text }, text))),
            h("p", { class: "feed-explanation" },
                explanation[source.recommendation_reason ?? ""] ?? "Запись доступна в выбранной ленте.",
                " \u041C\u043E\u0436\u043D\u043E \u0438\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0441\u043F\u0438\u0441\u043E\u043A \u0442\u0435\u043C \u0438\u043B\u0438 \u0441\u043A\u0440\u044B\u0442\u044C \u0430\u0432\u0442\u043E\u0440\u0430 \u0438\u0437 \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0439."),
            h("button", { type: "button", class: "chip", "aria-pressed": excluded, onClick: () => setAuthors((excluded ? terms(authors).filter(x => x !== author) : [...terms(authors), author]).join(", ")) },
                t(excluded ? "feed.restoreAuthor" : "feed.hideAuthor"),
                " @",
                source.author.username),
            tags.map(tag => h("div", { class: "row", key: tag },
                h("button", { type: "button", class: "chip", "aria-pressed": level(tag) === "more", onClick: () => choose(tag, level(tag) === "more" ? "normal" : "more") },
                    t("feed.interest"),
                    " #",
                    tag),
                h("button", { type: "button", class: "chip", "aria-pressed": level(tag) === "hide", onClick: () => choose(tag, level(tag) === "hide" ? "normal" : "hide") },
                    t("feed.exclude"),
                    " #",
                    tag)))),
        h("fieldset", { disabled: busy, style: { minWidth: 0 } },
            h("legend", null, en ? "Topic frequency" : "Частота тем"),
            h("p", { class: "hint" }, en ? "Hidden topics are excluded across feeds. Frequency affects recommendations." : "Скрытые темы исключаются из лент. Частота влияет на рекомендации."),
            h("div", { style: { maxHeight: "32vh", overflow: "auto", padding: "4px" } }, sliders.map(tag => {
                const current = level(tag);
                return h("label", { key: tag, style: { display: "block", marginBottom: "10px" } },
                    h("span", { style: { display: "flex", gap: "10px", justifyContent: "space-between", alignItems: "baseline" } },
                        h("strong", { style: { overflowWrap: "anywhere" } },
                            "#",
                            tag),
                        h("span", null, labels[current])),
                    h("input", { type: "range", min: 0, max: levels.length - 1, step: 1, value: levels.indexOf(current), "aria-label": "#" + tag, "aria-valuetext": labels[current], style: { accentColor: "var(--malachite)", minHeight: "32px", padding: "0" }, onInput: e => choose(tag, levels[Number(e.currentTarget.value)]) }));
            }))),
        h("p", { class: "hint" }, t("feed.hint")),
        h("label", null,
            t("feed.topics"),
            h("input", { disabled: busy, value: topics, onInput: e => setTopics(e.currentTarget.value) })),
        supportsLess && h("label", null,
            en ? "Show less often" : "Показывать реже",
            h("input", { disabled: busy, value: reduced, onInput: e => setReduced(e.currentTarget.value) })),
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
        h("button", { class: "primary", disabled: busy || confirmReset }, t(busy ? "feed.saving" : "feed.save")),
        saved && h("p", { role: "status" }, t("feed.saved")),
        supportsLess && (confirmReset ? h("fieldset", { disabled: busy },
            h("legend", null, en ? "Start over?" : "Начать подбор заново?"),
            h("p", null, en ? "This clears your interests and Not interested marks. Your feed and Ideas → For you will start fresh. Existing likes, bookmarks, views and filters stay. Unsaved changes will be lost." :
                "Сбросятся интересы и отметки «Не интересно». Лента и «Идеи» → «Для вас» начнут подбор заново. Прежние лайки, закладки, просмотры и фильтры тем, слов и авторов сохранятся. Несохранённые изменения будут отменены."),
            h("button", { class: "ghost", type: "button", onClick: () => setConfirmReset(false) }, en ? "Cancel" : "Отмена"),
            h("button", { class: "primary", type: "button", onClick: () => void reset() }, en ? "Reset" : "Сбросить")) : h("button", { class: "ghost", type: "button", disabled: busy, onClick: () => setConfirmReset(true) }, en ? "Reset recommendations" : "Сбросить рекомендации")));
}
export function reasonText(reason) {
    const keys = { "По вашим интересам": "feed.match", "Похоже на понравившееся": "feed.likes", "Новое и популярное": "feed.popular" };
    return keys[reason] ? t(keys[reason]) : reason;
}

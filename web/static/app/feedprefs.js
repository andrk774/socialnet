import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
const terms = (s) => s.split(",").map(x => x.trim()).filter(Boolean);
export function FeedPreferences({ onSaved }) {
    const data = useLoad(() => get("/feed/preferences"), []);
    if (data.error)
        return h(ErrorLine, { error: data.error });
    if (!data.data)
        return h(Loading, null);
    return h(PreferenceForm, { initial: data.data, onSaved: onSaved });
}
function PreferenceForm({ initial, onSaved }) {
    const [topics, setTopics] = useState(initial.topics.join(", "));
    const [hiddenTopics, setHiddenTopics] = useState(initial.hidden_topics.join(", "));
    const [words, setWords] = useState(initial.hidden_words.join(", "));
    const [authors, setAuthors] = useState(initial.hidden_authors.join(", "));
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
                throw new Error("Укажите положительные числовые ID авторов");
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
        h("p", { class: "hint" }, "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u044E\u0442\u0441\u044F \u0432 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0435 \u0438 \u043F\u0440\u0438\u043C\u0435\u043D\u044F\u044E\u0442\u0441\u044F \u043A\u043E \u0432\u0441\u0435\u043C \u0447\u0435\u0442\u044B\u0440\u0451\u043C \u043B\u0435\u043D\u0442\u0430\u043C. \u0412 \u043A\u0430\u0436\u0434\u043E\u043C \u043F\u043E\u043B\u0435 \u2014 \u0434\u043E 100 \u0437\u043D\u0430\u0447\u0435\u043D\u0438\u0439 \u0447\u0435\u0440\u0435\u0437 \u0437\u0430\u043F\u044F\u0442\u0443\u044E."),
        h("label", null,
            "\u0418\u043D\u0442\u0435\u0440\u0435\u0441\u044B \u0438 \u0445\u0435\u0448\u0442\u0435\u0433\u0438",
            h("input", { value: topics, onInput: e => setTopics(e.currentTarget.value), placeholder: "\u043C\u0443\u0437\u044B\u043A\u0430, \u043F\u0443\u0442\u0435\u0448\u0435\u0441\u0442\u0432\u0438\u044F" }),
            h("span", { class: "hint" }, "\u041B\u0435\u043D\u0442\u0430 \u00AB\u041F\u043E \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u0430\u043C\u00BB \u043F\u043E\u043A\u0430\u0437\u044B\u0432\u0430\u0435\u0442 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u0435 \u0432\u0430\u043C \u0437\u0430\u043F\u0438\u0441\u0438 \u0441 \u044D\u0442\u0438\u043C\u0438 \u0445\u0435\u0448\u0442\u0435\u0433\u0430\u043C\u0438.")),
        h("label", null,
            "\u0421\u043A\u0440\u044B\u0442\u044B\u0435 \u0442\u0435\u043C\u044B",
            h("input", { value: hiddenTopics, onInput: e => setHiddenTopics(e.currentTarget.value) })),
        h("label", null,
            "\u0421\u043A\u0440\u044B\u0442\u044B\u0435 \u0441\u043B\u043E\u0432\u0430 \u0438 \u0444\u0440\u0430\u0437\u044B",
            h("input", { value: words, onInput: e => setWords(e.currentTarget.value) })),
        h("label", null,
            "\u0421\u043A\u0440\u044B\u0442\u044B\u0435 \u0430\u0432\u0442\u043E\u0440\u044B (ID)",
            h("input", { value: authors, onInput: e => setAuthors(e.currentTarget.value) })),
        h(ErrorLine, { error: error }),
        h("button", { class: "primary", disabled: busy }, busy ? "Сохраняем…" : "Сохранить настройки"),
        saved && h("p", { role: "status" }, "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u044B"));
}

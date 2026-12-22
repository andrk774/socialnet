import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { post } from "./api.js";
import { PostList } from "./posts.js";
import { ErrorLine } from "./ui.js";
const topics = [
    ["mangohelp", "Нужна помощь"],
    ["mangooffer", "Могу помочь"],
    ["mangoswap", "Обменяю"],
    ["mangogive", "Отдам даром"]
];
// Use the regular post audience, moderation, comments and remove actions.
// Exchanges never create a market order or reserve coins.
export function Exchange() {
    const [kind, select] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const [notice, setNotice] = useState("");
    const [tag, label] = topics[kind];
    const [title, setTitle] = useState(""), [city, setCity] = useState(""), [description, setDescription] = useState("");
    const [audience, setAudience] = useState("friends");
    async function publish(add) {
        if (busy || !title.trim() || !description.trim())
            return;
        setBusy(true);
        setError(null);
        setNotice("");
        try {
            const text = [label + " · " + title.trim(), city.trim(), description.trim(), "#" + tag].filter(Boolean).join("\n");
            const record = await post("/posts", { text, audience });
            add(record);
            setTitle("");
            setCity("");
            setDescription("");
            setNotice("Объявление опубликовано. Ответы появятся в комментариях.");
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("section", { "aria-label": "\u041E\u0431\u043C\u0435\u043D \u0438 \u0432\u0437\u0430\u0438\u043C\u043E\u043F\u043E\u043C\u043E\u0449\u044C" },
        h("div", { class: "discover-notice" }, "\u0417\u0434\u0435\u0441\u044C \u043C\u043E\u0436\u043D\u043E \u043F\u0440\u0435\u0434\u043B\u043E\u0436\u0438\u0442\u044C \u043F\u043E\u043C\u043E\u0449\u044C \u0438 \u043E\u0431\u043C\u0435\u043D\u044F\u0442\u044C\u0441\u044F \u0432\u0435\u0449\u0430\u043C\u0438 \u0431\u0435\u0437 \u043E\u043F\u043B\u0430\u0442\u044B. \u041E\u0431\u044A\u044F\u0432\u043B\u0435\u043D\u0438\u0435 \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u0432 \u043F\u0440\u043E\u0444\u0438\u043B\u0435 \u0438 \u0432 \u043B\u0435\u043D\u0442\u0435 \u043F\u043E \u043C\u0435\u0442\u043A\u0435. \u0414\u043B\u044F \u043E\u0442\u043A\u043B\u0438\u043A\u0430 \u043E\u0441\u0442\u0430\u0432\u044C\u0442\u0435 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439. \u0410\u0434\u0440\u0435\u0441 \u0438 \u0442\u0435\u043B\u0435\u0444\u043E\u043D \u0432 \u043E\u0431\u044A\u044F\u0432\u043B\u0435\u043D\u0438\u0438 \u043D\u0435 \u0443\u043A\u0430\u0437\u044B\u0432\u0430\u0439\u0442\u0435."),
        h("div", { class: "discover-tabs" }, topics.map(([key, name], i) => h("button", { key: key, disabled: busy, "aria-pressed": i === kind, onClick: () => { select(i); setNotice(""); setError(null); } }, name))),
        h(PostList, { key: tag, path: "/hashtags/" + tag + "/posts", empty: "\u0412 \u044D\u0442\u043E\u0439 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u0438 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B\u0445 \u0437\u0430\u043F\u0438\u0441\u0435\u0439.", header: add => h("div", null,
                h("details", { class: "discover-editor" },
                    h("summary", null,
                        "\u0420\u0430\u0437\u043C\u0435\u0441\u0442\u0438\u0442\u044C \u043E\u0431\u044A\u044F\u0432\u043B\u0435\u043D\u0438\u0435 \u00B7 ",
                        label),
                    h("form", { class: "stack", onSubmit: e => { e.preventDefault(); void publish(add); } },
                        h("label", null,
                            "\u0417\u0430\u0433\u043E\u043B\u043E\u0432\u043E\u043A",
                            h("input", { required: true, maxLength: 100, value: title, disabled: busy, onInput: e => setTitle(e.currentTarget.value) })),
                        h("label", null,
                            "\u0413\u043E\u0440\u043E\u0434 \u0438\u043B\u0438 \u0440\u0430\u0439\u043E\u043D",
                            h("input", { maxLength: 70, value: city, disabled: busy, onInput: e => setCity(e.currentTarget.value) })),
                        h("label", null,
                            "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435",
                            h("textarea", { rows: 4, required: true, maxLength: 1200, value: description, disabled: busy, onInput: e => setDescription(e.currentTarget.value) })),
                        h("label", null,
                            "\u041A\u0442\u043E \u0443\u0432\u0438\u0434\u0438\u0442 \u043E\u0431\u044A\u044F\u0432\u043B\u0435\u043D\u0438\u0435",
                            h("select", { value: audience, disabled: busy, onChange: e => setAudience(e.currentTarget.value) },
                                h("option", { value: "friends" }, "\u0414\u0440\u0443\u0437\u044C\u044F"),
                                h("option", { value: "everyone" }, "\u0412\u0441\u0435"))),
                        h("button", { class: "primary", disabled: busy || !description.trim() || !title.trim() }, busy ? "Публикация…" : audience === "friends" ? "Опубликовать для друзей" : "Опубликовать для всех"),
                        h(ErrorLine, { error: error }))),
                notice && h("p", { role: "status" }, notice)) }));
}

import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { post, saveFile } from "./api.js";
import { ErrorLine } from "./ui.js";
import { translate as t, useLocale } from "./i18n.js";
export function CommunityAnswers({ id }) {
    useLocale();
    const [query, setQuery] = useState(""), [ai, setAI] = useState(false);
    const [result, setResult] = useState(null);
    const [busy, setBusy] = useState(false), [error, setError] = useState(null);
    async function find() {
        if (busy)
            return;
        setBusy(true);
        setError(null);
        setResult(null);
        try {
            setResult(await post(`/communities/${id}/answers`, { query, ai }));
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("details", { class: "card" },
        h("summary", null, t("answers.title")),
        h("form", { class: "stack", onSubmit: e => { e.preventDefault(); void find(); } },
            h("input", { type: "search", required: true, minLength: 2, maxLength: 300, value: query, disabled: busy, placeholder: t("answers.question"), onInput: e => { setQuery(e.currentTarget.value); setResult(null); } }),
            h("label", null,
                h("input", { type: "checkbox", checked: ai, disabled: busy, onChange: e => { setAI(e.currentTarget.checked); setResult(null); } }),
                " ",
                t("answers.consent")),
            h("button", { disabled: busy, class: "primary" }, t("answers.find"))),
        h(ErrorLine, { error: error }),
        result && h("section", { "aria-live": "polite" },
            result.answer ? h("p", null, result.answer) : (ai || !result.sources.length) && h("p", null, t("answers.none")),
            result.sources.map((src, i) => h("article", { key: src.url + i },
                src.kind === "document" ? h("button", { class: "link", onClick: () => void saveFile(src.url, src.text.split("\n")[0]).catch(setError) }, t("answers.document")) :
                    h("a", { href: src.url, target: "_blank", rel: "noopener" }, t("answers." + src.kind)),
                h("blockquote", null, src.text)))));
}

import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { checkLink } from "./link-safety.js";
export function LinkCheckPage() {
    const [hash, setHash] = useState(location.hash);
    useEffect(() => { const update = () => setHash(location.hash); window.addEventListener("hashchange", update); return () => window.removeEventListener("hashchange", update); }, []);
    let raw = "";
    try {
        raw = decodeURIComponent(hash.slice(1));
    }
    catch { /* rejected below */ }
    const result = checkLink(raw);
    const heading = useRef(null);
    useEffect(() => { heading.current?.focus(); }, [hash]);
    return h("main", { class: "link-check", id: "main" },
        h("a", { class: "link-check-brand", href: "/" }, "SocialNet"),
        h("section", { class: "link-check-card", "aria-labelledby": "link-check-title" },
            h("span", { class: "link-check-icon", "aria-hidden": "true" }, "\u2197"),
            h("p", { class: "link-check-eyebrow" }, "\u041F\u0420\u041E\u0412\u0415\u0420\u041A\u0410 \u0421\u0421\u042B\u041B\u041A\u0418"),
            h("h1", { ref: heading, tabIndex: -1, id: "link-check-title" }, result.blocked ? "Переход заблокирован" : "Вы переходите на другой сайт"),
            result.host && h("div", { class: "link-check-address" },
                h("small", null, "\u0410\u0434\u0440\u0435\u0441 \u0441\u0430\u0439\u0442\u0430"),
                h("strong", { dir: "ltr" }, result.host),
                h("details", null,
                    h("summary", null, "\u041F\u043E\u043B\u043D\u0430\u044F \u0441\u0441\u044B\u043B\u043A\u0430"),
                    h("code", { dir: "ltr" }, result.url))),
            result.reasons.length > 0 && h("ul", { class: "link-check-warnings" }, result.reasons.map(reason => h("li", { key: reason }, reason))),
            !result.blocked && h("p", null, "\u041F\u0440\u043E\u0432\u0435\u0440\u0435\u043D \u0444\u043E\u0440\u043C\u0430\u0442 \u0430\u0434\u0440\u0435\u0441\u0430. \u0421\u043E\u0434\u0435\u0440\u0436\u0438\u043C\u043E\u0435 \u0441\u0430\u0439\u0442\u0430 \u0438 \u0434\u0430\u043B\u044C\u043D\u0435\u0439\u0448\u0438\u0435 \u043F\u0435\u0440\u0435\u043D\u0430\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u044F \u043D\u0435 \u043F\u0440\u043E\u0432\u0435\u0440\u0435\u043D\u044B. \u041D\u0435 \u0432\u0432\u043E\u0434\u0438\u0442\u0435 \u043F\u0430\u0440\u043E\u043B\u044C Mango ID \u043D\u0430 \u043D\u0435\u0437\u043D\u0430\u043A\u043E\u043C\u043E\u043C \u0441\u0430\u0439\u0442\u0435."),
            h("div", { class: "link-check-actions" },
                h("a", { class: "link-check-back", href: "/" }, "\u041E\u0441\u0442\u0430\u0442\u044C\u0441\u044F \u0432 SocialNet"),
                !result.blocked && h("a", { class: "primary", href: result.url, "data-link-approved": "true", target: "_blank", rel: "noopener noreferrer", referrerPolicy: "no-referrer" }, "\u041F\u0435\u0440\u0435\u0439\u0442\u0438 \u043D\u0430 \u0441\u0430\u0439\u0442 \u2197")),
            h("p", { class: "link-check-footnote" }, "\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u0432\u044B\u043F\u043E\u043B\u043D\u044F\u0435\u0442\u0441\u044F \u043D\u0430 \u0432\u0430\u0448\u0435\u043C \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435. \u0414\u043E \u043D\u0430\u0436\u0430\u0442\u0438\u044F \u00AB\u041F\u0435\u0440\u0435\u0439\u0442\u0438\u00BB \u0441\u0430\u0439\u0442 \u043D\u0435 \u043E\u0442\u043A\u0440\u044B\u0432\u0430\u0435\u0442\u0441\u044F.")));
}

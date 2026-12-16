import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { checkLink } from "./link-safety.js";
import { linkCheckEnabled, setLinkCheckEnabled } from "./link-preferences.js";
import { ErrorLine } from "./ui.js";
export function LinkCheckPage() {
    const [hash, setHash] = useState(location.hash);
    const [attempt, setAttempt] = useState(0);
    const [paused, setPaused] = useState(false);
    const [state, setState] = useState("checking");
    const heading = useRef(null);
    useEffect(() => { const update = () => { setPaused(false); setHash(location.hash); }; window.addEventListener("hashchange", update); return () => window.removeEventListener("hashchange", update); }, []);
    let raw = "";
    try {
        raw = decodeURIComponent(hash.slice(1));
    }
    catch { /* The local validator rejects an empty destination. */ }
    const result = checkLink(raw);
    useEffect(() => {
        const previous = document.querySelector('meta[name="referrer"]');
        const old = previous?.content;
        const meta = previous || document.createElement("meta");
        meta.name = "referrer";
        meta.content = "no-referrer";
        if (!previous)
            document.head.appendChild(meta);
        return () => { if (previous)
            meta.content = old || "";
        else
            meta.remove(); };
    }, []);
    useEffect(() => {
        const controller = new AbortController();
        let canceled = false;
        let redirect;
        const timeout = setTimeout(() => controller.abort(), 10000);
        heading.current?.focus();
        const open = () => { setState("opening"); redirect = setTimeout(() => { if (!canceled)
            location.replace(result.url); }, 800); };
        if (result.blocked)
            setState("blocked");
        else if (paused)
            setState("paused");
        else if (!linkCheckEnabled())
            open();
        else {
            setState("checking");
            void (async () => {
                try {
                    const response = await fetch("/api/v1/links/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: result.url }), credentials: "same-origin", cache: "no-store", signal: controller.signal });
                    if (!response.ok)
                        throw new Error("check unavailable");
                    const data = await response.json();
                    if (canceled)
                        return;
                    if (data.status === "blocked")
                        setState("blocked");
                    else if (data.status !== "no_known_threats")
                        setState("unavailable");
                    else if (result.reasons.length)
                        setState("warning");
                    else
                        open();
                }
                catch {
                    if (!canceled)
                        setState("unavailable");
                }
                finally {
                    clearTimeout(timeout);
                }
            })();
        }
        return () => { canceled = true; controller.abort(); clearTimeout(timeout); if (redirect)
            clearTimeout(redirect); };
    }, [raw, attempt, paused]);
    const titles = { checking: "Проверяем ссылку…", opening: "Открываем сайт…", blocked: "Переход заблокирован", warning: "Проверьте адрес сайта", unavailable: "Проверка временно недоступна", paused: "Переход отменён" };
    return h("main", { class: "link-check", id: "main" },
        h("section", { class: "link-check-card", "data-state": result.blocked ? "blocked" : state, "aria-labelledby": "link-check-title" },
            h("a", { class: "link-check-brand", href: "/" },
                h("span", { class: "brand-mark", "aria-hidden": "true" }, "S"),
                "socialnet"),
            h("div", { class: "link-check-layout" },
                h("div", { class: "link-check-portrait", "aria-hidden": "true" },
                    h("img", { src: "/static/link-bengal.webp", width: "480", height: "480", alt: "", fetchpriority: "high" })),
                h("div", { class: "link-check-info" },
                    h("p", { class: "link-check-eyebrow" }, "\u0412\u043D\u0435\u0448\u043D\u044F\u044F \u0441\u0441\u044B\u043B\u043A\u0430"),
                    h("h1", { ref: heading, tabIndex: -1, id: "link-check-title", "aria-live": "polite" }, titles[result.blocked ? "blocked" : state]),
                    result.host && h("div", { class: "link-check-address" },
                        h("small", null, "\u0410\u0434\u0440\u0435\u0441 \u0441\u0430\u0439\u0442\u0430"),
                        h("strong", { dir: "ltr" }, result.host),
                        h("details", null,
                            h("summary", null, "\u041F\u043E\u043B\u043D\u0430\u044F \u0441\u0441\u044B\u043B\u043A\u0430"),
                            h("code", { dir: "ltr" }, result.url))),
                    result.reasons.length > 0 && h("ul", { class: "link-check-warnings" }, result.reasons.map(reason => h("li", { key: reason }, reason))),
                    state === "checking" && h("p", null, "\u0421\u0432\u0435\u0440\u044F\u0435\u043C \u0430\u0434\u0440\u0435\u0441 \u0441 \u0431\u0430\u0437\u043E\u0439 \u0438\u0437\u0432\u0435\u0441\u0442\u043D\u044B\u0445 \u0444\u0438\u0448\u0438\u043D\u0433\u043E\u0432\u044B\u0445 \u0441\u0441\u044B\u043B\u043E\u043A. \u041F\u043E\u0441\u043B\u0435 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0438 \u0441\u0430\u0439\u0442 \u043E\u0442\u043A\u0440\u043E\u0435\u0442\u0441\u044F \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438."),
                    state === "opening" && h("p", null, linkCheckEnabled() ? "Совпадений в базе не найдено. Переходим на сайт." : "Проверка отключена в настройках этого браузера. Переходим на сайт."),
                    state === "blocked" && !result.blocked && h("p", null, "\u0410\u0434\u0440\u0435\u0441 \u043D\u0430\u0439\u0434\u0435\u043D \u0432 \u0431\u0430\u0437\u0435 \u0444\u0438\u0448\u0438\u043D\u0433\u043E\u0432\u044B\u0445 \u0441\u0441\u044B\u043B\u043E\u043A. \u0410\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438\u0439 \u043F\u0435\u0440\u0435\u0445\u043E\u0434 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D."),
                    state === "unavailable" && h("p", null, "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u043F\u043E\u043B\u0443\u0447\u0438\u0442\u044C \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0438. \u0410\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438\u0439 \u043F\u0435\u0440\u0435\u0445\u043E\u0434 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043B\u0435\u043D."),
                    h("div", { class: "link-check-actions" },
                        h("a", { class: "link-check-back", href: "/" }, "\u041E\u0441\u0442\u0430\u0442\u044C\u0441\u044F \u0432 SocialNet"),
                        (state === "opening" || state === "checking") && h("button", { onClick: () => setPaused(true) }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u043F\u0435\u0440\u0435\u0445\u043E\u0434"),
                        state === "unavailable" && h("button", { onClick: () => { setPaused(false); setAttempt(n => n + 1); } }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0443"),
                        !result.blocked && ["warning", "unavailable", "paused"].includes(state) && h("a", { class: "link-check-go", href: result.url, "data-link-approved": "true", target: "_blank", rel: "noopener noreferrer", referrerPolicy: "no-referrer" },
                            "\u041F\u0435\u0440\u0435\u0439\u0442\u0438 \u043D\u0430 \u0441\u0430\u0439\u0442",
                            h("svg", { "aria-hidden": "true", width: "15", height: "15", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.7", strokeLinecap: "round", strokeLinejoin: "round" },
                                h("path", { d: "M4 12 12 4M4 4h8v8" })))),
                    h("p", { class: "link-check-footnote" },
                        "\u0411\u0430\u0437\u0430: Phishing.Database. \u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u0438\u0437\u0432\u0435\u0441\u0442\u043D\u044B\u0445 \u0444\u0438\u0448\u0438\u043D\u0433\u043E\u0432\u044B\u0445 \u0430\u0434\u0440\u0435\u0441\u043E\u0432 \u043D\u0435 \u0441\u043A\u0430\u043D\u0438\u0440\u0443\u0435\u0442 \u0444\u0430\u0439\u043B\u044B \u0438 \u0441\u043E\u0434\u0435\u0440\u0436\u0438\u043C\u043E\u0435 \u0441\u0430\u0439\u0442\u0430. ",
                        h("a", { href: "/settings?tab=security" }, "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0438"))))));
}
export function LinkSecuritySetting() {
    const [enabled, setEnabled] = useState(linkCheckEnabled);
    const [error, setError] = useState(null);
    return h("section", null,
        h("h3", null, "\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u0441\u0441\u044B\u043B\u043E\u043A"),
        h("label", { class: "row" },
            h("input", { type: "checkbox", checked: enabled, onChange: e => { const value = e.currentTarget.checked; try {
                    setLinkCheckEnabled(value);
                    setEnabled(value);
                    setError(null);
                }
                catch (err) {
                    setError(err);
                } } }),
            "\u041F\u0440\u043E\u0432\u0435\u0440\u044F\u0442\u044C \u0432\u043D\u0435\u0448\u043D\u0438\u0435 \u0441\u0441\u044B\u043B\u043A\u0438 \u043F\u0435\u0440\u0435\u0434 \u043F\u0435\u0440\u0435\u0445\u043E\u0434\u043E\u043C"),
        h("p", { class: "muted" }, "\u041F\u043E\u0441\u043B\u0435 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0438 \u043F\u043E \u0431\u0430\u0437\u0435 \u0438\u0437\u0432\u0435\u0441\u0442\u043D\u044B\u0445 \u0444\u0438\u0448\u0438\u043D\u0433\u043E\u0432\u044B\u0445 \u0441\u0441\u044B\u043B\u043E\u043A \u0441\u0430\u0439\u0442 \u043E\u0442\u043A\u0440\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438. \u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0430 \u0434\u0435\u0439\u0441\u0442\u0432\u0443\u0435\u0442 \u0432 \u044D\u0442\u043E\u043C \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435."),
        h(ErrorLine, { error: error }));
}

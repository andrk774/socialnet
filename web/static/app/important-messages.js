import { h } from "../vendor/preact/index.js";
import { useState, useRef, useEffect } from "../vendor/preact/hooks.js";
import { get } from "./api.js";
import { translate as t, useLocale } from "./i18n.js";
import { on } from "./realtime.js";
import { ErrorLine, Time } from "./ui.js";
export function ImportantMessages() {
    useLocale();
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [rows, setRows] = useState([]);
    const [cursor, setCursor] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const seq = useRef(0);
    async function load(before) {
        const request = ++seq.current;
        setBusy(true);
        setError(null);
        try {
            const args = new URLSearchParams({ q: query.trim(), limit: "30" });
            if (before)
                args.set("before", String(before));
            const page = await get("/messages/important?" + args);
            if (request !== seq.current)
                return;
            setRows(old => before ? [...old, ...page.items] : page.items);
            setCursor(page.next_cursor);
        }
        catch (e) {
            if (request === seq.current)
                setError(e);
        }
        finally {
            if (request === seq.current)
                setBusy(false);
        }
    }
    useEffect(() => {
        if (!open)
            return;
        setRows([]);
        setCursor(null);
        setBusy(true);
        const reload = () => void load();
        const timer = window.setTimeout(reload, 200);
        const cleanup = ["message_star", "message_updated", "realtime_connected"].map(event => on(event, reload));
        window.addEventListener("focus", reload);
        return () => { seq.current++; clearTimeout(timer); cleanup.forEach(fn => fn()); window.removeEventListener("focus", reload); };
    }, [open, query]);
    return h("section", null,
        h("button", { class: "chip", "aria-expanded": open, onClick: () => setOpen(!open) },
            "\u2605 ",
            t("stars.title")),
        open && h("div", null,
            h("input", { type: "search", maxLength: 200, placeholder: t("stars.search"), "aria-label": t("stars.search"), value: query, onInput: e => setQuery(e.currentTarget.value) }),
            error && h("div", null,
                h(ErrorLine, { error: error }),
                h("button", { onClick: () => void load() }, t("stars.reload"))),
            busy && h("p", { role: "status" }, t("stars.loading")),
            !busy && !error && !rows.length && h("p", null, t("stars.empty")),
            h("ul", { class: "conv-list" }, rows.map(m => h("li", { key: m.id },
                h("a", { class: "conv", href: `/im/${m.conversation_id}?message=${m.id}` },
                    h("span", { class: "conv-main" },
                        h("strong", { class: "conv-title" }, m.conversation_title),
                        h("span", { class: "muted conv-last" }, m.encrypted ? t("stars.encrypted") : m.body || t("chat.attachment"))),
                    h(Time, { iso: m.created_at }))))),
            cursor && h("button", { disabled: busy, onClick: () => void load(cursor) }, t("stars.more"))));
}

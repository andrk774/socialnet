import { suggest } from "./trail-guide.js";
import { h } from "../vendor/preact/index.js";
import { useState, useEffect } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { useLoad, ErrorLine } from "./ui.js";
import { translate as t, useLocale } from "./i18n.js";
const changed = "sn-reminder";
export function Calendar({ community, due = false }) {
    const locale = useLocale();
    const path = due ? "/events/due" : community ? `/communities/${community}/events` : "/events";
    const [items, setItems] = useState([]);
    const [error, setError] = useState(null);
    useEffect(() => {
        let seq = 0;
        setItems([]);
        async function reload() {
            if (document.hidden)
                return;
            const request = ++seq;
            try {
                const data = await get(path);
                if (request === seq) {
                    setItems(data.items ?? []);
                    setError(null);
                }
            }
            catch (e) {
                if (request === seq) {
                    setItems([]);
                    setError(e);
                }
            }
        }
        void reload();
        const timer = window.setInterval(reload, 60000);
        document.addEventListener("visibilitychange", reload);
        window.addEventListener(changed, reload);
        return () => { seq++; clearInterval(timer); document.removeEventListener("visibilitychange", reload); window.removeEventListener(changed, reload); };
    }, [path]);
    if (due && !items.length)
        return null;
    const day = (e) => new Date(e.starts_at).toLocaleDateString(locale, { dateStyle: "full" });
    return h("section", { class: "card", "aria-live": "polite" },
        h("h2", null, t(due ? "calendar.soon" : community ? "calendar.group" : "calendar.mine")),
        h(ErrorLine, { error: error }),
        !due && items.length > 0 && h(EventGuide, { items: items }),
        !items.length && !error && h("p", null, t("calendar.empty")),
        items.map((e, i) => h("div", { key: e.id },
            (!i || day(items[i - 1]) !== day(e)) && h("h3", null, day(e)),
            h("a", { href: "/events/" + e.id },
                h("time", { dateTime: e.starts_at }, new Date(e.starts_at).toLocaleTimeString(locale, { timeStyle: "short" })),
                " \u00B7 ",
                e.title))));
}
export function Reminder({ id }) {
    useLocale();
    const path = `/events/${id}/reminder`;
    const data = useLoad(() => get(path), [path]);
    const [busy, setBusy] = useState(false), [error, setError] = useState(null);
    async function save(minutes) {
        setBusy(true);
        setError(null);
        try {
            await put(path, { minutes });
            data.reload();
            window.dispatchEvent(new Event(changed));
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    const value = data.data?.minutes;
    return h("div", null,
        h(ErrorLine, { error: error || data.error }),
        value !== undefined && h("label", null,
            t("calendar.before"),
            " ",
            h("select", { disabled: busy, value: value, onChange: e => void save(+e.currentTarget.value) }, [...new Set([0, 5, 15, 30, 60, 120, 1440, 10080, value])].sort((a, b) => a - b).map(n => h("option", { value: n }, n || t("calendar.off"))))));
}
function EventGuide({ items }) {
    const [words, find] = useState(""), [day, when] = useState(""), [kind, type] = useState(""), [places, group] = useState(0), [free, avoid] = useState(false);
    const results = suggest(items, { words, day, places, free, kind });
    return h("details", { "data-trip": "suggest" },
        h("summary", null,
            h("b", null, "\u041F\u043E\u0434\u043E\u0431\u0440\u0430\u0442\u044C \u0441\u043E\u0431\u044B\u0442\u0438\u0435"),
            " \u00B7 ",
            results.length,
            " \u0438\u0437 ",
            items.length),
        h("p", null, "\u041F\u043E\u0434\u0431\u043E\u0440 \u043F\u043E \u043E\u0442\u043A\u0440\u044B\u0442\u043E\u043C\u0443 \u043A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044E. \u0412\u044B\u0448\u0435 \u0438\u0434\u0443\u0442 \u0441\u043E\u0432\u043F\u0430\u0434\u0435\u043D\u0438\u044F \u0432 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0438, \u0437\u0430\u0442\u0435\u043C \u0431\u043B\u0438\u0436\u0430\u0439\u0448\u0438\u0435 \u0441\u043E\u0431\u044B\u0442\u0438\u044F. \u0417\u0430\u043D\u044F\u0442\u043E\u0441\u0442\u044C \u0443\u0447\u0438\u0442\u044B\u0432\u0430\u0435\u0442 \u043E\u0442\u043C\u0435\u0442\u043A\u0438 \u00AB\u0418\u0434\u0443\u00BB. \u0411\u0435\u0437 \u0432\u0440\u0435\u043C\u0435\u043D\u0438 \u043E\u043A\u043E\u043D\u0447\u0430\u043D\u0438\u044F \u0441\u0447\u0438\u0442\u0430\u0435\u043C \u0432\u0441\u0442\u0440\u0435\u0447\u0443 \u0447\u0430\u0441\u043E\u0432\u043E\u0439."),
        h("label", null,
            "\u041C\u0435\u0441\u0442\u043E, \u0438\u043D\u0442\u0435\u0440\u0435\u0441 \u0438\u043B\u0438 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u043E",
            h("input", { type: "search", maxLength: 150, placeholder: "\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440, \u043E\u0437\u0435\u0440\u043E, \u043C\u0443\u0437\u044B\u043A\u0430", value: words, onInput: e => find(e.currentTarget.value) })),
        h("label", null,
            "\u0422\u0438\u043F \u0441\u043E\u0431\u044B\u0442\u0438\u044F",
            h("select", { value: kind, onChange: e => type(e.currentTarget.value) },
                h("option", { value: "" }, "\u041B\u044E\u0431\u043E\u0439"),
                h("option", { value: "hike" }, "\u041F\u043E\u0445\u043E\u0434"),
                h("option", { value: "event" }, "\u0412\u0441\u0442\u0440\u0435\u0447\u0430"))),
        h("label", null,
            "\u041A\u043E\u0433\u0434\u0430",
            h("input", { type: "date", value: day, onInput: e => when(e.currentTarget.value) })),
        h("label", null,
            "\u041C\u0435\u0441\u0442 \u0434\u043B\u044F \u0433\u0440\u0443\u043F\u043F\u044B",
            h("select", { value: places, onChange: e => group(+e.currentTarget.value) }, [0, 1, 2, 3, 4, 5, 6, 8, 10].map(n => h("option", { value: n }, n || "Неважно")))),
        h("label", null,
            h("input", { type: "checkbox", checked: free, onChange: e => avoid(e.currentTarget.checked) }),
            " \u0411\u0435\u0437 \u0441\u043E\u0432\u043F\u0430\u0434\u0435\u043D\u0438\u0439 \u043F\u043E \u0432\u0440\u0435\u043C\u0435\u043D\u0438"),
        h("button", { type: "button", onClick: () => { find(""); when(""); type(""); group(0); avoid(false); } }, "\u0421\u0431\u0440\u043E\u0441\u0438\u0442\u044C \u043F\u043E\u0434\u0431\u043E\u0440"),
        !results.length && h("p", null, "\u041F\u043E\u043F\u0440\u043E\u0431\u0443\u0439\u0442\u0435 \u0434\u0440\u0443\u0433\u0443\u044E \u0434\u0430\u0442\u0443 \u0438\u043B\u0438 \u043C\u0435\u043D\u044C\u0448\u0435 \u0443\u0441\u043B\u043E\u0432\u0438\u0439."),
        results.map(({ e, overlap, hits }) => h("article", { key: e.id },
            h("a", { href: "/events/" + e.id }, e.title),
            " \u00B7 ",
            new Date(e.starts_at).toLocaleString("ru", { dateStyle: "medium", timeStyle: "short" }),
            h("p", null, [e.place, hits.length ? "Совпало · " + hits.join(", ") : "", e.capacity != null ? "Мест · " + Math.max(0, e.capacity - (e.going_count || 0)) : "", overlap ? "Есть пересечение с вашей встречей" : ""].filter(Boolean).join(" · ")))));
}

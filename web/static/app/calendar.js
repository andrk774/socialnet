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

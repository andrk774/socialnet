import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post, put } from "./api.js";
import { translate as t, useLocale } from "./i18n.js";
import { can, me, setMe, useMe } from "./session.js";
import { ErrorLine, Loading, Time, useLoad } from "./ui.js";
const endpoint = "/search/history";
export function rememberSearch(input) {
    const query = input.trim();
    const size = Array.from(query).length;
    if (me()?.search_history_enabled && size >= 2 && size <= 64) {
        // Search stays available if the optional history service is offline.
        void post(endpoint, { query }).catch(() => { });
    }
}
function HistoryList({ path }) {
    const { data, error } = useLoad(() => get(path), [path]);
    if (error)
        return h(ErrorLine, { error: error });
    if (!data)
        return h(Loading, null);
    if (!data.items.length)
        return h("p", { class: "muted" }, t("history.empty"));
    return h("ol", { class: "staff-records", style: { maxHeight: "21rem", overflow: "auto", overflowWrap: "anywhere" } }, data.items.map((item, i) => h("li", { key: i },
        h("strong", { dir: "auto" }, item.query),
        " ",
        h(Time, { iso: item.created_at }))));
}
export function SearchHistorySettings() {
    useLocale();
    const user = useMe();
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const [open, setOpen] = useState(() => new URLSearchParams(location.search).get("history") === "1");
    if (!user)
        return null;
    const enabled = !!user.search_history_enabled;
    async function change() {
        if (busy || (enabled && !confirm(t("history.confirm"))))
            return;
        setBusy(true);
        setError(null);
        try {
            await put(endpoint, { enabled: !enabled });
            const current = me();
            if (current && current.id === user?.id)
                setMe({ ...current, search_history_enabled: !enabled });
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("details", { open: open, class: "search-section", onToggle: e => setOpen(e.currentTarget.open) },
        h("summary", null,
            t("history.title"),
            " \u00B7 ",
            t(enabled ? "history.on" : "history.off")),
        h("p", { class: "muted" }, t("history.notice")),
        h("button", { class: "ghost", disabled: busy, onClick: change }, t(enabled ? "history.stop" : "history.start")),
        h(ErrorLine, { error: error }),
        open && enabled && h(HistoryList, { key: user.id, path: endpoint }));
}
export function SearchStatistics() {
    const user = useMe();
    if (user?.role !== "admin" || !can("users.read"))
        return null;
    return h(SearchTotals, { key: user.id });
}
function SearchTotals() {
    const english = useLocale() === "en";
    const { data, error } = useLoad(() => get("/staff/search/statistics"), []);
    return h("section", { class: "search-section", "aria-labelledby": "search-totals" },
        h("h3", { id: "search-totals" }, english ? "Saved searches · 30 days" : "Сохранённые запросы · 30 дней"),
        error ? h(ErrorLine, { error: error }) : !data ? h(Loading, null) : data.suppressed ?
            h("p", { class: "muted" }, english ? "Too few accounts to show anonymous totals." : "Недостаточно аккаунтов для обезличенной статистики.") :
            h("p", null,
                h("strong", null,
                    data.searches_min,
                    "+"),
                " ",
                english ? "searches" : "запросов",
                " \u00B7 ",
                h("strong", null,
                    data.accounts_min,
                    "+"),
                " ",
                english ? "accounts" : "аккаунтов"),
        h("p", { class: "muted" }, english ? "Site-wide figures. Groups smaller than five are hidden. Totals are rounded down to multiples of five." :
            "По всему сайту. Группы меньше пяти аккаунтов скрыты. Итоги округлены вниз до кратного пяти."));
}

import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { del, get, post, put } from "./api.js";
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
const reviews = "/staff/private/reviews";
function revoke(review) { return del(reviews + "/" + review.id); }
export function AdminSearchHistory({ id }) {
    useLocale();
    const user = useMe();
    if (user?.role !== "admin" || !can("users.read") || !can("private.search.read"))
        return null;
    return h(ReviewForm, { key: user.id + ":" + id, id: id });
}
function ReviewForm({ id }) {
    const active = useRef(null);
    const mounted = useRef(true);
    const [review, setReview] = useState(null);
    const [reason, setReason] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    useEffect(() => () => {
        mounted.current = false;
        if (active.current)
            void revoke(active.current).catch(() => { });
    }, []);
    useEffect(() => {
        if (!review)
            return;
        const timer = setTimeout(() => {
            active.current = null;
            setReview(null);
        }, Math.max(0, Date.parse(review.expires_at) - Date.now()));
        return () => clearTimeout(timer);
    }, [review]);
    async function open(e) {
        e.preventDefault();
        if (busy || reason.trim().length < 10)
            return;
        setBusy(true);
        setError(null);
        try {
            const r = await post(reviews, { subject_id: id, scope: "search", reason: reason.trim() });
            if (!mounted.current || r.subject_id !== id) {
                await revoke(r);
                return;
            }
            active.current = r;
            setReason("");
            setReview(r);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    async function close() {
        if (!active.current)
            return;
        const r = active.current;
        active.current = null;
        setReview(null);
        try {
            await revoke(r);
        }
        catch (e) {
            setError(e);
        }
    }
    return h("section", { class: "staff-panel" },
        h("h3", null, t("history.title")),
        h(ErrorLine, { error: error }),
        review ? h("div", null,
            h("button", { class: "ghost", onClick: close }, t("history.close")),
            h(HistoryList, { key: review.id, path: reviews + "/" + review.id + "/search" })) : h("form", { class: "staff-review-form", onSubmit: open },
            h("p", { class: "muted" }, t("history.audit")),
            h("label", null,
                t("history.reason"),
                h("textarea", { required: true, minLength: 10, maxLength: 1000, value: reason, onInput: e => setReason(e.currentTarget.value) })),
            h("button", { class: "primary", disabled: busy || reason.trim().length < 10 }, t("history.view"))));
}

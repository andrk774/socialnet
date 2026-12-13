import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { translate as t, useLocale } from "./i18n.js";
import { ErrorLine } from "./ui.js";
export function MessageTrash({ id, restore }) {
    const locale = useLocale();
    const [rows, setRows] = useState([]);
    const [cursor, setCursor] = useState(0);
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState(null);
    async function load(before = 0) {
        setBusy(true);
        setError(null);
        try {
            const page = await get(`/conversations/${id}/trash?before=${before}`);
            setRows(old => before ? [...old, ...page.items] : page.items);
            setCursor(page.more ? page.items.at(-1)?.id || 0 : 0);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    useEffect(() => { void load(); }, [id]);
    async function recover(row) {
        if (busy || !confirm(t("trash.confirm")))
            return;
        setBusy(true);
        setError(null);
        try {
            const msg = await post(`/conversations/${id}/messages/${row.id}/restore`, {});
            restore(msg);
            setRows(old => old.filter(x => x.id !== row.id));
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("div", { class: "stack", "aria-busy": busy },
        h("p", null, t("trash.hint")),
        h(ErrorLine, { error: error }),
        !!error && h("button", { disabled: busy, onClick: () => void load() }, t("trash.reload")),
        !busy && !error && !rows.length && !cursor && h("p", null, t("trash.empty")),
        rows.map(row => h("article", { key: row.id, class: "card" },
            h("p", { class: "staff-message-text" }, row.encrypted ? t("trash.secret") : row.body),
            h("p", null, t("trash.files", { count: row.files })),
            h("small", null, t("trash.until", { time: new Date(row.expires_at).toLocaleString(locale) })),
            h("div", null,
                h("button", { class: "primary", disabled: busy, onClick: () => void recover(row) }, t("trash.restore"))))),
        !!cursor && h("button", { disabled: busy, onClick: () => void load(cursor) }, t("trash.more")));
}

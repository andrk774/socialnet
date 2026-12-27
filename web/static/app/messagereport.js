import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { post } from "./api.js";
import { ErrorLine } from "./ui.js";
const reasons = ["Спам или реклама", "Оскорбления или угрозы", "Чужие личные данные", "Мошенничество", "Незаконный контент", "Другое"];
import { translate as t } from "./i18n.js";
export function MessageReport({ id, encrypted = false }) {
    const [share, setShare] = useState(false), [excerpt, setExcerpt] = useState("");
    const [open, setOpen] = useState(false), [reason, setReason] = useState(reasons[0]), [details, setDetails] = useState(""), [busy, setBusy] = useState(false), [sent, setSent] = useState(0), [error, setError] = useState(null);
    const dialog = useRef(null), trigger = useRef(null);
    useEffect(() => { if (!document.getElementById("message-report-styles")) {
        const link = document.createElement("link");
        link.id = "message-report-styles";
        link.rel = "stylesheet";
        link.href = "/static/message-reports.css";
        document.head.append(link);
    } }, []);
    useEffect(() => { if (open && !dialog.current?.open)
        dialog.current?.showModal(); }, [open]);
    function close() { dialog.current?.close(); }
    async function submit(e) { e.preventDefault(); if (busy || (share && !excerpt.trim()))
        return; const text = reason === "Другое" ? details.trim() : reason + (details.trim() ? ": " + details.trim() : ""); if (!text)
        return; setBusy(true); setError(null); try {
        const receipt = await post("/reports", { target_type: "message", target_id: id, reason: text, ...(encrypted && share ? { share_excerpt: true, submitted_excerpt: excerpt.trim() } : {}) });
        setSent(receipt.id);
        close();
    }
    catch (err) {
        setError(err);
    }
    finally {
        setBusy(false);
    } }
    return h(Fragment, null,
        h("button", { ref: trigger, type: "button", class: "message-report-icon", "aria-label": sent ? "Жалоба на сообщение отправлена" : "Пожаловаться на сообщение", title: sent ? "Жалоба отправлена" : "Пожаловаться", disabled: !!sent, onClick: () => setOpen(true) },
            h("svg", { viewBox: "0 0 24 24", "aria-hidden": "true", focusable: "false", width: "20", height: "20", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" },
                h("path", { d: "M8 3h8l5 5v8l-5 5H8l-5-5V8Z" }),
                sent ? h("path", { d: "m7 12 3 3 7-7" }) : h(Fragment, null,
                    h("path", { d: "M12 7.5v5" }),
                    h("circle", { cx: "12", cy: "16.5", r: "1", fill: "currentColor", stroke: "none" })))),
        sent > 0 && h("span", { class: "muted", role: "status" },
            "\u0416\u0430\u043B\u043E\u0431\u0430 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0430 \u043C\u043E\u0434\u0435\u0440\u0430\u0442\u043E\u0440\u0430\u043C. ",
            h("a", { href: "/reports/mine" },
                "\u2116",
                sent,
                " \u00B7 \u0421\u0442\u0430\u0442\u0443\u0441")),
        open && h("dialog", { ref: dialog, class: "message-report-dialog", "aria-label": "\u041F\u043E\u0436\u0430\u043B\u043E\u0432\u0430\u0442\u044C\u0441\u044F \u043D\u0430 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435", onCancel: e => { e.preventDefault(); close(); }, onClose: () => { setShare(false); setExcerpt(""); setOpen(false); trigger.current?.focus(); }, onClick: e => { if (e.target === dialog.current)
                close(); } },
            h("form", { onSubmit: submit },
                h("h2", null, "\u041F\u043E\u0436\u0430\u043B\u043E\u0432\u0430\u0442\u044C\u0441\u044F \u043D\u0430 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435"),
                h("p", null, t("report.hint")),
                h("label", null,
                    "\u041F\u0440\u0438\u0447\u0438\u043D\u0430",
                    h("select", { "aria-label": "\u041F\u0440\u0438\u0447\u0438\u043D\u0430", value: reason, disabled: busy, onChange: e => setReason(e.currentTarget.value) }, reasons.map(r => h("option", { key: r }, r)))),
                h("label", null,
                    "\u041F\u043E\u0434\u0440\u043E\u0431\u043D\u043E\u0441\u0442\u0438",
                    reason !== "Другое" && " (необязательно)",
                    h("textarea", { required: reason === "Другое", maxLength: 900, rows: 3, disabled: busy, value: details, onInput: e => setDetails(e.currentTarget.value) })),
                encrypted && h("fieldset", { disabled: busy },
                    h("label", null,
                        h("input", { type: "checkbox", checked: share, onChange: e => { setShare(e.currentTarget.checked); setExcerpt(""); } }),
                        t("report.consent")),
                    share && h("label", null,
                        t("report.excerpt"),
                        h("textarea", { required: true, rows: 5, maxLength: 4000, value: excerpt, onInput: e => setExcerpt(e.currentTarget.value) }))),
                h(ErrorLine, { error: error }),
                h("div", { class: "message-report-buttons" },
                    h("button", { type: "button", class: "ghost", onClick: close }, "\u041E\u0442\u043C\u0435\u043D\u0430"),
                    h("button", { type: "submit", class: "primary", disabled: busy || (share && !excerpt.trim()) || (reason === "Другое" && !details.trim()) }, busy ? "Отправка…" : "Отправить жалобу")))));
}

import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get } from "./api.js";
import { translate as t, useLocale } from "./i18n.js";
async function checks(mango, signal) {
    const rows = [];
    function read(name, path, describe, target) {
        rows.push(get(path, signal).then(v => ({ name, status: describe(v), target }))
            .catch(() => ({ name, status: "unknown", target })));
    }
    read("site", "/admin/site", s => {
        const url = new URL(s.public_url);
        return url.protocol === "https:" && s.cookie_secure ? "https" : "siteCheck";
    }, "site");
    read("mail", "/admin/smtp", s => s.host && s.port && s.sender && (!s.username || s.password_set) ? "configured" : "missing", "mail");
    read("calls", "/admin/turn", s => s.enabled && s.turn_url && s.secret_set ? "configured" : "missing", "calls");
    read("search", "/admin/ai", s => {
        if (s.rag_mode === "off")
            return "off";
        if (s.rag_local)
            return "local";
        if (s.mode === "off" || !s.text_model || !s.key_set)
            return "noModel";
        return s.mode === "gateway" ? "gateway" : "direct";
    }, "search");
    if (mango)
        read("login", "/auth/providers", s => s.providers.some(p => p.id === "mango") ? "listed" : "noLogin");
    return Promise.all(rows);
}
export function Setup() {
    useLocale();
    const [mode, setMode] = useState("local");
    const [step, setStep] = useState(0);
    const [run, setRun] = useState(0);
    const [rows, setRows] = useState([]);
    useEffect(() => {
        if (!run)
            return;
        const c = new AbortController();
        void checks(mode === "mango", c.signal).then(next => { if (!c.signal.aborted)
            setRows(next); });
        return () => c.abort();
    }, [mode, run]);
    function start() { setRows([]); setStep(0); setRun(n => n + 1); }
    const summary = step === rows.length;
    return h("section", { class: "music-panel", id: "quick-setup" },
        h("h2", null, t("setup.title")),
        h("p", null, t("setup.description")),
        h("div", { class: "row" },
            h("label", null,
                t("setup.plan"),
                " ",
                h("select", { value: mode, onChange: e => {
                        setMode(e.currentTarget.value === "mango" ? "mango" : "local");
                        setRows([]);
                        setRun(0);
                        setStep(0);
                    } },
                    h("option", { value: "local" }, t("setup.standalone")),
                    h("option", { value: "mango" }, t("setup.joined")))),
            h("button", { type: "button", onClick: start }, t(run ? "setup.refresh" : "setup.start"))),
        h("p", { class: "muted" }, t(mode === "local" ? "setup.localHelp" : "setup.mangoHelp")),
        h("div", { "aria-live": "polite" }, run > 0 && (rows.length === 0 ? t("setup.loading") : h("div", null,
            h("h3", null, summary ? t("setup.summary") : t("setup.progress", { step: step + 1, total: rows.length })),
            (summary ? rows : [rows[step]]).map(row => h("div", { key: row.name },
                h("strong", null, t("setup." + row.name)),
                h("p", null, t("setup." + row.status)),
                row.target && h("button", { type: "button", class: "ghost", onClick: () => {
                        const el = document.getElementById("config-" + row.target);
                        el?.scrollIntoView({ block: "start" });
                        el?.focus({ preventScroll: true });
                    } }, t("setup.edit")))),
            h("div", { class: "row" },
                h("button", { type: "button", class: "ghost", disabled: !step, onClick: () => setStep(step - 1) }, t("setup.back")),
                !summary && h("button", { type: "button", onClick: () => setStep(step + 1) }, t(step === rows.length - 1 ? "setup.summary" : "setup.next")))))));
}

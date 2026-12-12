import { h, Fragment } from "../vendor/preact/index.js";
import { useState, useEffect } from "../vendor/preact/hooks.js";
import { get, post, saveFile } from "./api.js";
import { ErrorLine } from "./ui.js";
import { translate as t, useLocale } from "./i18n.js";
export function CommunityAnswers({ id }) {
    useLocale();
    const [status, setStatus] = useState({});
    useEffect(() => { void get("/ai/status").then(setStatus).catch(() => { }); }, []);
    const [query, setQuery] = useState(""), [ai, setAI] = useState(false);
    const [result, setResult] = useState(null);
    const [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const [trip, setTrip] = useState([]);
    async function plan() {
        if (busy)
            return;
        setBusy(true);
        setTrip([]);
        setResult(null);
        setError(null);
        try {
            const parts = [];
            for (const name of ["route", "gear", "rules"]) {
                const data = await post(`/communities/${id}/answers`, { query: (query.trim().slice(0, 200) + " " + t("answers." + name)).trim(), ai: false });
                const topic = { route: /маршрут|старт|троп|трек|путь|route|trail|start|hike/iu, gear: /снаряж|взять|палатк|рюкза|вещи|экипиров|equipment|pack|gear|tent/iu, rules: /правил|безопас|регламент|запрет|rules|safety|policy/iu }[name];
                data.sources = data.sources.filter(s => topic.test(s.text));
                parts.push({ name, data });
            }
            setTrip(parts);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    async function find() {
        if (busy)
            return;
        setTrip([]);
        setBusy(true);
        setError(null);
        setResult(null);
        try {
            setResult(await post(`/communities/${id}/answers`, { query, ai }));
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    if (status.community_search === false)
        return null;
    return h("details", { class: "card" },
        h("summary", null, t("answers.title")),
        h("form", { class: "stack", onSubmit: e => { e.preventDefault(); void find(); } },
            h("input", { type: "search", required: true, minLength: 2, maxLength: 300, value: query, disabled: busy, placeholder: t("answers.question"), onInput: e => { setQuery(e.currentTarget.value); setResult(null); setTrip([]); } }),
            status.community_ai && h("label", null,
                h("input", { type: "checkbox", checked: ai, disabled: busy, onChange: e => { setAI(e.currentTarget.checked); setResult(null); setTrip([]); } }),
                " ",
                t("answers.consent")),
            h("button", { disabled: busy, class: "primary" }, t("answers.find")),
            h("button", { type: "button", disabled: busy, onClick: () => void plan() }, t("answers.trip"))),
        trip.length > 0 && h("section", { "aria-live": "polite" },
            h("p", null, t("answers.hint")),
            trip.map(({ name, data }) => h("section", null,
                h("h3", null, t("answers." + name)),
                !data.sources.length && h("p", null, t("answers.none")),
                data.sources.slice(0, 3).map(src => h("article", null,
                    src.kind === "document" ? h("button", { onClick: () => void saveFile(src.url, src.text.split("\n")[0]).catch(setError) }, t("answers.document")) : h("a", { href: src.url, target: "_blank", rel: "noopener" }, t("answers." + src.kind)),
                    name === "gear" ? h("label", null,
                        h("input", { type: "checkbox" }),
                        " ",
                        src.text) : h("blockquote", null, src.text)))))),
        h(ErrorLine, { error: error }),
        result && h("section", { "aria-live": "polite" },
            result.answer ? h("p", null, result.answer) : (ai || !result.sources.length) && h("p", null, t("answers.none")),
            result.metrics && h("small", null,
                t("answers.chunks"),
                " ",
                result.metrics.chunks,
                " \u00B7 ",
                t("answers.timing"),
                " ",
                result.metrics.latency_ms,
                " \u00B7 ",
                t("answers.budget"),
                " ",
                result.metrics.reserved_microusd / 1e6,
                result.metrics.estimated_usd != null && h(Fragment, null,
                    " \u00B7 ",
                    t("answers.estimate"),
                    " ",
                    result.metrics.estimated_usd.toFixed(7)),
                result.metrics.skipped > 0 && h(Fragment, null,
                    " \u00B7 ",
                    t("answers.skipped"),
                    " ",
                    result.metrics.skipped),
                result.metrics.quote_verified && h(Fragment, null,
                    " \u00B7 ",
                    t("answers.quote"))),
            result.sources.map((src, i) => h("article", { key: src.url + i },
                src.kind === "document" ? h("button", { class: "link", onClick: () => void saveFile(src.url, src.text.split("\n")[0]).catch(setError) }, t("answers.document")) :
                    h("a", { href: src.url, target: "_blank", rel: "noopener" }, t("answers." + src.kind)),
                h("blockquote", null, src.text)))));
}

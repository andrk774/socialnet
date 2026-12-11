import { h, Fragment } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { ErrorLine } from "./ui.js";
export function ViewCountsAdmin() {
    const [kind, setKind] = useState("post"), [target, setTarget] = useState("");
    const [counter, setCounter] = useState(null), [path, setPath] = useState("");
    const [delta, setDelta] = useState("100"), [reason, setReason] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(null), [notice, setNotice] = useState("");
    const amount = Number(delta), valid = /^\d+$/.test(delta) && Number.isSafeInteger(amount) && amount > 0 && amount <= 1e9;
    async function open() { if (busy)
        return; setBusy(true); setError(null); setCounter(null); setNotice(""); try {
        const p = `/admin/view-counts/${kind}/${encodeURIComponent(target.trim())}`;
        setCounter(await get(p));
        setPath(p);
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    async function change(direction) { if (!counter || busy || reason.trim().length < 10 || (!valid && direction !== 0))
        return; const adjustment = direction === 0 ? 0 : counter.adjustment + direction * amount; if (Math.abs(adjustment) > 1e9) {
        setNotice("Общая корректировка должна оставаться в пределах ±1 млрд.");
        return;
    } setBusy(true); setError(null); setNotice(""); try {
        setCounter(await put(path, { adjustment, revision: counter.revision, reason: reason.trim() }));
        setReason("");
        setNotice("Счётчик сохранён. Изменение записано в журнал.");
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    return h("section", { class: "view-counts-admin" },
        h("h2", null, "\u041F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u044B \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u043E\u0432"),
        h("p", { class: "muted" }, "\u041A\u043E\u0440\u0440\u0435\u043A\u0442\u0438\u0440\u043E\u0432\u043A\u0430 \u043C\u0435\u043D\u044F\u0435\u0442 \u043E\u0442\u043E\u0431\u0440\u0430\u0436\u0430\u0435\u043C\u043E\u0435 \u0447\u0438\u0441\u043B\u043E. \u0420\u0435\u0430\u043B\u044C\u043D\u044B\u0435 \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u044B, \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0438 \u0438 \u0430\u043D\u0430\u043B\u0438\u0442\u0438\u043A\u0430 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u044E\u0442\u0441\u044F \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E. \u041A\u043B\u0438\u043F \u0438 \u0441\u043E\u043E\u0442\u0432\u0435\u0442\u0441\u0442\u0432\u0443\u044E\u0449\u0435\u0435 \u0432\u0438\u0434\u0435\u043E \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u044E\u0442 \u043E\u0434\u0438\u043D \u0441\u0447\u0451\u0442\u0447\u0438\u043A."),
        h("form", { class: "row", onSubmit: e => { e.preventDefault(); void open(); } },
            h("label", null,
                "\u041C\u0430\u0442\u0435\u0440\u0438\u0430\u043B",
                h("select", { value: kind, disabled: busy, onChange: e => { setKind(e.currentTarget.value); setCounter(null); } },
                    h("option", { value: "post" }, "\u041F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044F"),
                    h("option", { value: "video" }, "\u0412\u0438\u0434\u0435\u043E"),
                    h("option", { value: "clip" }, "\u041A\u043B\u0438\u043F"))),
            h("label", null,
                "ID \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u0430",
                h("input", { value: target, maxLength: 36, disabled: busy, required: true, onInput: e => { setTarget(e.currentTarget.value); setCounter(null); } })),
            h("button", { class: "primary", disabled: busy || !target.trim() }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0441\u0447\u0451\u0442\u0447\u0438\u043A")),
        counter && h(Fragment, null,
            h("dl", { class: "view-counter-values" },
                h("div", null,
                    h("dt", null, "\u0420\u0435\u0430\u043B\u044C\u043D\u044B\u0435 \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u044B"),
                    h("dd", null, counter.actual.toLocaleString("ru"))),
                h("div", null,
                    h("dt", null, "\u041A\u043E\u0440\u0440\u0435\u043A\u0442\u0438\u0440\u043E\u0432\u043A\u0430"),
                    h("dd", null, counter.adjustment.toLocaleString("ru", { signDisplay: "always" }))),
                h("div", null,
                    h("dt", null, "\u041F\u043E\u043A\u0430\u0437\u0430\u043D\u043E \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F\u043C"),
                    h("dd", null, counter.displayed.toLocaleString("ru")))),
            h("label", null,
                "\u041A\u043E\u043B\u0438\u0447\u0435\u0441\u0442\u0432\u043E",
                h("input", { type: "number", min: "1", max: "1000000000", step: "1", value: delta, disabled: busy, onInput: e => setDelta(e.currentTarget.value) })),
            h("label", null,
                "\u041F\u0440\u0438\u0447\u0438\u043D\u0430 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F",
                h("textarea", { minLength: 10, maxLength: 1000, value: reason, disabled: busy, onInput: e => setReason(e.currentTarget.value), placeholder: "\u041D\u0435 \u043C\u0435\u043D\u0435\u0435 10 \u0441\u0438\u043C\u0432\u043E\u043B\u043E\u0432" })),
            h("div", { class: "row" },
                h("button", { class: "primary", disabled: busy || !valid || reason.trim().length < 10, onClick: () => void change(1) }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u044B"),
                h("button", { disabled: busy || !valid || reason.trim().length < 10, onClick: () => void change(-1) }, "\u0423\u043C\u0435\u043D\u044C\u0448\u0438\u0442\u044C \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u044B"),
                h("button", { class: "ghost", disabled: busy || !counter.adjustment || reason.trim().length < 10, onClick: () => void change(0) }, "\u0423\u0431\u0440\u0430\u0442\u044C \u043A\u043E\u0440\u0440\u0435\u043A\u0442\u0438\u0440\u043E\u0432\u043A\u0443")),
            h("p", { class: "muted" }, "\u041F\u043E\u043A\u0430\u0437\u0430\u043D\u043D\u043E\u0435 \u0447\u0438\u0441\u043B\u043E \u043D\u0435 \u043E\u043F\u0443\u0441\u043A\u0430\u0435\u0442\u0441\u044F \u043D\u0438\u0436\u0435 \u043D\u0443\u043B\u044F. \u0415\u0441\u043B\u0438 \u0441\u0447\u0451\u0442\u0447\u0438\u043A \u0438\u0437\u043C\u0435\u043D\u0438\u0442 \u0434\u0440\u0443\u0433\u043E\u0439 \u0441\u043E\u0442\u0440\u0443\u0434\u043D\u0438\u043A, \u043E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u0435\u0433\u043E \u043F\u043E\u0432\u0442\u043E\u0440\u043D\u043E.")),
        h(ErrorLine, { error: error }),
        h("p", { role: "status" }, busy ? "Выполняется…" : notice));
}

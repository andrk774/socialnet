import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { post } from "./api.js";
import { costBody, stopBody, travelSummary, rub, parseMoney, bearing } from "./travel-tools.js";
import { ErrorLine } from "./ui.js";
export function Travel({ path, items, edit, reload }) {
    const [mode, setMode] = useState("plan"), [busy, setBusy] = useState(false), [error, setError] = useState(null), [saved, setSaved] = useState(false);
    const summary = travelSummary(items);
    async function submit(e) {
        e.preventDefault();
        if (busy)
            return;
        const form = e.currentTarget, fd = new FormData(form), field = (k) => String(fd.get(k) || "").trim();
        setError(null);
        setBusy(true);
        setSaved(false);
        try {
            const name = field("label");
            const body = mode === "plan" ? stopBody({ name, when: field("when") }) : costBody({ name, amount: parseMoney(field("sum")), paid: field("paid"), people: field("people").split(";") });
            await post(path + "/team", { kind: "proposal", body, photo_id: null });
            form.reset();
            setSaved(true);
            reload();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("details", { class: "card", "data-trip": "plan" },
        h("summary", null,
            h("b", null, "Mango Travel \u00B7 \u041F\u043B\u0430\u043D \u0438 \u0440\u0430\u0441\u0445\u043E\u0434\u044B"),
            " \u00B7 ",
            rub(summary.total)),
        h("p", { class: "muted" }, "\u0412 \u043F\u043B\u0430\u043D \u0438 \u0440\u0430\u0441\u0447\u0451\u0442 \u0432\u0445\u043E\u0434\u044F\u0442 \u043F\u0440\u0435\u0434\u043B\u043E\u0436\u0435\u043D\u0438\u044F, \u043E\u0434\u043E\u0431\u0440\u0435\u043D\u043D\u044B\u0435 \u0432\u043B\u0430\u0434\u0435\u043B\u044C\u0446\u0435\u043C \u043C\u0430\u0440\u0448\u0440\u0443\u0442\u0430. \u0412\u0440\u0435\u043C\u044F \u043C\u0435\u0441\u0442\u043D\u043E\u0435 \u0434\u043B\u044F \u043F\u043E\u0435\u0437\u0434\u043A\u0438."),
        h("ol", null, summary.steps.map(s => h("li", null,
            s.when.replace("T", " "),
            " \u00B7 ",
            s.name))),
        h("h3", null,
            "\u0420\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u00B7 ",
            summary.count),
        summary.accounts.map(a => h("p", null,
            a.name,
            " \u00B7 ",
            a.net === 0 ? "Расчёт завершён" : (a.net > 0 ? "Получить " : "Внести ") + rub(Math.abs(a.net)))),
        summary.moves.length > 0 && h("h3", null, "\u041A\u0430\u043A \u0440\u0430\u0441\u0441\u0447\u0438\u0442\u0430\u0442\u044C\u0441\u044F"),
        summary.moves.map(m => h("p", null,
            m.from,
            " \u2192 ",
            m.to,
            " \u00B7 ",
            rub(m.amount))),
        h("button", { type: "button", onClick: reload }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u043F\u043B\u0430\u043D"),
        edit && h("form", { onSubmit: submit },
            h("fieldset", { disabled: busy },
                h("label", null,
                    "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0432 \u043F\u0440\u0435\u0434\u043B\u043E\u0436\u0435\u043D\u0438\u044F",
                    h("select", { value: mode, onChange: e => setMode(e.currentTarget.value) },
                        h("option", { value: "plan" }, "\u042D\u0442\u0430\u043F \u043F\u043E\u0435\u0437\u0434\u043A\u0438"),
                        h("option", { value: "cost" }, "\u0420\u0430\u0441\u0445\u043E\u0434"))),
                h("label", null,
                    "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435",
                    h("input", { name: "label", required: true, maxLength: 120 })),
                mode === "plan" ? h("label", null,
                    "\u0414\u0430\u0442\u0430 \u0438 \u0432\u0440\u0435\u043C\u044F",
                    h("input", { name: "when", type: "datetime-local", required: true })) : h("div", null,
                    h("label", null,
                        "\u0421\u0443\u043C\u043C\u0430 \u0432 \u0440\u0443\u0431\u043B\u044F\u0445",
                        h("input", { inputMode: "decimal", name: "sum", maxLength: 11, required: true })),
                    h("label", null,
                        "\u041A\u0442\u043E \u0437\u0430\u043F\u043B\u0430\u0442\u0438\u043B",
                        h("input", { name: "paid", maxLength: 64, required: true })),
                    h("label", null,
                        "\u041A\u0442\u043E \u0434\u0435\u043B\u0438\u0442 \u0440\u0430\u0441\u0445\u043E\u0434, \u0447\u0435\u0440\u0435\u0437 \u0442\u043E\u0447\u043A\u0443 \u0441 \u0437\u0430\u043F\u044F\u0442\u043E\u0439",
                        h("input", { name: "people", required: true, placeholder: "\u041B\u0435\u043D\u0430; \u0421\u0430\u0448\u0430; \u0418\u0440\u0430", maxLength: 2640 })),
                    h("p", { class: "muted" }, "\u0414\u043B\u044F \u0432\u0441\u0435\u0445 \u0440\u0430\u0441\u0445\u043E\u0434\u043E\u0432 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0439\u0442\u0435 \u043E\u0434\u043D\u0438 \u0438 \u0442\u0435 \u0436\u0435 \u043F\u0441\u0435\u0432\u0434\u043E\u043D\u0438\u043C\u044B. \u0415\u0441\u043B\u0438 \u043F\u043B\u0430\u0442\u0435\u043B\u044C\u0449\u0438\u043A \u0443\u0447\u0430\u0441\u0442\u0432\u0443\u0435\u0442 \u0432 \u0440\u0430\u0441\u0445\u043E\u0434\u0435, \u0432\u043A\u043B\u044E\u0447\u0438\u0442\u0435 \u0435\u0433\u043E \u0432 \u0441\u043F\u0438\u0441\u043E\u043A. \u0421\u0443\u043C\u043C\u0430 \u0434\u0435\u043B\u0438\u0442\u0441\u044F \u043F\u043E\u0440\u043E\u0432\u043D\u0443 \u0434\u043E \u043A\u043E\u043F\u0435\u0439\u043A\u0438.")),
                h("p", null, "\u041F\u0440\u0435\u0434\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u0443\u0432\u0438\u0434\u044F\u0442 \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u044B \u0438 \u0432\u043B\u0430\u0434\u0435\u043B\u0435\u0446. \u041F\u043E\u0441\u043B\u0435 \u043E\u0434\u043E\u0431\u0440\u0435\u043D\u0438\u044F \u0435\u0433\u043E \u0443\u0432\u0438\u0434\u044F\u0442 \u0432\u0441\u0435 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0438 \u043A\u043E\u043C\u0430\u043D\u0434\u044B \u043C\u0430\u0440\u0448\u0440\u0443\u0442\u0430. \u0414\u0435\u043D\u044C\u0433\u0438 \u043D\u0435 \u043F\u0435\u0440\u0435\u0432\u043E\u0434\u044F\u0442\u0441\u044F."),
                h("button", { class: "primary" }, "\u041F\u0440\u0435\u0434\u043B\u043E\u0436\u0438\u0442\u044C"))),
        h(ErrorLine, { error: error }),
        saved && h("p", { role: "status" }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u043E \u0432 \u043F\u0440\u0435\u0434\u043B\u043E\u0436\u0435\u043D\u0438\u044F\u0445 \u043D\u0438\u0436\u0435. \u0414\u043B\u044F \u0443\u0447\u0451\u0442\u0430 \u043D\u0443\u0436\u043D\u043E \u043E\u0434\u043E\u0431\u0440\u0435\u043D\u0438\u0435 \u0432\u043B\u0430\u0434\u0435\u043B\u044C\u0446\u0430."));
}
export function Directions({ route }) {
    const points = [...(route.waypoints || []), ...(route.marks || []).map(m => ({ lat: m.lat, lon: m.lon, name: m.title }))].filter(p => Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180);
    const [index, setIndex] = useState(0), [pos, setPos] = useState(null), [pending, setPending] = useState(false), [error, setError] = useState("");
    if (!points.length)
        return null;
    const target = points[index] || points[0], direction = pos ? bearing({ lat: pos.latitude, lon: pos.longitude }, target) : null;
    function locate() {
        setError("");
        setPending(true);
        if (!navigator.geolocation) {
            setError("Геолокация недоступна.");
            setPending(false);
            return;
        }
        navigator.geolocation.getCurrentPosition(p => { setPos(p.coords); setPending(false); }, () => { setPos(null); setPending(false); setError("Не удалось определить положение. Проверьте разрешение браузера."); }, { timeout: 8000, enableHighAccuracy: true, maximumAge: 0 });
    }
    return h("details", { class: "card", "data-trip": "navigation" },
        h("summary", null,
            h("b", null, "\u041D\u0430\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u043A \u0442\u043E\u0447\u043A\u0435")),
        h("label", null,
            "\u0422\u043E\u0447\u043A\u0430 \u043C\u0430\u0440\u0448\u0440\u0443\u0442\u0430",
            h("select", { onChange: e => setIndex(+e.currentTarget.value) }, points.map((p, i) => h("option", { value: i }, p.name || "Точка " + (i + 1))))),
        h("p", null, "\u041F\u043E \u043F\u0440\u044F\u043C\u043E\u0439 \u0431\u0435\u0437 \u0443\u0447\u0451\u0442\u0430 \u043F\u0440\u0435\u043F\u044F\u0442\u0441\u0442\u0432\u0438\u0439. \u041F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u0437\u0430\u043F\u0440\u0430\u0448\u0438\u0432\u0430\u0435\u0442\u0441\u044F \u043E\u0434\u043D\u043E\u043A\u0440\u0430\u0442\u043D\u043E \u043F\u043E \u043A\u043D\u043E\u043F\u043A\u0435. \u0420\u0430\u0441\u0447\u0451\u0442 \u0432\u044B\u043F\u043E\u043B\u043D\u044F\u0435\u0442\u0441\u044F \u043D\u0430 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435."),
        h("button", { type: "button", disabled: pending, onClick: locate }, pending ? "Определяем…" : pos ? "Обновить положение" : "Определить положение"),
        h("p", { role: "status" }, error || direction && pos && (direction.m <= pos.accuracy ? "Рядом с точкой в пределах точности измерения" : direction.m + " м · азимут " + direction.degrees + "° от севера · точность ±" + Math.ceil(pos.accuracy) + " м")));
}

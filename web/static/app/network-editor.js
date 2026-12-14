import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, put } from "./api.js";
import { ErrorLine } from "./ui.js";
import { defaults, modules, choices, label, publishNetwork } from "./network.js";
const endpoint = "/admin/network-design";
const palettes = { blue: "Океан", forest: "Лес", plum: "Ирис", sunset: "Закат" };
const presets = [
    { name: "Для друзей", home: ["photos", "music", "clips", "games"], palette: "blue" },
    { name: "Клуб", home: ["communities", "hikes", "photos", "booking"], palette: "forest" },
    { name: "Медиатека", home: ["music", "videos", "spoken", "live"], palette: "plum" },
    { name: "Для бизнеса", home: ["market", "booking", "forms", "studio"], palette: "sunset" }
];
function toggle(list, id) {
    return list.includes(id) ? list.filter(k => k !== id) : [...list, id];
}
function exportDesign(d) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "socialnet-design.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function validList(v, available) {
    return Array.isArray(v) && v.every(k => available.includes(k)) && v.length === new Set(v).size;
}
function importDesign(d) {
    if (!d || !validList(d.home, choices) || d.home.length > 6 || !validList(d.disabled, modules) ||
        d.home.some(k => d.disabled.includes(k)) || !Object.hasOwn(palettes, d.palette) ||
        typeof d.name !== "string" || typeof d.mark !== "string" || typeof d.tagline !== "string" ||
        !d.name.trim() || !d.mark.trim() || d.name.length > 32 || [...d.mark].length > 2 || d.tagline.length > 120)
        throw new Error("Проверьте формат шаблона SocialNet и список разделов.");
    return { name: d.name, mark: d.mark, tagline: d.tagline, palette: d.palette, home: d.home, disabled: d.disabled };
}
export function NetworkEditor() {
    const [published, setPublished] = useState();
    const [draft, setDraft] = useState(defaults);
    const [error, setError] = useState(null);
    const [message, say] = useState(""), [busy, setBusy] = useState(false);
    const [reload, refresh] = useState(0);
    function accept(data) {
        setPublished(data);
        setDraft(data.design);
        publishNetwork(data);
    }
    useEffect(() => {
        const c = new AbortController();
        setBusy(true);
        setError(null);
        say("");
        void get(endpoint, c.signal).then(v => { if (!c.signal.aborted)
            accept(v); })
            .catch(e => { if (!c.signal.aborted)
            setError(e); }).finally(() => { if (!c.signal.aborted)
            setBusy(false); });
        return () => c.abort();
    }, [reload]);
    function edit(fields) { say(""); setDraft({ ...draft, ...fields }); }
    async function save(revert = false) {
        if (!published || busy)
            return;
        if (revert && !confirm("Вернуть прежнее оформление, главную страницу и набор модулей для всех участников?"))
            return;
        if (!revert && draft.disabled.some(k => !published.design.disabled.includes(k)) &&
            !confirm("Отключить выбранные модули для всех участников? Данные сохранятся."))
            return;
        setBusy(true);
        setError(null);
        say("");
        try {
            const body = revert ? { revert: true } : { design: { ...draft, name: draft.name.trim(), mark: draft.mark.trim(), tagline: draft.tagline.trim() } };
            const next = await put(endpoint, { revision: published.revision, ...body });
            accept(next);
            say(revert ? "Предыдущая версия восстановлена." : "Изменения опубликованы.");
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    async function open(file) {
        setBusy(true);
        setError(null);
        try {
            if (file.size > 16384)
                throw new Error("Размер шаблона не должен превышать 16 КБ.");
            setDraft(importDesign(JSON.parse(await file.text())));
            say("Шаблон загружен. Проверьте изменения перед публикацией.");
        }
        catch (e) {
            setError(new ApiError(422, "design_import", e instanceof SyntaxError ? "Файл не содержит JSON." : e instanceof Error ? e.message : "Не удалось прочитать файл."));
        }
        finally {
            setBusy(false);
        }
    }
    function move(index, offset) {
        const home = [...draft.home];
        home.splice(index + offset, 0, ...home.splice(index, 1));
        edit({ home });
    }
    return h("section", { class: "music-panel network-editor", id: "network-editor" },
        h("div", { class: "network-line" },
            h("h2", null, "\u041E\u0444\u043E\u0440\u043C\u043B\u0435\u043D\u0438\u0435 \u0438 \u0440\u0430\u0437\u0434\u0435\u043B\u044B"),
            h("button", { class: "ghost", disabled: busy, onClick: () => refresh(reload + 1) }, "\u0417\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0441 \u0441\u0435\u0440\u0432\u0435\u0440\u0430")),
        published && h("form", { onSubmit: e => { e.preventDefault(); void save(); } },
            h("fieldset", { disabled: busy },
                h("div", { class: "network-preview", "data-network": draft.palette },
                    h("div", null,
                        h("b", null, draft.mark),
                        h("strong", null, draft.name)),
                    h("p", null, draft.tagline || "На связи с важным"),
                    h("div", null, draft.home.map(k => h("span", { key: k }, label(k))))),
                h("div", { class: "network-line" }, presets.map(p => h("button", { type: "button", class: "ghost", key: p.name, onClick: () => edit({ home: p.home.filter(k => !draft.disabled.includes(k)), palette: p.palette }) }, p.name))),
                h("div", { class: "network-fields" },
                    h("label", null,
                        "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0441\u0435\u0442\u0438",
                        h("input", { required: true, maxLength: 32, value: draft.name, onInput: e => edit({ name: e.currentTarget.value }) })),
                    h("label", null,
                        "\u0417\u043D\u0430\u043A",
                        h("input", { required: true, maxLength: 2, value: draft.mark, onInput: e => edit({ mark: e.currentTarget.value }) })),
                    h("label", null,
                        "\u041F\u0430\u043B\u0438\u0442\u0440\u0430",
                        h("select", { value: draft.palette, onChange: e => edit({ palette: e.currentTarget.value }) }, Object.entries(palettes).map(([id, title]) => h("option", { value: id, key: id }, title))))),
                h("label", null,
                    "\u041F\u0440\u0438\u0432\u0435\u0442\u0441\u0442\u0432\u0438\u0435",
                    h("input", { placeholder: "\u041D\u0430 \u0441\u0432\u044F\u0437\u0438 \u0441 \u0432\u0430\u0436\u043D\u044B\u043C", maxLength: 120, value: draft.tagline, onInput: e => edit({ tagline: e.currentTarget.value }) })),
                h("h3", null,
                    "\u0413\u043B\u0430\u0432\u043D\u0430\u044F \u00B7 ",
                    draft.home.length,
                    " \u0438\u0437 6"),
                h("div", { class: "network-line" }, choices.filter(k => !draft.disabled.includes(k)).map(k => h("button", { type: "button", class: "ghost", key: k, disabled: draft.home.length >= 6 && !draft.home.includes(k), "aria-pressed": draft.home.includes(k), onClick: () => edit({ home: toggle(draft.home, k) }) }, label(k)))),
                draft.home.length > 1 && h("ol", null, draft.home.map((k, i) => h("li", { key: k },
                    h("div", { class: "network-line" },
                        h("span", null, label(k)),
                        h("button", { class: "ghost", type: "button", "aria-label": label(k) + " выше", disabled: !i, onClick: () => move(i, -1) }, "\u2191"),
                        h("button", { class: "ghost", type: "button", "aria-label": label(k) + " ниже", disabled: i === draft.home.length - 1, onClick: () => move(i, 1) }, "\u2193"))))),
                h("h3", null, "\u041C\u043E\u0434\u0443\u043B\u0438 \u0441\u0435\u0442\u0438"),
                h("p", { class: "muted" }, "\u041F\u0440\u0438 \u043E\u0442\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0438 \u0440\u0430\u0437\u0434\u0435\u043B \u0438\u0441\u0447\u0435\u0437\u043D\u0435\u0442 \u0438\u0437 \u043C\u0435\u043D\u044E \u0441\u0430\u0439\u0442\u0430, \u0435\u0433\u043E API \u0441\u0442\u0430\u043D\u0435\u0442 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D. \u0414\u0430\u043D\u043D\u044B\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F. \u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0435 \u0437\u0430\u043A\u0430\u0437\u044B \u0438 \u0437\u0430\u043F\u0438\u0441\u0438 \u0434\u043E \u043E\u0442\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F."),
                h("div", { class: "network-modules" }, modules.map(k => h("label", { key: k },
                    h("input", { type: "checkbox", checked: !draft.disabled.includes(k), onChange: () => edit({ disabled: toggle(draft.disabled, k), home: draft.home.filter(x => x !== k) }) }),
                    label(k)))),
                h("a", { href: "/services?tab=plugin" }, "\u041A\u0430\u0442\u0430\u043B\u043E\u0433 \u043F\u043B\u0430\u0433\u0438\u043D\u043E\u0432"),
                h("details", null,
                    h("summary", null, "\u041F\u0435\u0440\u0435\u043D\u0435\u0441\u0442\u0438 \u0448\u0430\u0431\u043B\u043E\u043D"),
                    h("p", null, "\u0424\u0430\u0439\u043B \u0441\u043E\u0434\u0435\u0440\u0436\u0438\u0442 \u043E\u0444\u043E\u0440\u043C\u043B\u0435\u043D\u0438\u0435, \u0441\u0441\u044B\u043B\u043A\u0438 \u0438 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u044B\u0435 \u043C\u043E\u0434\u0443\u043B\u0438."),
                    h("button", { type: "button", class: "ghost", onClick: () => exportDesign(draft) }, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C JSON"),
                    h("label", null,
                        "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0448\u0430\u0431\u043B\u043E\u043D",
                        h("input", { type: "file", accept: ".json,application/json", onChange: e => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (file)
                                void open(file); } }))),
                h("div", { class: "network-line" },
                    h("button", { type: "submit", class: "primary", disabled: JSON.stringify(draft) === JSON.stringify(published.design) }, "\u041E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u0442\u044C"),
                    published.previous && h("button", { type: "button", class: "ghost", onClick: () => void save(true) }, "\u0412\u0435\u0440\u043D\u0443\u0442\u044C \u043F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0443\u044E \u0432\u0435\u0440\u0441\u0438\u044E"),
                    h("span", { class: "muted" },
                        "\u0412\u0435\u0440\u0441\u0438\u044F ",
                        published.revision)))),
        h("div", { role: "status" }, busy ? "Подождите…" : message),
        h(ErrorLine, { error: error }));
}

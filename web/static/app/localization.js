import { h, Fragment } from "../vendor/preact/index.js";
import { useLayoutEffect, useState } from "../vendor/preact/hooks.js";
import { get, put, post } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
import { useLocale, setLocale, loadLocale } from "./i18n.js";
export function LanguagePicker() { const locale = useLocale(); return h("label", { class: "settings-row" },
    h("span", null, "\u042F\u0437\u044B\u043A / Language"),
    h("select", { value: locale, onChange: e => void setLocale(e.currentTarget.value) },
        h("option", { value: "ru" }, "\u0420\u0443\u0441\u0441\u043A\u0438\u0439"),
        h("option", { value: "en" }, "English"))); }
export function LocalizationPanel() {
    const [locale, setLanguage] = useState("en"), [filter, setFilter] = useState(""), [key, setKey] = useState("");
    const pack = useLoad(() => get(`/admin/localization/${locale}`), [locale]);
    const row = pack.data?.locale === locale ? pack.data.items.find(r => r.key === key) : undefined;
    return h("section", { class: "support-page localization-page" },
        h("h1", null, "\u041F\u0435\u0440\u0435\u0432\u043E\u0434\u044B \u0438\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u0430"),
        h("p", { class: "muted" }, "\u0427\u0435\u0440\u043D\u043E\u0432\u0438\u043A \u2192 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 \u2192 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044F. \u0414\u043E \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u0438 \u0432\u0438\u0434\u044F\u0442 \u043F\u0440\u0435\u0436\u043D\u0438\u0439 \u0442\u0435\u043A\u0441\u0442. \u0417\u0434\u0435\u0441\u044C \u043F\u0435\u0440\u0435\u0447\u0438\u0441\u043B\u0435\u043D\u044B \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0451\u043D\u043D\u044B\u0435 \u043A \u0441\u043B\u043E\u0432\u0430\u0440\u044E \u0441\u0442\u0440\u043E\u043A\u0438 \u0438\u043D\u0442\u0435\u0440\u0444\u0435\u0439\u0441\u0430."),
        h("div", { class: "support-filters" },
            h("label", null,
                "\u042F\u0437\u044B\u043A \u043F\u0435\u0440\u0435\u0432\u043E\u0434\u0430",
                h("select", { value: locale, onChange: e => { setLanguage(e.currentTarget.value); setKey(""); } },
                    h("option", { value: "ru" }, "\u0420\u0443\u0441\u0441\u043A\u0438\u0439"),
                    h("option", { value: "en" }, "English"))),
            h("label", null,
                "\u041D\u0430\u0439\u0442\u0438 \u0441\u0442\u0440\u043E\u043A\u0443",
                h("input", { type: "search", value: filter, onInput: e => setFilter(e.currentTarget.value) })),
            h("button", { class: "ghost", onClick: () => pack.reload() }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C")),
        h(ErrorLine, { error: pack.error }),
        !pack.data && !pack.error ? h(Loading, null) : pack.data?.locale === locale && h("div", { class: "localization-layout" },
            h("ul", { class: "plain-list localization-keys" }, pack.data.items.filter(r => (r.key + " " + r.source + " " + r.value).toLowerCase().includes(filter.toLowerCase())).map(r => h("li", { key: r.key },
                h("button", { class: key === r.key ? "primary" : "ghost", onClick: () => setKey(r.key) },
                    h("strong", null, r.key),
                    h("small", null, r.source),
                    h("span", null, r.revision === 0 ? "Встроенный текст" : r.published_revision === r.revision ? "Опубликован" : r.reviewed_revision === r.revision ? "Проверен" : "Черновик"))))),
            row ? h(TranslationEditor, { key: `${locale}:${row.key}`, locale: locale, row: row, permissions: pack.data.permissions, reload: pack.reload }) : h("p", null, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0441\u0442\u0440\u043E\u043A\u0443 \u0434\u043B\u044F \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u0430 \u0438 \u0440\u0435\u0434\u0430\u043A\u0442\u0438\u0440\u043E\u0432\u0430\u043D\u0438\u044F.")));
}
function TranslationEditor({ locale, row, permissions, reload }) {
    const [value, setValue] = useState(row.value), [busy, setBusy] = useState(false), [error, setError] = useState(null), [notice, setNotice] = useState("");
    // Synchronize before the form becomes interactive: a deferred effect could
    // overwrite the first keystrokes with the previous server value.
    useLayoutEffect(() => { setValue(row.value); setError(null); }, [row.revision]);
    async function action(kind) {
        if (busy)
            return;
        setBusy(true);
        setError(null);
        setNotice("");
        try {
            const path = `/admin/localization/${locale}/${encodeURIComponent(row.key)}`;
            if (kind === "edit")
                await put(path, { value, revision: row.revision });
            else
                await post(`${path}/${kind}`, { revision: row.revision });
            setNotice(kind === "publish" ? "Перевод опубликован." : kind === "review" ? "Проверка сохранена." : "Черновик сохранён.");
            reload();
            if (kind === "publish")
                void loadLocale();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    const dirty = value !== row.value;
    return h("form", { class: "translation-editor", onSubmit: e => { e.preventDefault(); void action("edit"); } },
        h("h2", null, row.key),
        h("label", null,
            "\u0418\u0441\u0445\u043E\u0434\u043D\u044B\u0439 \u0442\u0435\u043A\u0441\u0442",
            h("blockquote", null, row.source)),
        h("label", null,
            "\u041F\u0435\u0440\u0435\u0432\u043E\u0434",
            h("textarea", { maxLength: 4000, required: true, disabled: !permissions.edit || busy, value: value, onInput: e => setValue(e.currentTarget.value) })),
        h("p", { class: "muted" },
            "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0435 \u043E\u0431\u043E\u0437\u043D\u0430\u0447\u0435\u043D\u0438\u044F \u0432 \u0444\u0438\u0433\u0443\u0440\u043D\u044B\u0445 \u0441\u043A\u043E\u0431\u043A\u0430\u0445, \u043D\u0430\u043F\u0440\u0438\u043C\u0435\u0440 ",
            '{id}',
            ". HTML \u043D\u0435 \u043F\u043E\u0434\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u0435\u0442\u0441\u044F."),
        h("label", null,
            "\u0421\u0435\u0439\u0447\u0430\u0441 \u043E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u043D\u043E",
            h("blockquote", null, row.published_value)),
        h(ErrorLine, { error: error }),
        notice && h("p", { role: "status" }, notice),
        h("div", { class: "row" },
            permissions.edit && h("button", { class: "primary", disabled: busy || !value.trim() || (!dirty && row.revision > 0) }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0447\u0435\u0440\u043D\u043E\u0432\u0438\u043A"),
            permissions.publish && h(Fragment, null,
                h("button", { type: "button", class: "ghost", disabled: busy || dirty || row.revision === 0 || row.reviewed_revision === row.revision, onClick: () => void action("review") }, "\u041F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u044C \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0443"),
                h("button", { type: "button", class: "primary", disabled: busy || dirty || row.reviewed_revision !== row.revision || row.revision === 0 || row.published_revision === row.revision, onClick: () => void action("publish") }, "\u041E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u0442\u044C"))));
}

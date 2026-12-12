import { h, Fragment } from "../vendor/preact/index.js";
import { useLayoutEffect, useState } from "../vendor/preact/hooks.js";
import { get, put, post } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
import { tr, useLocale, setLocale, loadLocale } from "./i18n.js";
export function LanguagePicker() { const locale = useLocale(); return h("label", { class: "settings-row" },
    h("span", null, "\u042F\u0437\u044B\u043A / Language"),
    h("select", { value: locale, onChange: e => void setLocale(e.currentTarget.value) },
        h("option", { value: "ru" }, "\u0420\u0443\u0441\u0441\u043A\u0438\u0439"),
        h("option", { value: "en" }, "English"))); }
export function LocalizationPanel() {
    useLocale();
    const [locale, setLanguage] = useState("en"), [filter, setFilter] = useState(""), [key, setKey] = useState("");
    const pack = useLoad(() => get(`/admin/localization/${locale}`), [locale]);
    const row = pack.data?.locale === locale ? pack.data.items.find(r => r.key === key) : undefined;
    return h("section", { class: "support-page localization-page" },
        h("h1", null, tr("Переводы интерфейса")),
        h("p", { class: "muted" }, tr("Черновик → проверка → публикация. До публикации пользователи видят прежний текст. Здесь перечислены подключённые к словарю строки интерфейса.")),
        h("div", { class: "support-filters" },
            h("label", null,
                tr("Язык перевода"),
                h("select", { value: locale, onChange: e => { setLanguage(e.currentTarget.value); setKey(""); } },
                    h("option", { value: "ru" }, "\u0420\u0443\u0441\u0441\u043A\u0438\u0439"),
                    h("option", { value: "en" }, "English"))),
            h("label", null,
                tr("Найти строку"),
                h("input", { type: "search", value: filter, onInput: e => setFilter(e.currentTarget.value) })),
            h("button", { class: "ghost", onClick: () => pack.reload() }, tr("Обновить"))),
        h(ErrorLine, { error: pack.error }),
        !pack.data && !pack.error ? h(Loading, null) : pack.data?.locale === locale && h("div", { class: "localization-layout" },
            h("ul", { class: "plain-list localization-keys" }, pack.data.items.filter(r => (r.key + " " + r.source + " " + r.value).toLowerCase().includes(filter.toLowerCase())).map(r => h("li", { key: r.key },
                h("button", { class: key === r.key ? "primary" : "ghost", onClick: () => setKey(r.key) },
                    h("strong", null, r.key),
                    h("small", null, r.source),
                    h("span", null, r.revision === 0 ? tr("Встроенный текст") : r.published_revision === r.revision ? tr("Опубликован") : r.reviewed_revision === r.revision ? tr("Проверен") : tr("Черновик")))))),
            row ? h(TranslationEditor, { key: `${locale}:${row.key}`, locale: locale, row: row, permissions: pack.data.permissions, reload: pack.reload }) : h("p", null, tr("Выберите строку для просмотра и редактирования."))));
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
            tr("Исходный текст"),
            h("blockquote", null, row.source)),
        h("label", null,
            tr("Перевод"),
            h("textarea", { maxLength: 4000, required: true, disabled: !permissions.edit || busy, value: value, onInput: e => setValue(e.currentTarget.value) })),
        h("p", { class: "muted" }, tr("Сохраните обозначения в фигурных скобках, например {id}. HTML не поддерживается.")),
        h("label", null,
            tr("Сейчас опубликовано"),
            h("blockquote", null, row.published_value)),
        h(ErrorLine, { error: error }),
        notice && h("p", { role: "status" }, tr(notice)),
        h("div", { class: "row" },
            permissions.edit && h("button", { class: "primary", disabled: busy || !value.trim() || (!dirty && row.revision > 0) }, tr("Сохранить черновик")),
            permissions.publish && h(Fragment, null,
                h("button", { type: "button", class: "ghost", disabled: busy || dirty || row.revision === 0 || row.reviewed_revision === row.revision, onClick: () => void action("review") }, tr("Подтвердить проверку")),
                h("button", { type: "button", class: "primary", disabled: busy || dirty || row.reviewed_revision !== row.revision || row.revision === 0 || row.published_revision === row.revision, onClick: () => void action("publish") }, tr("Опубликовать")))));
}

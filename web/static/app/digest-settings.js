import { h } from "../vendor/preact/index.js";
const categories = [
    ["posts", "Популярные публикации"],
    ["people", "Новые друзья по общим знакомым"],
    ["communities", "Открытые сообщества по интересам"],
    ["reactions", "Отметки «Нравится» и комментарии"],
    ["releases", "Новые треки исполнителей из подписок"],
    ["concerts", "Концерты этих исполнителей на ближайшую неделю"]
];
export function DigestFields({ value, enabled, onChange }) {
    const prefs = value ?? { frequency: "daily", categories: [] };
    return h("fieldset", { class: "digest-fields", disabled: !enabled },
        h("legend", null, "\u0421\u043E\u0434\u0435\u0440\u0436\u0430\u043D\u0438\u0435 \u0441\u0432\u043E\u0434\u043A\u0438"),
        h("label", { class: "settings-row" },
            h("span", null, "\u041A\u0430\u043A \u0447\u0430\u0441\u0442\u043E"),
            h("select", { value: prefs.frequency, onChange: e => onChange({ ...prefs, frequency: e.currentTarget.value === "weekly" ? "weekly" : "daily" }) },
                h("option", { value: "daily" }, "\u0420\u0430\u0437 \u0432 \u0434\u0435\u043D\u044C"),
                h("option", { value: "weekly" }, "\u0420\u0430\u0437 \u0432 \u043D\u0435\u0434\u0435\u043B\u044E"))),
        h("p", { class: "muted" }, "\u0421\u0432\u043E\u0434\u043A\u0430 \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u0435\u0442 \u043E \u043D\u0435\u043F\u0440\u043E\u0447\u0438\u0442\u0430\u043D\u043D\u044B\u0445 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u044F\u0445. \u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0434\u043E\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u044C\u043D\u044B\u0435 \u0442\u0435\u043C\u044B, \u0435\u0441\u043B\u0438 \u0445\u043E\u0442\u0438\u0442\u0435 \u043F\u043E\u043B\u0443\u0447\u0430\u0442\u044C \u043F\u043E\u0434\u0431\u043E\u0440\u043A\u0438 \u0438 \u0432 \u0434\u043D\u0438 \u0431\u0435\u0437 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0439."),
        categories.map(([key, label]) => h("label", { class: "settings-row", key: key },
            h("span", null, label),
            h("input", { type: "checkbox", checked: prefs.categories.includes(key), onChange: e => onChange({ ...prefs, categories: e.currentTarget.checked
                        ? [...prefs.categories, key] : prefs.categories.filter(k => k !== key) }) }))),
        h("button", { type: "button", class: "ghost", disabled: !prefs.categories.length, onClick: () => onChange({ ...prefs, categories: [] }) }, "\u0423\u0431\u0440\u0430\u0442\u044C \u0432\u0441\u0435 \u043F\u043E\u0434\u0431\u043E\u0440\u043A\u0438"),
        h("p", { class: "muted" }, "\u041E\u0442\u043F\u0440\u0430\u0432\u043B\u044F\u0435\u043C \u0442\u043E\u043B\u044C\u043A\u043E \u043D\u0430 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0451\u043D\u043D\u044B\u0439 \u0430\u0434\u0440\u0435\u0441. \u0420\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0438 \u043C\u043E\u0436\u043D\u043E \u043E\u0442\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0437\u0434\u0435\u0441\u044C. \u0421\u0441\u044B\u043B\u043A\u0430 \u0432 \u043F\u0438\u0441\u044C\u043C\u0435 \u043E\u0442\u043A\u043B\u044E\u0447\u0438\u0442 \u0432\u0441\u044E \u0441\u0432\u043E\u0434\u043A\u0443. \u041F\u0438\u0441\u044C\u043C\u0430 \u043E \u0431\u0435\u0437\u043E\u043F\u0430\u0441\u043D\u043E\u0441\u0442\u0438 \u0438 \u0447\u0435\u043A\u0438 \u043F\u0440\u0438\u0445\u043E\u0434\u044F\u0442 \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E."));
}

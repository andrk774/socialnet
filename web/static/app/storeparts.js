import { h } from "../vendor/preact/index.js";
import { Icon } from "./shellparts.js";
export const storeKinds = { miniapp: "Приложение", game: "Игра", plugin: "Плагин" };
const palette = ["#177b68", "#6355b6", "#bd536b", "#3576b6", "#ac6b26", "#457b43"];
export function appColor(id) { return palette[Math.abs(id) % palette.length]; }
export function StoreGlyph({ name }) {
    const paths = {
        apps: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
        phone: "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM10 5h4M11 19h2",
        game: "M7 7h10c3 0 5 11 3 12-2 1-4-4-5-4H9c-1 0-3 5-5 4C2 18 4 7 7 7zM6 11h5M8.5 8.5v5M16 10h.1M18 12h.1",
        search: "M10.5 18a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15zM16 16l5 5",
        bookmark: "M6 3h12v18l-6-4-6 4z",
        plugin: "M9 3h6v4h3v5h-3v9H9v-9H6V7h3z",
    };
    return paths[name] ? h("svg", { class: "store-glyph", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.7", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
        h("path", { d: paths[name] })) : h(Icon, { name: name });
}
export function StoreIcon({ name, color, large = false, letter }) {
    return h("span", { class: `store-icon${large ? " store-icon-large" : ""}`, style: { background: color }, "aria-hidden": "true" }, letter ? h("span", null, letter.slice(0, 1).toLocaleUpperCase("ru")) : h(StoreGlyph, { name: name }));
}
export function StoreBrand() { return h("a", { class: "store-brand", href: "/services" },
    h("span", { class: "store-brand-mark" },
        h(StoreGlyph, { name: "apps" })),
    h("span", null,
        "socialnet ",
        h("b", null, "apps"))); }
export function StoreCard({ name, description, category, url, icon, color, saved, onSave, tag, onVisit }) {
    return h("article", { class: "store-card" },
        h("a", { class: "store-card-link", href: url, onClick: onVisit },
            h(StoreIcon, { name: icon, color: color }),
            h("div", { class: "store-card-copy" },
                h("h3", null, name),
                h("span", { class: "store-card-category" }, category),
                h("p", null, description || "Откройте страницу приложения, чтобы узнать больше."),
                h("span", { class: "store-card-tag" }, tag))),
        h("button", { class: "store-save", type: "button", "aria-pressed": saved, "aria-label": `${saved ? "Убрать из избранного" : "В избранное"}: ${name}`, onClick: onSave },
            h(StoreGlyph, { name: "bookmark" })));
}
export function StoreFacts({ category, kind, access }) {
    return h("dl", { class: "store-facts" },
        h("div", null,
            h("dt", null, "\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044F"),
            h("dd", null, category)),
        h("div", null,
            h("dt", null, "\u0424\u043E\u0440\u043C\u0430\u0442"),
            h("dd", null, kind)),
        h("div", null,
            h("dt", null, "\u0417\u0430\u043F\u0443\u0441\u043A"),
            h("dd", null, access)));
}

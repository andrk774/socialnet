import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { useLocale } from "./i18n.js";
const designs = [
    ["plain", "Без украшений", "No decorations"],
    ["lights", "Новый год", "New Year"],
    ["spooky", "Хэллоуин", "Halloween"],
    ["stars", "Звёздная ночь", "Starry night"],
    ["bloom", "Сакура", "Cherry blossom"],
];
const change = "sn-header-decoration";
function useDesign(user) {
    const key = "sn-header-decoration:" + user;
    function read() {
        try {
            const saved = localStorage.getItem(key);
            return designs.find(([id]) => id === saved)?.[0] ?? "plain";
        }
        catch {
            return "plain";
        }
    }
    const [value, setValue] = useState(read);
    useEffect(() => {
        function refresh(e) {
            if (e.key === key || e.key === null)
                setValue(read());
        }
        function sync(e) {
            const detail = e.detail;
            if (detail?.key === key)
                setValue(detail.value);
        }
        window.addEventListener("storage", refresh);
        window.addEventListener(change, sync);
        return () => {
            window.removeEventListener("storage", refresh);
            window.removeEventListener(change, sync);
        };
    }, [key]);
    function select(next) {
        try {
            localStorage.setItem(key, next);
        }
        catch { /* current tab only */ }
        setValue(next);
        window.dispatchEvent(new CustomEvent(change, { detail: { key, value: next } }));
    }
    return { value, select };
}
function motif(style, i) {
    if (style === "spooky")
        return i % 2 ?
            h("path", { fill: "#845ac3", d: "M-9 -3Q-5 -5 -2 -1L-1 -3L0 -2L2 -3L2 -1Q5 -5 9 -3Q6 -2 6 2Q3 1 0 5Q-3 1 -6 2Q-6 -2 -9 -3" }) :
            h("g", null,
                h("path", { stroke: "#5e843d", "stroke-width": "1.6", d: "M0 -3l1 -3" }),
                h("ellipse", { rx: "6", ry: "4.6", fill: "#ff841c" }),
                h("path", { fill: "#422344", d: "M-4 0l2 -2 1 2M1 0l1 -2 2 2M-3 1Q0 5 3 1Z" }));
    if (style === "stars")
        return h("path", { fill: i % 2 ? "#a083ee" : "#e9ae28", d: "M0 -5Q1 -1 5 0Q1 1 0 5Q-1 1 -5 0Q-1 -1 0 -5" });
    if (style === "bloom")
        return h("g", { fill: i % 2 ? "#fa96bb" : "#ea5688" },
            [0, 72, 144, 216, 288].map(a => h("ellipse", { key: a, transform: "rotate(" + a + ")", cy: "-2.8", rx: "1.9", ry: "2.5" })),
            h("circle", { r: "1.4", fill: "#ffe599" }));
    const color = ["#138dff", "#f05ce6", "#0ccd96", "#ffc40b", "#a552fc", "#ff586b"][i];
    return h("g", { transform: "rotate(" + (i % 2 ? 18 : -18) + ")" },
        h("path", { stroke: "#516884", "stroke-width": "3", d: "M0 -5v3" }),
        h("circle", { r: "10", fill: color, opacity: ".08" }),
        h("circle", { r: "6.4", fill: color, opacity: ".22" }),
        h("ellipse", { rx: "3.7", ry: "5", fill: color }),
        h("ellipse", { cx: "-1", cy: "-1", rx: ".85", ry: "1.5", fill: "white", opacity: ".62" }));
}
function Trim({ style, sample = false }) {
    if (style === "plain")
        return null;
    const id = "sn-trim-" + (sample ? "preview-" : "live-") + style;
    return h("svg", { "aria-hidden": "true", focusable: "false", class: "sn-trim sn-" + style, width: "100%", height: "21" },
        h("defs", null,
            h("pattern", { id: id, width: "300", height: "21", patternUnits: "userSpaceOnUse" },
                style === "lights" && h("path", { d: "M0 0Q75 7 150 0Q225 7 300 0", stroke: "#8797ac", "stroke-width": "1", fill: "none" }),
                style === "stars" && h("path", { stroke: "#8b87e4", "stroke-dasharray": "2 3", opacity: ".55", d: "M25 6L75 8L125 6M175 6L225 8L275 6", fill: "none" }),
                style === "bloom" && h("path", { stroke: "#b87892", opacity: ".7", d: "M0 0Q50 12 126 5L140 0M150 0Q200 12 276 5L290 0", fill: "none" }),
                [0, 1, 2, 3, 4, 5].map(i => h("g", { key: i, transform: "translate(" + (25 + 50 * i) + " " + (i % 3 === 1 ? 8 : 6) + ")" },
                    h("g", { class: "sn-gem" }, motif(style, i)),
                    style !== "lights" && h("g", { transform: "translate(22 0)", fill: style === "bloom" ? "#f288b0" : "#f4b341" },
                        h("path", { class: "sn-twinkle", d: "M0 -3Q0 0 3 0Q0 0 0 3Q0 0 -3 0Q0 0 0 -3" })))))),
        h("rect", { width: "100%", height: "21", fill: "url(#" + id + ")" }));
}
export function HeaderDecor({ user }) {
    return h(Trim, { style: useDesign(user).value });
}
export function HeaderDesignPicker({ user }) {
    const { value, select } = useDesign(user);
    const en = useLocale() === "en";
    return h("div", { class: "sn-designs", role: "group", "aria-labelledby": "sn-design-title" },
        h("strong", { id: "sn-design-title" }, en ? "Top bar" : "Верхняя панель"),
        h("div", { class: "sn-design-grid" }, designs.map(([id, ru, label]) => h("button", { key: id, type: "button", "aria-pressed": id === value, onClick: () => select(id) },
            id !== "plain" && h("span", { class: "sn-sample sn-" + id, "aria-hidden": "true" },
                h(Trim, { style: id, sample: true }),
                h("b", null, "S"),
                h("i", null),
                h("svg", { width: "15", height: "15", viewBox: "0 0 20 20", fill: "none", stroke: "currentColor", "stroke-width": "1.7" },
                    h("path", { d: "M4 9a6 6 0 1 1 12 0l2 5H2ZM8 17q2 2 4 0" })),
                h("i", null)),
            h("span", null, en ? label : ru)))),
        h("small", null, en ? "Saved for your account in this browser." : "Для вашего аккаунта в этом браузере."));
}

import { h } from "../vendor/preact/index.js";
import { useLocale } from "./i18n.js";
import { activeAnimations } from "./api.js";
import { useMe } from "./session.js";
function Paw({ x, y, tilt }) {
    return h("g", { transform: `translate(${x} ${y}) rotate(${tilt})`, fill: "#66758a" },
        h("path", { d: "M-5 3Q0-6 5 3C8 10 2 6 0 6S-8 10-5 3Z" }),
        [-6, -2, 2, 6].map(i => h("ellipse", { key: i, cx: i, cy: Math.abs(i) === 6 ? -2 : -5, rx: "1.5", ry: "2.4" })));
}
// Only decorative. The query and its results stay in the existing search component.
export function SearchLens({ messages = false }) {
    const style = activeAnimations(useMe()).search;
    const en = useLocale() === "en";
    return h("div", { class: "sn-search-lens", "data-style": style },
        h("svg", { viewBox: "-48 -44 96 108", width: "88", height: "99", fill: "none", "aria-hidden": "true" },
            h("defs", null,
                h("linearGradient", { id: "sn-lens-edge", x2: ".9", y2: "1" },
                    h("stop", { "stop-color": "#2987db" }),
                    h("stop", { offset: ".32", "stop-color": "#c5d5e2" }),
                    h("stop", { offset: ".65", "stop-color": "#8695a7" }),
                    h("stop", { offset: "1", "stop-color": "#445166" })),
                h("linearGradient", { id: "sn-lens-handle" },
                    h("stop", { "stop-color": "#070b11" }),
                    h("stop", { offset: ".36", "stop-color": "#455365" }),
                    h("stop", { offset: ".68", "stop-color": "#232c38" }),
                    h("stop", { offset: "1", "stop-color": "#070b11" }))),
            h("g", { transform: "rotate(-42)" },
                h("rect", { x: "-6", y: "27", width: "12", height: "15", rx: "3", fill: "#677383" }),
                h("rect", { x: "-10", y: "34", width: "20", height: "39", rx: "8", fill: "url(#sn-lens-handle)", stroke: "#111720", "stroke-width": "2" }),
                h("circle", { r: "32", fill: "#e0ebf4", stroke: "url(#sn-lens-edge)", "stroke-width": "6" }),
                h("circle", { r: "28", fill: "#ccd4de", "fill-opacity": ".64", stroke: "#697788", "stroke-width": "1.4" }),
                h("path", { d: "M-22 6a23 23 0 0 1 17-28", stroke: "#fff", "stroke-opacity": ".75", "stroke-width": "4", "stroke-linecap": "round" })),
            h("g", { class: "sn-lens-paws" },
                h(Paw, { x: -7, y: 9, tilt: -14 }),
                h(Paw, { x: 6, y: -8, tilt: 24 }))),
        messages && h("span", null, en ? "Search messages" : "Поиск по сообщениям"));
}

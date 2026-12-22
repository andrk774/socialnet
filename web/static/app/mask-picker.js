import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { maskCatalog } from "./mask-art.js";
import { drawAtEyes } from "./mask-renderer.js";
import { liveKey, liveEmoji } from "./face-overlay.js";
import { getMaskLook, setMaskLook, maskLookEvent, maskLooks } from "./mask-style.js";
const photos = maskCatalog.map(([id, label, group]) => ({ id, label, group, value: id }));
const live = [
    ...photos.map(item => ({ ...item, value: liveKey(item.id), label: item.id === "cat" ? "Ушки" : item.label })),
    ...liveEmoji.map(([id, label]) => ({ id, value: id, label: label + " · эмодзи", group: "Эмодзи" }))
];
const previews = new Map();
// Only draw synthetic faces for previews, even when the camera is available.
function thumbnail(id, look) {
    const key = id + ":" + look;
    const cached = previews.get(key);
    if (cached)
        return cached;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 192;
    const c = canvas.getContext("2d");
    if (!c)
        return "";
    c.translate(96, 108);
    c.scale(106, 106);
    const bg = c.createLinearGradient(0, -.5, 0, .63);
    bg.addColorStop(0, "#efd0bd");
    bg.addColorStop(1, "#b98979");
    c.fillStyle = bg;
    c.beginPath();
    c.ellipse(0, .07, .49, .58, 0, 0, 2 * Math.PI);
    c.fill();
    c.fillStyle = "#4f3040";
    for (const x of [-.19, .19]) {
        c.beginPath();
        c.ellipse(x, 0, .036, .057, 0, 0, 2 * Math.PI);
        c.fill();
    }
    c.lineCap = "round";
    c.strokeStyle = "#873e49";
    c.lineWidth = .034;
    c.beginPath();
    c.moveTo(-.12, .25);
    c.quadraticCurveTo(0, .36, .12, .25);
    c.stroke();
    drawAtEyes(c, id, look);
    const url = canvas.toDataURL();
    previews.set(key, url);
    return url;
}
function Preview({ id, look }) {
    const ref = useRef(null);
    useEffect(() => {
        const image = ref.current;
        const show = () => { image.src = thumbnail(id, look); };
        if (!window.IntersectionObserver) {
            show();
            return;
        }
        const observer = new IntersectionObserver(entries => {
            if (entries.some(e => e.isIntersecting)) {
                show();
                observer.disconnect();
            }
        }, { rootMargin: "90px" });
        observer.observe(image);
        return () => observer.disconnect();
    }, [id, look]);
    return h("img", { ref: ref, width: 76, height: 76, alt: "", draggable: false });
}
export function MaskPicker({ mode, value, select }) {
    const [group, filter] = useState("Все"), [query, search] = useState("");
    const [look, updateLook] = useState(getMaskLook);
    useEffect(() => { const changed = () => updateLook(getMaskLook()); window.addEventListener(maskLookEvent, changed); return () => window.removeEventListener(maskLookEvent, changed); }, []);
    const grid = useRef(null);
    const items = mode === "photo" ? photos : live;
    const groups = [...new Set(items.map(m => m.group))];
    const none = mode === "photo" ? "none" : "";
    const name = (label) => mode === "conference" ? "Маска · " + label : label;
    const normalize = (s) => s.toLowerCase().replaceAll("ё", "е");
    const phrase = normalize(query.trim());
    const visible = items.filter(m => (!phrase ? group === "Все" || m.group === group : normalize(m.label + " " + m.group).includes(phrase)));
    const active = items.find(m => m.value === value);
    useEffect(() => { grid.current?.scrollTo(0, 0); }, [group, query]);
    return h("section", { class: "mask-picker mask-" + mode, "aria-label": "\u041A\u0430\u0442\u0430\u043B\u043E\u0433 \u043C\u0430\u0441\u043E\u043A" },
        h("div", { class: "mask-toolbar" },
            mode === "camera" ? h("select", { "aria-label": "\u041C\u0430\u0441\u043A\u0430 \u043A\u0430\u043C\u0435\u0440\u044B", value: value, onChange: e => { const key = e.currentTarget.value; select(key); filter(items.find(m => m.value === key)?.group ?? "Все"); } },
                h("option", { value: "" }, "\u0411\u0435\u0437 \u043C\u0430\u0441\u043A\u0438"),
                groups.map(g => h("optgroup", { key: g, label: g }, items.filter(m => m.group === g).map(m => h("option", { key: m.id, value: m.value }, m.label))))) : h("strong", null, active?.label || "Маски"),
            h("button", { class: "mask-clear", type: "button", "aria-label": name("Без маски"), "aria-pressed": value === none, onClick: () => select(none) }, "\u0411\u0435\u0437 \u043C\u0430\u0441\u043A\u0438")),
        h("div", { class: "mask-looks", role: "group", "aria-label": "\u041E\u0444\u043E\u0440\u043C\u043B\u0435\u043D\u0438\u0435 \u043C\u0430\u0441\u043E\u043A" }, maskLooks.map(item => h("button", { type: "button", key: item.id, "aria-pressed": look === item.id, title: item.detail, onClick: () => setMaskLook(item.id) }, item.label))),
        mode !== "camera" && h("input", { type: "search", placeholder: "\u041F\u043E\u0438\u0441\u043A \u043C\u0430\u0441\u043A\u0438", "aria-label": "\u041F\u043E\u0438\u0441\u043A \u043C\u0430\u0441\u043A\u0438", value: query, onKeyDown: e => { if (e.key === "Enter")
                e.preventDefault(); }, onInput: e => search(e.currentTarget.value) }),
        h("div", { class: "mask-groups", role: "group", "aria-label": "\u041A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u0438 \u043C\u0430\u0441\u043E\u043A" }, ["Все", ...groups].map(g => h("button", { type: "button", key: g, "aria-label": "Категория · " + g, "aria-pressed": !phrase && group === g, onClick: () => { filter(g); search(""); } }, g))),
        h("div", { class: "story-mask-options", ref: grid },
            visible.map(m => h("button", { type: "button", key: m.id, "aria-label": name(m.label), title: m.label, "aria-pressed": value === m.value, onClick: () => select(m.value) },
                m.group === "Эмодзи" ? h("span", { class: "mask-glyph", "aria-hidden": "true" }, m.id) : h(Preview, { id: m.id, look: look }),
                h("span", null, m.label.replace(" · эмодзи", "")))),
            !visible.length && h("p", { role: "status" }, "\u041D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u043D\u0430\u0439\u0434\u0435\u043D\u043E. \u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0438\u043B\u0438 \u0432\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043A\u0430\u0442\u0435\u0433\u043E\u0440\u0438\u044E.")));
}

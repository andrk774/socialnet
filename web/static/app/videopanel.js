import { h } from "../vendor/preact/index.js";
import { useLayoutEffect, useRef } from "../vendor/preact/hooks.js";
export function VideoSheet({ title, close, anchor, children }) {
    const ref = useRef(null);
    useLayoutEffect(() => {
        const dialog = ref.current;
        dialog.showModal();
        const align = () => {
            if (!anchor || window.matchMedia("(max-width:600px)").matches) {
                dialog.style.removeProperty("top");
                dialog.style.removeProperty("left");
                return;
            }
            const a = anchor.getBoundingClientRect(), box = dialog.getBoundingClientRect();
            dialog.style.left = Math.max(12, Math.min(a.right - box.width, innerWidth - box.width - 12)) + "px";
            dialog.style.top = Math.max(12, Math.min(a.top - box.height - 8, innerHeight - box.height - 12)) + "px";
        };
        align();
        const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(align) : null;
        observer?.observe(dialog);
        window.addEventListener("resize", align);
        return () => { observer?.disconnect(); window.removeEventListener("resize", align); dialog.close(); };
    }, [anchor]);
    return h("dialog", { class: "sn-video-sheet" + (anchor ? " sn-anchored" : ""), ref: ref, "aria-label": title, onCancel: e => { e.preventDefault(); e.stopPropagation(); close(); }, onClick: e => { e.stopPropagation(); if (e.target === e.currentTarget)
            close(); } },
        h("div", { class: "sn-sheet-inner" },
            h("header", { class: "sn-sheet-head" },
                h("svg", { width: "38", height: "38", viewBox: "0 0 40 40", fill: "none", "aria-hidden": "true" },
                    h("rect", { x: "7", y: "4", width: "31", height: "24", rx: "7", fill: "#96caff", transform: "rotate(9 7 4)" }),
                    h("rect", { x: "1", y: "11", width: "32", height: "24", rx: "7", fill: "#187bfa" }),
                    h("path", { d: "M14 18Q14 16 16 17L24 22Q25 23 24 24L16 29Q14 30 14 28Z", fill: "white" })),
                h("h3", null, title),
                h("button", { type: "button", class: "sn-sheet-close", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C", onClick: close },
                    h("svg", { width: "18", height: "18", viewBox: "0 0 20 20", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "aria-hidden": "true" },
                        h("path", { d: "m5 5 10 10M15 5 5 15" })))),
            h("div", { class: "sn-sheet-content" }, children)));
}
export function ccPreference() {
    try {
        return localStorage.getItem("socialnet.showCaptions") !== "off";
    }
    catch {
        return true;
    }
}
export function saveCC(enabled) {
    try {
        localStorage.setItem("socialnet.showCaptions", enabled ? "on" : "off");
    }
    catch { }
}
const entities = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#34;": '"', "&#39;": "'", "&nbsp;": " " };
const seconds = (value) => value.split(":").reduce((sum, unit) => sum * 60 + Number(unit), 0);
export function transcript(vtt) {
    const result = [];
    for (const block of vtt.replace(/\r/g, "").split(/\n{2,}/)) {
        if (/^NOTE(?:\s|$)/.test(block))
            continue;
        const cue = block.match(/^(?:(?:[^\n]+)\n)?((?:\d+:)?\d\d:\d\d\.\d{3})\s+-->\s+((?:\d+:)?\d\d:\d\d\.\d{3})[^\n]*\n([\s\S]+)/);
        if (!cue)
            continue;
        const text = cue[3].replace(/<[^>]*>/g, "").replace(/&(?:amp|lt|gt|quot|#34|#39|nbsp);/g, s => entities[s]).trim();
        const from = seconds(cue[1]), to = seconds(cue[2]);
        if (text && Number.isFinite(from) && Number.isFinite(to) && to > from)
            result.push({ from, to, text });
    }
    return result;
}

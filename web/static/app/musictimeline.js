import { h } from "../vendor/preact/index.js";
import { useEffect, useId, useState } from "../vendor/preact/hooks.js";
import { duration } from "./ui.js";
const styles = [["line", "Обычная линия"], ["wave", "Синусоидальная волна"], ["spectrum", "Звуковой спектр"], ["glow", "Светящийся ползунок"], ["gradient", "Градиентная полоса"], ["pulse", "Импульсная волна"]];
// Use short labels between the two clocks on narrow screens.
const shortName = {
    line: "Линия", wave: "Волна", spectrum: "Спектр", glow: "Свечение", gradient: "Градиент", pulse: "Импульс"
};
const wave = "M-100 24 Q-87.5 4 -75 24 T-50 24 T-25 24 T0 24 T25 24 T50 24 T75 24 T100 24 T125 24 T150 24 T175 24 T200 24 T225 24 T250 24 T275 24 T300 24 T325 24 T350 24 T375 24 T400 24 T425 24 T450 24 T475 24 T500 24";
const pulse = "M-140 24" + "h40l10-10 10 22 10-12h40l10-18 10 36 10-18".repeat(5);
const styleKey = "sn-player-animation", markerKey = "sn-player-marker", changeEvent = "sn-player-animation-change";
function readAnimation() {
    let value = null, marker = true;
    try {
        value = localStorage.getItem(styleKey);
        marker = localStorage.getItem(markerKey) !== "off";
    }
    catch { }
    return { style: styles.find(([key]) => key === value)?.[0] ?? "wave", marker };
}
function useAnimation() {
    const [settings, setSettings] = useState(readAnimation);
    useEffect(() => {
        const sync = (event) => {
            if (event instanceof StorageEvent && event.key !== null && event.key !== styleKey && event.key !== markerKey)
                return;
            const next = event instanceof CustomEvent ? event.detail : null;
            if (typeof next === "string" && styles.some(([k]) => k === next))
                setSettings(s => ({ ...s, style: next }));
            else if (typeof next?.marker === "boolean" && styles.some(([k]) => k === next.style))
                setSettings(next);
            else
                setSettings(readAnimation());
        };
        window.addEventListener(changeEvent, sync);
        window.addEventListener("storage", sync);
        return () => { window.removeEventListener(changeEvent, sync); window.removeEventListener("storage", sync); };
    }, []);
    function change(style, marker = settings.marker) {
        const next = { style, marker };
        setSettings(next);
        try {
            localStorage.setItem(styleKey, style);
            localStorage.setItem(markerKey, marker ? "on" : "off");
        }
        catch { }
        window.dispatchEvent(new CustomEvent(changeEvent, { detail: next }));
    }
    return { ...settings, change };
}
function TimelineArt({ style, pct, marker }) {
    const id = useId().replace(/[^a-z0-9]/gi, "");
    return h("div", { class: "music-visualizer-art", "aria-hidden": "true", style: { "--progress": pct + "%" } },
        (style === "wave" || style === "pulse") ? h("svg", { viewBox: "0 0 400 48", width: "400", height: "48", fill: "none", stroke: "currentColor", "stroke-width": "2", preserveAspectRatio: "none" },
            h("defs", null,
                h("clipPath", { id: id + "clip" },
                    h("rect", { width: pct * 4, height: "48" }))),
            h("g", { class: "wave-track" },
                h("path", { d: style === "pulse" ? pulse : wave })),
            h("g", { "clip-path": `url(#${id}clip)` },
                h("g", { class: "wave-fill" },
                    h("path", { d: style === "pulse" ? pulse : wave })))) : style === "spectrum" ? h("div", { class: "spectrum-bars" }, Array.from({ length: 48 }, (_, i) => h("i", { key: i, class: i / 48 * 100 < pct ? "played" : "", style: { "--bar": ((i * 13) % 29 + 9) + "px", "--delay": -(i % 7) * .13 + "s" } }))) : h("div", { class: "timeline-rail" },
            h("span", null)),
        (marker || !["wave", "spectrum", "pulse"].includes(style)) && h("span", { class: "timeline-thumb" }));
}
export function MusicAnimationPicker() {
    const { style, marker, change } = useAnimation();
    const [visible, setVisible] = useState(!document.hidden);
    useEffect(() => { const changed = () => setVisible(!document.hidden); document.addEventListener("visibilitychange", changed); return () => document.removeEventListener("visibilitychange", changed); }, []);
    return h("div", { class: "deck-animation-options", role: "group", "aria-label": "\u0410\u043D\u0438\u043C\u0430\u0446\u0438\u044F \u043F\u043B\u0435\u0435\u0440\u0430" },
        styles.map(([key, name]) => h("button", { key: key, type: "button", "aria-pressed": style === key, onClick: () => change(key) },
            h("span", { class: "animation-option-heading" },
                h("span", null, name),
                h("span", { class: "animation-check", "aria-hidden": "true" }, style === key ? "✓" : "")),
            h("span", { class: "music-visualizer animation-preview", "data-style": key, "data-playing": visible ? "true" : "false", "aria-hidden": "true" },
                h("span", { class: "music-visualizer-track" },
                    h(TimelineArt, { marker: marker, style: key, pct: 58 }))))),
        h("label", { class: "music-animation-choice" },
            h("input", { type: "checkbox", checked: marker, onChange: e => change(style, e.currentTarget.checked) }),
            "\u041C\u0435\u0442\u043A\u0430 \u043F\u0435\u0440\u0435\u043C\u043E\u0442\u043A\u0438 \u043D\u0430 \u0432\u043E\u043B\u043D\u0435 \u0438 \u0441\u043F\u0435\u043A\u0442\u0440\u0435"));
}
export function MusicTimeline({ elapsed, length, paused, seek, showStyleControl = true, showTimes = false }) {
    const { style, marker, change } = useAnimation();
    const [visible, setVisible] = useState(!document.hidden);
    useEffect(() => { if (!document.getElementById("music-animation-styles")) {
        const link = document.createElement("link");
        link.id = "music-animation-styles";
        link.rel = "stylesheet";
        link.href = "/static/music-animation.css";
        document.head.append(link);
    } const visibility = () => setVisible(!document.hidden); document.addEventListener("visibilitychange", visibility); return () => { document.removeEventListener("visibilitychange", visibility); }; }, []);
    const max = Number.isFinite(length) && length > 0 ? length : 0;
    const value = Math.min(max, Math.max(0, Number.isFinite(elapsed) ? elapsed : 0)), pct = max ? value / max * 100 : 0;
    return h("div", { class: "music-visualizer", "data-style": style, "data-playing": !paused && visible && max > 0 ? "true" : "false" },
        h("div", { class: "music-visualizer-track" },
            h(TimelineArt, { marker: marker, style: style, pct: pct }),
            h("input", { type: "range", min: 0, max: max || 1, step: .1, value: value, disabled: !max, "aria-label": "\u041F\u043E\u0437\u0438\u0446\u0438\u044F \u0432\u043E\u0441\u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0434\u0435\u043D\u0438\u044F", "aria-valuetext": `${duration(value)} из ${duration(max)}`, onInput: e => seek(Number(e.currentTarget.value)) })),
        (showTimes || showStyleControl) && h("div", { class: "timeline-meta" },
            showTimes && h("span", { class: "deck-elapsed" }, duration(value)),
            showStyleControl && h("label", { class: "music-animation-choice" },
                showTimes ? "Стиль" : "Анимация",
                h("select", { "aria-label": "\u0410\u043D\u0438\u043C\u0430\u0446\u0438\u044F \u043F\u043B\u0435\u0435\u0440\u0430", value: style, onChange: e => change(e.currentTarget.value) }, styles.map(([key, name]) => h("option", { value: key, title: name }, showTimes ? shortName[key] : name)))),
            showTimes && h("span", { class: "deck-remaining" }, max ? "−" + duration(Math.ceil(max - value)) : "–:––")),
        style === "spectrum" && h("small", { class: "spectrum-note" }, "\u0414\u0435\u043A\u043E\u0440\u0430\u0442\u0438\u0432\u043D\u044B\u0439 \u0441\u043F\u0435\u043A\u0442\u0440 \u2014 \u043D\u0435 \u0438\u0437\u043C\u0435\u0440\u0435\u043D\u0438\u0435 \u0447\u0430\u0441\u0442\u043E\u0442 \u0430\u0443\u0434\u0438\u043E."));
}

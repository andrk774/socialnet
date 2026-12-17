import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { patch } from "./api.js";
import { MarkIcon } from "./actionmarks.js";
import { useLocale } from "./i18n.js";
import { applyAnimations } from "./session.js";
const themes = [
    ["system", "Как в системе", "System", "M4 4h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM12 17v4m-4 0h8"],
    ["light", "Светлая", "Light", "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M17 12a5 5 0 1 0-10 0 5 5 0 0 0 10 0Z"],
    ["dark", "Тёмная", "Dark", "M21 14A9.3 9.3 0 0 1 10 3a9.2 9.2 0 1 0 11 11Z"],
];
export function ThemePicker({ value, onChange }) {
    const en = useLocale() === "en";
    return h("div", { class: "settings-row appearance-theme" },
        h("span", { id: "theme-label" }, en ? "Theme" : "Тема"),
        h("div", { class: "theme-track", role: "group", "aria-labelledby": "theme-label", "data-mode": value }, themes.map(([id, ru, label, path]) => h("button", { type: "button", key: id, "aria-pressed": value === id, onClick: () => onChange(id) },
            h("svg", { width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
                h("path", { d: path })),
            en ? label : ru))));
}
const effects = ["classic", "spark", "glow", "bubbles", "off"];
function EffectPicker({ kind, value, choose, busy }) {
    const en = useLocale() === "en";
    const heart = kind === "heart";
    const title = heart ? (en ? "Likes" : "Лайки") : (en ? "Bookmarks" : "Закладки");
    const labels = en
        ? { classic: heart ? "Heartbeat" : "Bounce", spark: "Sparks", glow: "Glow", bubbles: "Bubbles", off: "No animation" }
        : { classic: heart ? "Пульс" : "Прыжок", spark: "Искры", glow: "Свечение", bubbles: "Пузырьки", off: "Без анимации" };
    const [replay, play] = useState(0);
    const [playing, setPlaying] = useState("off");
    function preview(effect) {
        setPlaying(matchMedia("(prefers-reduced-motion: reduce)").matches ? "off" : effect);
        play(n => n + 1);
    }
    return h("div", { class: `effect-card for-${kind}`, "data-kind": kind, role: "group", "aria-label": title },
        h("div", { class: "effect-heading" },
            h("strong", null, title),
            h("button", { type: "button", class: "effect-preview", disabled: value === "off", "aria-label": `${title} · ${en ? "Preview" : "Посмотреть"} · ${labels[value]}`, onClick: () => preview(value) },
                h(MarkIcon, { key: replay, kind: kind, active: true, effect: value === playing ? playing : "off", done: () => setPlaying("off") }))),
        h("div", { class: "effect-options" }, effects.map(id => h("button", { type: "button", key: id, "data-choice": id, "aria-pressed": value === id, disabled: busy, onClick: () => { choose(id); preview(id); } },
            h("span", { class: "effect-dot", "aria-hidden": "true" }),
            labels[id]))));
}
export function AnimationSettings({ user }) {
    const en = useLocale() === "en";
    const [draft, edit] = useState({});
    const [status, setStatus] = useState("idle");
    const saved = user.animations ?? { heart: "classic", bookmark: "classic", cursor_trail: false, revision: 0 };
    const kinds = ["heart", "bookmark"];
    const changes = {};
    for (const kind of kinds) {
        if (draft[kind] && draft[kind] !== saved[kind])
            changes[kind] = draft[kind];
    }
    const trail = draft.cursor_trail ?? saved.cursor_trail;
    if (trail !== saved.cursor_trail)
        changes.cursor_trail = trail;
    // When another device saves our draft value, stop treating it as a local edit.
    // Later updates to that same field must still apply.
    useEffect(() => {
        edit(current => {
            const next = { ...current };
            if (next.heart === saved.heart)
                delete next.heart;
            if (next.bookmark === saved.bookmark)
                delete next.bookmark;
            if (next.cursor_trail === saved.cursor_trail)
                delete next.cursor_trail;
            return Object.keys(next).length === Object.keys(current).length ? current : next;
        });
    }, [saved.revision]);
    const dirty = Object.keys(changes).length > 0;
    const busy = status === "busy";
    function choose(kind, effect) {
        setStatus("idle");
        edit({ ...changes, [kind]: effect === saved[kind] ? undefined : effect });
    }
    function toggleTrail() {
        setStatus("idle");
        edit({ ...changes, cursor_trail: trail === saved.cursor_trail ? !trail : undefined });
    }
    async function save() {
        if (!dirty || busy)
            return;
        setStatus("busy");
        try {
            const result = await patch("/users/me/animations", changes);
            applyAnimations(user.id, result);
            edit({});
            setStatus("saved");
        }
        catch {
            setStatus("error");
        }
    }
    return h("div", { class: "animation-settings", "aria-labelledby": "effects-title", role: "region" },
        h("h2", { id: "effects-title" }, en ? "Animations" : "Анимации"),
        h("p", { class: "motion-hint" }, en ? "Tap an effect to preview it. Tap the icon to play it again." : "Нажмите на эффект, чтобы увидеть его. Для повтора нажмите на значок."),
        h("p", { class: "motion-reduced" }, en ? "Your device has reduced motion enabled. You can still save effects." : "На устройстве включено уменьшение движения. Эффекты можно выбрать и сохранить."),
        h("div", { class: "effect-grid" }, kinds.map(kind => h(EffectPicker, { key: kind, kind: kind, value: changes[kind] ?? saved[kind], busy: busy, choose: value => choose(kind, value) }))),
        h("div", { class: "trail-setting", "data-on": String(trail) },
            h("svg", { viewBox: "0 0 58 42", width: "54", height: "42", "aria-hidden": "true", fill: "none", "stroke-linecap": "round" },
                h("defs", null,
                    h("linearGradient", { id: "trail-colors" },
                        h("stop", { "stop-color": "#b787ff" }),
                        h("stop", { offset: "1", "stop-color": "#00cce9" }))),
                h("path", { class: "trail-sample", d: "M3 29C13 31 18 11 27 22S42 22 45 13", stroke: "url(#trail-colors)", "stroke-width": "3" }),
                h("path", { d: "M40 6l16 8-7 2-3 7Z", fill: "var(--ink)", stroke: "var(--surface)", "stroke-width": "1.6", "stroke-linejoin": "round" })),
            h("div", null,
                h("strong", { id: "trail-label" }, en ? "Glowing cursor trail" : "Светящийся след курсора"),
                h("span", { id: "trail-note" }, en ? "On computers with a mouse or trackpad" : "На компьютере с мышью или трекпадом")),
            h("button", { type: "button", role: "switch", "aria-checked": trail, "aria-labelledby": "trail-label", "aria-describedby": "trail-note", disabled: busy, onClick: toggleTrail },
                h("span", { "aria-hidden": "true" }))),
        h("div", { class: "effect-footer" },
            h("span", { role: "status" }, status === "saved" ? (en ? "Saved to your account" : "Сохранено в аккаунте")
                : (en ? "Applies on all your devices" : "Для всех ваших устройств")),
            h("button", { type: "button", class: "effect-save", onClick: save, disabled: busy || !dirty }, busy ? (en ? "Saving…" : "Сохраняем…") : (en ? "Save" : "Сохранить"))),
        status === "error" && h("p", { role: "alert" }, en ? "Couldn’t save. Try again." : "Не удалось сохранить. Попробуйте ещё раз."));
}

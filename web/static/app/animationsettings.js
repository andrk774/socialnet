import { animateSocial, SocialGlyph } from "./socialmotion.js";
import { Loader } from "./loaders.js";
import { animateCart, enterPhoto } from "./gallerymotion.js";
import { previewTrail } from "./cursortrail.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { defaultAnimations, patch, socialOptions } from "./api.js";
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
    const [compact, setCompact] = useState(() => document.documentElement.dataset.layout === "classic");
    function layout(enabled) {
        setCompact(enabled);
        if (enabled)
            document.documentElement.dataset.layout = "classic";
        else
            delete document.documentElement.dataset.layout;
        try {
            localStorage.setItem("sn-classic", enabled ? "1" : "0");
        }
        catch { /* this tab only */ }
    }
    return h("div", null,
        h("div", { class: "settings-row appearance-theme" },
            h("span", { id: "theme-label" }, en ? "Theme" : "Тема"),
            h("div", { class: "theme-track", role: "group", "aria-labelledby": "theme-label", "data-mode": value }, themes.map(([id, ru, label, path]) => h("button", { type: "button", key: id, "aria-pressed": value === id, onClick: () => onChange(id) },
                h("svg", { width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
                    h("path", { d: path })),
                en ? label : ru)))),
        h("label", { class: "settings-row classic-choice" },
            h("span", null, en ? "Classic 2017 · compact feed" : "Классика 2017 · компактная лента"),
            h("input", { type: "checkbox", checked: compact, onChange: e => layout(e.currentTarget.checked) })));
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
const loaderLabels = {
    ring: ["Кольцо", "Ring"], bar: ["Полоса", "Bar"], wave: ["Волна", "Wave"], dots: ["Точки", "Dots"], off: ["Без анимации", "No animation"]
};
const panelLabels = {
    page_loader: ["Загрузка страниц", "Page loading"], download: ["Скачивание", "Downloads"],
    carousel: ["Карусель фото", "Photo carousel"], cart: ["Корзина в Маркете", "Shopping cart"]
};
const panelOptions = {
    page_loader: loaderLabels, download: loaderLabels,
    carousel: { slide: ["Сдвиг", "Slide"], coverflow: ["3D-карусель", "3D carousel"], fade: ["Плавная смена", "Fade"], off: loaderLabels.off },
    cart: { fly: ["Перелёт", "Fly to cart"], pulse: ["Пульс", "Pulse"], off: loaderLabels.off }
};
const trails = { glow: ["Свечение", "Glow"], spark: ["Искры", "Sparks"], bubbles: ["Пузырьки", "Bubbles"], ribbons: ["Ленты", "Ribbons"] };
const panels = Object.keys(panelLabels);
const fields = Object.keys(defaultAnimations).filter((key) => key !== "revision");
function MotionPanel({ kind, values, busy, choose }) {
    const language = useLocale() === "en" ? 1 : 0;
    const title = panelLabels[kind][language];
    const value = values[kind];
    const [take, replay] = useState(0);
    const [percent, setPercent] = useState(64);
    const photo = useRef(null);
    const source = useRef(null);
    const target = useRef(null);
    useEffect(() => {
        if (!take || value === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches)
            return;
        if (kind === "carousel" && photo.current)
            enterPhoto(photo.current, values.carousel, take % 2 ? 1 : -1);
        if (kind === "cart" && source.current && target.current)
            animateCart(source.current, target.current, values.cart);
        if (kind === "download") {
            const start = performance.now();
            const timer = window.setInterval(() => {
                const next = Math.min(100, Math.round((performance.now() - start) / 14));
                setPercent(next);
                if (next === 100)
                    clearInterval(timer);
            }, 36);
            return () => clearInterval(timer);
        }
        return undefined;
    }, [take, kind, value]);
    return h("div", { class: "motion-panel", "data-panel": kind },
        h("label", { for: `motion-${kind}` }, title),
        h("button", { type: "button", class: "motion-demo", "aria-label": (language ? "Preview · " : "Посмотреть · ") + title, onClick: () => replay(n => n + 1), disabled: value === "off" },
            kind === "page_loader" && h("span", { class: "sn-page-loading", key: take },
                h(Loader, { style: values.page_loader }),
                language ? "Loading…" : "Загрузка…"),
            kind === "download" && h("span", { class: "motion-file" },
                h(Loader, { style: values.download, percent: percent }),
                percent,
                "%"),
            kind === "carousel" && h("span", { class: "motion-landscapes", "data-style": value, "aria-hidden": "true" },
                h("span", null),
                h("span", { ref: photo, key: take, "data-scene": take % 3 }),
                h("span", null)),
            kind === "cart" && h("span", { class: "motion-basket", "aria-hidden": "true" },
                h("span", { ref: source }, "+1"),
                h("span", { ref: target },
                    h("svg", { width: "24", height: "24", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-linecap": "round", "stroke-linejoin": "round", "stroke-width": "1.9" },
                        h("path", { d: "M2 4h3l3 12h11l3-9H6" }),
                        h("circle", { cx: "10", cy: "20", r: "1" }),
                        h("circle", { cx: "18", cy: "20", r: "1" }))))),
        h("select", { id: `motion-${kind}`, value: value, disabled: busy, onChange: e => { choose(e.currentTarget.value); replay(n => n + 1); } }, Object.entries(panelOptions[kind]).map(([id, labels]) => h("option", { key: id, value: id }, labels[language]))));
}
function TrailChoices({ value, busy, choose }) {
    const language = useLocale() === "en" ? 1 : 0;
    const canvas = useRef(null);
    const [take, replay] = useState(0);
    useEffect(() => {
        if (canvas.current)
            return previewTrail(canvas.current, value, take > 0 && !matchMedia("(prefers-reduced-motion: reduce)").matches);
        return undefined;
    }, [take, value]);
    return h("div", { class: "trail-choices" },
        h("button", { type: "button", class: "trail-preview", "aria-label": language ? "Preview cursor trail" : "Посмотреть след курсора", onClick: () => replay(n => n + 1) },
            h("canvas", { ref: canvas, width: "568", height: "148", "aria-hidden": "true" })),
        h("div", { role: "group", "aria-label": language ? "Cursor trail style" : "Стиль следа курсора" }, Object.keys(trails).map(style => h("button", { type: "button", key: style, "data-trail": style, disabled: busy, "aria-pressed": value === style, onClick: () => { choose(style); replay(n => n + 1); } }, trails[style][language]))));
}
const socialLabels = {
    messages: ["Отправка сообщений", "Sending messages"], receipts: ["Галочки прочтения", "Read receipts"],
    notifications: ["Колокольчик", "Notification bell"], friends: ["Друзья", "Friend requests"],
    subscriptions: ["Подписки", "Subscriptions"], stories: ["Истории", "Stories"],
    search: ["Поиск", "Search"],
    music: ["Смена трека и обложки", "Track and cover"], comments: ["Комментарии", "Comments"],
    navigation: ["Разделы меню", "Menu sections"], gifts: ["Подарки", "Gifts"], coins: ["Переводы монет", "Coin transfers"]
};
const styleLabels = {
    scan: ["Следопыт", "Follow the trail"],
    lift: ["Подъём", "Rise"], pop: ["Пульс", "Pulse"], fade: ["Проявление", "Fade in"], draw: ["Прорисовка", "Draw"],
    glow: ["Свечение", "Glow"], swing: ["Качание", "Swing"], zoom: ["Приближение", "Zoom"],
    slide: ["Сдвиг", "Slide"], spin: ["Поворот", "Turn"], off: ["Без анимации", "No animation"]
};
function SocialRow({ kind, value, choose, busy }) {
    const lang = useLocale() === "en" ? 1 : 0;
    const title = socialLabels[kind][lang];
    const icon = useRef(null);
    return h("div", { class: "social-effect", "data-kind": kind },
        h("button", { type: "button", class: "social-demo", "aria-label": (lang ? "Preview · " : "Посмотреть · ") + title, disabled: value === "off", onClick: () => animateSocial(icon.current, kind, value) },
            h("span", { ref: icon },
                h(SocialGlyph, { kind: kind }))),
        h("label", { for: "motion-" + kind }, title),
        h("select", { id: "motion-" + kind, value: value, disabled: busy, onChange: e => {
                const style = e.currentTarget.value;
                choose(style);
                animateSocial(icon.current, kind, style);
            } }, socialOptions[kind].map(style => h("option", { key: style, value: style }, styleLabels[style][lang]))));
}
function MangoEffects({ values, busy, receive }) {
    const en = useLocale() === "en";
    const [note, say] = useState("");
    const paste = useRef(null);
    const stop = useRef(null);
    useEffect(() => () => stop.current?.(), []);
    function importValues(input) {
        const entries = input && typeof input === "object" && !Array.isArray(input) ? Object.entries(input) : [];
        const valid = entries.length > 0 && entries.every(([name, value]) => {
            if (name === "cursor_trail" || name === "enabled")
                return typeof value === "boolean";
            if (typeof value !== "string")
                return false;
            if (name === "cursor_style")
                return Object.hasOwn(trails, value);
            if (name === "heart" || name === "bookmark")
                return effects.includes(value);
            if (Object.hasOwn(panelOptions, name))
                return Object.hasOwn(panelOptions[name], value);
            return Object.hasOwn(socialOptions, name) && socialOptions[name].includes(value);
        });
        if (!valid) {
            say(en ? "Check the copied settings." : "Проверьте скопированные настройки.");
            return false;
        }
        receive(Object.fromEntries(entries));
        if (paste.current)
            paste.current.value = "";
        say(en ? "Settings loaded. Review and save any changes." : "Настройки получены. Проверьте и сохраните изменения.");
        return true;
    }
    function sync() {
        stop.current?.();
        const origin = "https://mangoecosystem.ru";
        const challenge = Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, "0")).join("");
        const selected = Object.fromEntries(fields.map(key => [key, values[key]]));
        // COOP isolates the ID popup. The callback rejoins this origin, never a URL supplied by the user.
        let channel;
        if (location.origin === "https://social.mangoecosystem.ru" && "BroadcastChannel" in window) {
            try {
                channel = new BroadcastChannel("mango-effects:" + challenge);
            }
            catch { /* Keep the manual import. */ }
        }
        const payload = encodeURIComponent(JSON.stringify({ app: "social", challenge, values: selected, reply: channel ? "social-v1" : undefined }));
        const popup = window.open(origin + "/effects#" + payload, "_blank");
        say(popup ? (en ? "Confirm in Mango ID." : "Подтвердите действие в Mango ID.") : (en ? "Allow the Mango ID window to open." : "Разрешите открытие окна Mango ID."));
        if (!popup) {
            channel?.close();
            return;
        }
        function reply(event) {
            const local = channel && event.currentTarget === channel && event.origin === location.origin;
            if (!local && (event.source !== popup || event.origin !== origin))
                return;
            if (event.data?.type !== "mango-effects" || event.data.challenge !== challenge)
                return;
            if (event.data.values) {
                if (!importValues(event.data.values))
                    return;
            }
            else if (event.data.ok === true)
                say(en ? "Saved to Mango ID." : "Сохранено в Mango ID.");
            else
                return;
            if (local)
                channel?.postMessage({ type: "mango-effects-received", challenge });
            stop.current?.();
        }
        const timer = window.setTimeout(() => { stop.current?.(); say(en ? "Open Mango ID again to sync." : "Для синхронизации откройте Mango ID ещё раз."); }, 330000);
        stop.current = () => { window.clearTimeout(timer); window.removeEventListener("message", reply); channel?.close(); stop.current = null; };
        channel?.addEventListener("message", reply);
        window.addEventListener("message", reply);
    }
    useEffect(() => { if (busy)
        stop.current?.(); }, [busy]);
    return h("details", { class: "id-effects" },
        h("summary", null, en ? "Sync with Mango ID" : "Синхронизация с Mango ID"),
        h("p", null, en ? "Choose which settings to use in the Mango ID window." : "В окне Mango ID выберите, куда перенести настройки."),
        h("button", { type: "button", class: "effect-save", disabled: busy, onClick: sync }, en ? "Open Mango ID" : "Открыть Mango ID"),
        h("p", { role: "status" }, note),
        h("details", null,
            h("summary", null, en ? "Paste settings from Mango ID" : "Вставить настройки из Mango ID"),
            h("textarea", { ref: paste, maxLength: 2400, "aria-label": en ? "Settings from Mango ID" : "Настройки из Mango ID" }),
            h("button", { type: "button", disabled: busy, onClick: () => { try {
                    importValues(JSON.parse(paste.current?.value || ""));
                }
                catch {
                    importValues(null);
                } } }, en ? "Apply" : "Применить")));
}
export function AnimationSettings({ user }) {
    const en = useLocale() === "en";
    const [draft, edit] = useState({});
    const [status, setStatus] = useState("idle");
    const saved = { ...defaultAnimations, ...user.animations };
    const kinds = ["heart", "bookmark"];
    const changes = Object.fromEntries(fields.filter(key => draft[key] !== undefined && draft[key] !== saved[key]).map(key => [key, draft[key]]));
    const values = { ...saved, ...changes };
    const trail = values.cursor_trail;
    // A remote save can satisfy a pending edit. Release that field for subsequent updates.
    useEffect(() => {
        edit(current => {
            const next = { ...current };
            for (const key of fields)
                if (next[key] === saved[key])
                    delete next[key];
            return Object.keys(next).length === Object.keys(current).length ? current : next;
        });
    }, [saved.revision]);
    const dirty = Object.keys(changes).length > 0;
    const busy = status === "busy";
    function choose(kind, value) {
        setStatus("idle");
        edit({ ...changes, [kind]: value === saved[kind] ? undefined : value });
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
        h("div", { class: "motion-master" },
            h("div", null,
                h("strong", { id: "motion-master-label" }, en ? "All animations" : "Все анимации"),
                h("small", { id: "motion-master-description" }, en ? "Switch off and keep your choices." : "При отключении выбранные эффекты сохранятся.")),
            h("button", { type: "button", role: "switch", "aria-checked": values.enabled, "aria-labelledby": "motion-master-label", "aria-describedby": "motion-master-description", disabled: busy, onClick: () => choose("enabled", !values.enabled) },
                h("span", { "aria-hidden": "true" }))),
        values.enabled && h("div", { class: "motion-content" },
            h("mango-motion-options", { key: en ? "en" : "ru", lang: en ? "en" : "ru" }),
            h("p", { class: "motion-hint" }, en ? "Choose an effect, then tap its preview to replay." : "Выберите эффект. Чтобы повторить, нажмите на пример."),
            h("p", { class: "motion-reduced" }, en ? "Your device has reduced motion enabled. You can still save effects." : "На устройстве включено уменьшение движения. Эффекты можно выбрать и сохранить."),
            h("div", { class: "effect-grid" }, kinds.map(kind => h(EffectPicker, { key: kind, kind: kind, value: changes[kind] ?? saved[kind], busy: busy, choose: value => choose(kind, value) }))),
            h("div", { class: "motion-panels" }, panels.map(kind => h(MotionPanel, { key: kind, kind: kind, values: values, busy: busy, choose: value => choose(kind, value) }))),
            h("div", { class: "trail-setting", "data-on": String(trail) },
                h("svg", { viewBox: "0 0 58 42", width: "54", height: "42", "aria-hidden": "true", fill: "none", "stroke-linecap": "round" },
                    h("defs", null,
                        h("linearGradient", { id: "trail-colors" },
                            h("stop", { "stop-color": "#b787ff" }),
                            h("stop", { offset: "1", "stop-color": "#00cce9" }))),
                    h("path", { class: "trail-sample", d: "M3 29C13 31 18 11 27 22S42 22 45 13", stroke: "url(#trail-colors)", "stroke-width": "3" }),
                    h("path", { d: "M40 6l16 8-7 2-3 7Z", fill: "var(--ink)", stroke: "var(--surface)", "stroke-width": "1.6", "stroke-linejoin": "round" })),
                h("div", null,
                    h("strong", { id: "trail-label" }, en ? "Cursor trail" : "След курсора"),
                    h("span", { id: "trail-note" }, en ? "On computers with a mouse or trackpad" : "На компьютере с мышью или трекпадом")),
                h("button", { type: "button", role: "switch", "aria-checked": trail, "aria-labelledby": "trail-label", "aria-describedby": "trail-note", disabled: busy, onClick: () => choose("cursor_trail", !trail) },
                    h("span", { "aria-hidden": "true" }))),
            trail && h(TrailChoices, { value: values.cursor_style, busy: busy, choose: style => choose("cursor_style", style) }),
            h("h3", null, en ? "Interactions and media" : "Общение и медиа"),
            h("div", { class: "social-options" }, Object.keys(socialLabels).map(kind => h(SocialRow, { key: kind, kind: kind, value: values[kind], busy: busy, choose: style => choose(kind, style) })))),
        h(MangoEffects, { values: values, busy: busy, receive: updates => { edit(prev => ({ ...prev, ...updates })); setStatus("idle"); } }),
        h("div", { class: "effect-footer" },
            h("span", { role: "status" }, status === "saved" ? (en ? "Saved to your account" : "Сохранено в аккаунте")
                : (en ? "Applies on all your devices" : "Для всех ваших устройств")),
            h("button", { type: "button", class: "effect-save", onClick: save, disabled: busy || !dirty }, busy ? (en ? "Saving…" : "Сохраняем…") : (en ? "Save" : "Сохранить"))),
        status === "error" && h("p", { role: "alert" }, en ? "Couldn’t save. Try again." : "Не удалось сохранить. Попробуйте ещё раз."));
}

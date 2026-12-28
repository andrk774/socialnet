import { h } from "../vendor/preact/index.js";
import { useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { activeAnimations, fetchBlob } from "./api.js";
import { me } from "./session.js";
const liveName = /^mango-live-[a-z0-9_-]{1,80}(?:\.gif)?$/i;
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const limit = 10 * 1024 * 1024;
export const liveLabel = (name) => /^mango-live-gift-/i.test(name) ? "Открытка" : "Живой стикер";
export function liveDoc(a) {
    return !!window.MangoLive && a.kind === "document" && a.ext === "gif" &&
        !!a.size && a.size > 0 && a.size <= limit && liveName.test(a.title || "") &&
        uuid.test(a.id) && a.url === "/api/v1/documents/" + a.id + "/download";
}
export function liveFile(file) {
    return !!window.MangoLive && file.type === "image/gif" && file.size > 0 && file.size <= limit &&
        liveName.test(file.name) && /\.gif$/i.test(file.name);
}
// Studio and AI callbacks can complete after switching the open dialog or account.
// Check both again *before* any upload to the authenticated documents endpoint.
function useQueue(attach) {
    const owner = me()?.id, active = useRef(false), latest = useRef(attach);
    latest.current = attach;
    useLayoutEffect(() => { active.current = true; return () => { active.current = false; }; }, [owner]);
    const valid = () => !!owner && active.current && owner === me()?.id;
    const send = async (file) => {
        if (!valid())
            return;
        if (!liveFile(file))
            throw Error("Не удалось подготовить анимацию. Выберите другой файл.");
        await latest.current(file);
    };
    return { valid, send };
}
export function LiveStudio({ attach, gifts = false }) {
    const host = useRef(null), [note, setNote] = useState("");
    const owner = me()?.id, { send } = useQueue(attach);
    useLayoutEffect(() => {
        const root = host.current;
        if (!root || !window.MangoLive || !owner)
            return;
        const ai = () => {
            const field = root.closest(".custom-stickers")?.querySelector(".ai-sticker-editor button");
            if (!field) {
                setNote("Генерация с ИИ сейчас недоступна. Выберите готового персонажа или свой файл.");
                return;
            }
            setNote("");
            field.scrollIntoView({ block: "center" });
            field.focus({ preventScroll: true });
        };
        return window.MangoLive.mount(root, { onFile: send, gifts, ai: gifts ? undefined : ai });
    }, [owner, gifts]);
    if (!window.MangoLive || !owner)
        return null;
    return h("div", { class: "sn-live-studio" },
        h("div", { ref: host }),
        h("small", { class: "muted" }, "GIF \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u0441\u044F \u0432 \u0432\u0430\u0448\u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u044B. \u0412 \u0447\u0430\u0442 \u043E\u043D \u043F\u043E\u043F\u0430\u0434\u0451\u0442 \u043F\u043E\u0441\u043B\u0435 \u043D\u0430\u0436\u0430\u0442\u0438\u044F \u00AB\u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C\u00BB."),
        note && h("p", { role: "status" }, note));
}
export function AnimateResult({ photo, attach, disabled }) {
    const [busy, setBusy] = useState(false), [error, setError] = useState("");
    const { valid, send } = useQueue(attach);
    async function animate() {
        if (busy || disabled || !window.MangoLive || !valid())
            return;
        setBusy(true);
        setError("");
        try {
            if (!uuid.test(photo.id))
                throw Error();
            const image = await fetchBlob("/media/" + photo.id + "/full?acl=2");
            if (!valid())
                return;
            await send(await window.MangoLive.fromImage(image, "Стикер с ИИ"));
        }
        catch {
            if (valid())
                setError("Не удалось создать анимацию. Проверьте доступ к изображению и число вложений.");
        }
        finally {
            if (valid())
                setBusy(false);
        }
    }
    return window.MangoLive ? h("div", null,
        h("button", { type: "button", class: "ghost", disabled: disabled || busy, onClick: animate }, busy ? "Создаём анимацию…" : "Оживить и прикрепить"),
        error && h("span", { role: "alert" }, error)) : null;
}
export function AnimatedGift({ name, size = 88 }) {
    const ref = useRef(null);
    const enabled = !!window.MangoLive && activeAnimations(me()).gifts !== "off";
    useLayoutEffect(() => {
        return enabled && ref.current ? window.MangoLive?.gift(ref.current, name) : undefined;
    }, [name, enabled]);
    return enabled ? h("span", { class: "sn-live-gift", role: "img", "aria-label": name, ref: ref, style: { display: "inline-block", width: size, maxWidth: "100%", verticalAlign: "middle" } }) : h("span", null, "\uD83C\uDF81");
}
export function LivePlayer({ doc, file }) {
    const ref = useRef(null), owner = me()?.id;
    const name = liveLabel(doc?.title || file?.name || "");
    useLayoutEffect(() => {
        if (!owner || !window.MangoLive || !ref.current)
            return;
        let active = true;
        const release = window.MangoLive.play(ref.current, async () => {
            if (!active || me()?.id !== owner)
                throw Error();
            if (file && liveFile(file))
                return file;
            if (!doc || !liveDoc(doc))
                throw Error();
            // Documents are intentionally served as octet-stream. Only the same-origin
            // attachment endpoint is eligible, never a URL from user-supplied text.
            const blob = await fetchBlob(doc.url);
            if (!active || me()?.id !== owner || blob.size !== doc.size)
                throw Error();
            return blob.slice(0, blob.size, "image/gif");
        }, name);
        return () => { active = false; release(); };
    }, [doc?.id, doc?.url, doc?.size, file, owner, name]);
    return h("div", { ref: ref, class: "sn-live-player", style: file ? { width: 48, flexShrink: 0 } : { width: 210, maxWidth: "100%" } });
}
export function GreetingCard({ attach }) {
    const [open, setOpen] = useState(false);
    if (!window.MangoLive)
        return null;
    return h("div", { class: "sn-live-cards" },
        h("button", { type: "button", class: "ghost", "aria-expanded": open, onClick: () => setOpen(!open) }, open ? "Свернуть открытки" : "Бесплатные открытки для чата"),
        open && h(LiveStudio, { attach: attach, gifts: true }));
}

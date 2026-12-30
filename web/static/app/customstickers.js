import { MotionList } from "./creator-surfaces.js";
import { LiveStudio } from "./live-chat.js";
import { stampFile, stampLabels } from "./emoji-catalog.js";
import { animateSocial } from "./socialmotion.js";
import { AISticker } from "./ai.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, post, upload } from "./api.js";
import { ErrorLine } from "./ui.js";
import { Icon } from "./shellparts.js";
import { useChatDesign } from "./chatdialog.js";
export function CustomStickers({ select, attach }) {
    useChatDesign();
    const [items, setItems] = useState([]), [title, setTitle] = useState(""), [file, setFile] = useState(), [preview, setPreview] = useState("");
    const [busy, setBusy] = useState(false), [loading, setLoading] = useState(true), [error, setError] = useState(null), [notice, setNotice] = useState("");
    const input = useRef(null);
    async function load() { setLoading(true); try {
        setItems((await get("/stickers")).items);
    }
    finally {
        setLoading(false);
    } }
    useEffect(() => { void load().catch(setError); }, []);
    useEffect(() => { if (!file) {
        setPreview("");
        return;
    } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }, [file]);
    function choose(f) { setError(null); setNotice(""); if (!f)
        return; if (!["image/png", "image/jpeg", "image/gif"].includes(f.type) || f.size > 10 * 1024 * 1024) {
        setError(new ApiError(400, "local_validation", "Выберите PNG, JPEG или GIF размером до 10 МБ."));
        if (input.current)
            input.current.value = "";
        return;
    } setFile(f); if (!title.trim())
        setTitle(f.name.replace(/\.[^.]+$/, "").slice(0, 64)); }
    async function create() { if (!file || !title.trim() || busy)
        return; setBusy(true); setError(null); try {
        const photo = await upload("/media", file, { purpose: "sticker" });
        await post("/stickers", { id: photo.id, title: title.trim() });
        setTitle("");
        setFile(undefined);
        if (input.current)
            input.current.value = "";
        await load();
        setNotice("Стикер добавлен. Нажмите на него, чтобы прикрепить к сообщению.");
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    return h("section", { class: "custom-stickers" },
        attach && h(LiveStudio, { attach: attach }),
        h("div", { class: "chat-section-heading" },
            h("span", { class: "chat-tool-symbol" },
                h(Icon, { name: "photo" })),
            h("div", null,
                h("h3", null, "\u041C\u043E\u0438 \u0441\u0442\u0438\u043A\u0435\u0440\u044B"),
                h("p", { class: "muted" }, "\u0412\u0430\u0448 \u043D\u0430\u0431\u043E\u0440 \u0434\u043B\u044F \u043B\u044E\u0431\u043E\u0433\u043E \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D\u0438\u044F")),
            h("span", { class: "sticker-count" }, items.length)),
        h(ErrorLine, { error: error }),
        notice && h("p", { class: "chat-feedback", role: "status" }, notice),
        loading ? h("p", { role: "status", class: "muted" }, "\u0417\u0430\u0433\u0440\u0443\u0436\u0430\u0435\u043C \u0432\u0430\u0448 \u043D\u0430\u0431\u043E\u0440\u2026") : items.length ? h(MotionList, { as: "div", class: "sticker-library" }, items.map(x => h("article", { key: x.id },
            h("button", { type: "button", class: "sticker-pick", disabled: busy, onPointerEnter: e => { if (e.pointerType === "mouse")
                    animateSocial(e.currentTarget.querySelector("img"), "messages"); }, onFocus: e => { if (e.currentTarget.matches(":focus-visible"))
                    animateSocial(e.currentTarget.querySelector("img"), "messages"); }, "aria-label": `Выбрать: ${x.title}`, onClick: () => select(x) },
                h("img", { src: x.thumb_url, alt: "" }),
                h("span", null, x.title)),
            h("button", { type: "button", class: "sticker-remove", disabled: busy, "aria-label": `Удалить стикер ${x.title}`, onClick: async () => { if (!confirm(`Удалить стикер «${x.title}» из вашего набора?`))
                    return; setBusy(true); setError(null); try {
                    await post("/stickers/remove", { id: x.id });
                    await load();
                }
                catch (e) {
                    setError(e);
                }
                finally {
                    setBusy(false);
                } } },
                h(Icon, { name: "trash" }))))) : !error && h("div", { class: "chat-empty" },
            h(Icon, { name: "photo" }),
            h("strong", null, "\u0417\u0434\u0435\u0441\u044C \u0431\u0443\u0434\u0435\u0442 \u0432\u0430\u0448 \u043F\u0435\u0440\u0432\u044B\u0439 \u0441\u0442\u0438\u043A\u0435\u0440"),
            h("p", null, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043A\u0430\u0440\u0442\u0438\u043D\u043A\u0443 \u043D\u0438\u0436\u0435 \u0438 \u0434\u043E\u0431\u0430\u0432\u044C\u0442\u0435 \u0435\u0451 \u0432 \u043D\u0430\u0431\u043E\u0440.")),
        h("form", { class: "sticker-create", onSubmit: e => { e.preventDefault(); void create(); } },
            h("h4", null, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0441\u0442\u0438\u043A\u0435\u0440"),
            file?.type === "image/gif" && h("p", { class: "muted" },
                "\u0417\u0434\u0435\u0441\u044C GIF \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F \u043E\u0434\u043D\u0438\u043C \u043A\u0430\u0434\u0440\u043E\u043C.",
                attach && " Для анимации выберите GIF в студии выше."),
            h("div", { class: "mango-stamps" }, Object.entries(stampLabels).map(([icon, label]) => h("button", { type: "button", key: icon, disabled: busy, onClick: async () => {
                    setBusy(true);
                    try {
                        choose(await stampFile(icon, label));
                        setTitle(label);
                    }
                    catch (e) {
                        setError(e);
                    }
                    finally {
                        setBusy(false);
                    }
                } },
                icon,
                " ",
                label))),
            h("label", { class: "sticker-upload" },
                preview ? h("img", { src: preview, alt: "\u041F\u0440\u0435\u0434\u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0441\u0442\u0438\u043A\u0435\u0440\u0430" }) : h(Icon, { name: "upload" }),
                h("strong", null, file ? file.name : "Выбрать картинку"),
                h("span", null, file ? `${(file.size / 1024 / 1024).toFixed(2)} МБ · Нажмите, чтобы заменить` : "PNG, JPEG или GIF · до 10 МБ"),
                h("input", { ref: input, type: "file", accept: "image/png,image/jpeg,image/gif", "aria-label": "\u041A\u0430\u0440\u0442\u0438\u043D\u043A\u0430 \u0441\u0442\u0438\u043A\u0435\u0440\u0430", disabled: busy, onChange: e => choose(e.currentTarget.files?.[0]) })),
            h("label", null,
                "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0441\u0442\u0438\u043A\u0435\u0440\u0430",
                h("input", { required: true, maxLength: 64, disabled: busy, value: title, placeholder: "\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440, \u043E\u0442\u043B\u0438\u0447\u043D\u043E\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D\u0438\u0435", onInput: e => setTitle(e.currentTarget.value) })),
            h("button", { class: "primary", type: "submit", disabled: busy || !file || !title.trim() }, busy ? "Добавляем…" : "Добавить в мои стикеры"),
            h("small", { class: "muted" }, "\u0412 \u0447\u0430\u0442 \u043D\u0438\u0447\u0435\u0433\u043E \u043D\u0435 \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u0441\u044F \u0434\u043E \u043D\u0430\u0436\u0430\u0442\u0438\u044F \u00AB\u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C\u00BB.")),
        h("div", { key: "ai-editor", class: "sticker-ai" },
            h(AISticker, { attach: attach, created: async (p) => { await post("/stickers", { id: p.id, title: title.trim() || "Стикер с ИИ" }); await load(); } })));
}

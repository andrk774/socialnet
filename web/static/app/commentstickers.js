import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post, upload } from "./api.js";
import { AISticker } from "./ai.js";
import { ErrorLine, Loading } from "./ui.js";
import { tr, useLocale } from "./i18n.js";
const palettes = [
    ["#fff1bb", "#ffb0c4", "#492340"], ["#dbd4ff", "#a8edff", "#193b61"],
    ["#bfffe6", "#f1fbb4", "#154432"], ["#603da8", "#172858", "#fff"]
];
const icons = ["👋", "😍", "🔥", "❤️", "🤗", "😂", "🥳", "😎", "🐱", "🚀", "🌟", "🌧️"];
function preview(canvas, emoji, caption, palette) {
    const ctx = canvas.getContext("2d");
    if (!ctx)
        return;
    const [from, to, ink] = palettes[palette];
    ctx.clearRect(0, 0, 512, 512);
    const fill = ctx.createLinearGradient(0, 0, 430, 510);
    fill.addColorStop(0, from);
    fill.addColorStop(1, to);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(12, 12, 488, 488, 100);
    ctx.fill();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = ink;
    ctx.font = '220px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    ctx.fillText(emoji, 256, caption ? 184 : 256, 366);
    if (!caption)
        return;
    const words = caption.split(/\s+/);
    let lines = [caption];
    for (let size = 64; size >= 32; size -= 2) {
        ctx.font = "800 " + size + "px system-ui,sans-serif";
        lines = [""];
        for (const word of words) {
            const i = lines.length - 1, next = (lines[i] + " " + word).trim();
            if (lines[i] && ctx.measureText(next).width > 430)
                lines.push(word);
            else
                lines[i] = next;
        }
        if (lines.length <= 2 && lines.every(s => ctx.measureText(s).width <= 430))
            break;
    }
    lines.forEach((line, i) => ctx.fillText(line, 256, 386 + (i - (lines.length - 1) / 2) * 58, 430));
}
function image(canvas) {
    return new Promise((ok, fail) => canvas.toBlob(blob => blob ?
        ok(new File([blob], "sticker.png", { type: "image/png" })) : fail(Error(tr("Не удалось создать стикер"))), "image/png"));
}
export function CommentStickers({ busy, working, full, attach, children }) {
    useLocale();
    const [tab, setTab] = useState("ready");
    const [caption, setCaption] = useState(""), [emoji, setEmoji] = useState("😍"), [theme, setTheme] = useState(0);
    const [created, setCreated] = useState(), [items, setItems] = useState(), [error, setError] = useState();
    const canvas = useRef(null);
    useEffect(() => {
        if (tab === "make" && canvas.current)
            preview(canvas.current, emoji, caption.trim(), theme);
    }, [emoji, caption, theme, tab]);
    useEffect(() => {
        if (tab !== "mine")
            return;
        let active = true;
        setItems(undefined);
        void get("/stickers").then(data => { if (active)
            setItems(data.items ?? []); }, e => { if (active)
            setError(e); });
        return () => { active = false; };
    }, [tab]);
    async function save(photo, title) {
        await post("/stickers", { id: photo.id, title });
        setCreated({ ...photo, title });
    }
    async function create() {
        if (busy || !canvas.current)
            return;
        working(true);
        setError(null);
        try {
            const photo = await upload("/media", await image(canvas.current), { purpose: "sticker" });
            await save(photo, caption.trim() || emoji);
        }
        catch (e) {
            setError(e);
        }
        finally {
            working(false);
        }
    }
    const tabs = [["ready", tr("Готовые")], ["mine", tr("Мои стикеры")], ["make", tr("Создать стикер")], ["ai", tr("Стикер с ИИ")]];
    return h("div", { class: "comment-sticker-panel" },
        h("div", { class: "comment-sticker-tabs", role: "group", "aria-label": tr("Стикеры") }, tabs.map(([id, label]) => h("button", { type: "button", key: id, disabled: busy, "aria-pressed": tab === id, onClick: () => { if (tab !== id) {
                setTab(id);
                setCreated(undefined);
                setError(null);
            } } }, label))),
        h(ErrorLine, { error: error }),
        full && h("p", { role: "status" }, tr("Чтобы добавить свой стикер, уберите одно вложение.")),
        created && h("div", { class: "sticker-created", role: "status" },
            h("img", { src: created.thumb_url || created.url, alt: created.title }),
            h("div", null,
                h("strong", null, tr("Сохранён в «Моих стикерах»")),
                h("button", { class: "primary", type: "button", disabled: busy || full, onClick: () => attach(created) }, tr("Прикрепить к комментарию")))),
        tab === "ready" && children,
        tab === "mine" && (items?.length ? h("div", { class: "comment-sticker-grid" }, items.map(item => h("button", { type: "button", key: item.id, disabled: full || busy, onClick: () => attach(item) },
            h("img", { loading: "lazy", src: item.thumb_url || item.url, alt: "" }),
            h("span", null, item.title)))) : items ? h("p", null, tr("Здесь появятся созданные вами стикеры.")) : !error && h(Loading, null)),
        tab === "make" && h("div", { class: "comment-maker" },
            h("canvas", { width: "512", height: "512", ref: canvas, "aria-label": tr("Предпросмотр стикера") }),
            h("div", null,
                h("label", null,
                    tr("Подпись стикера"),
                    h("input", { maxLength: 36, value: caption, placeholder: tr("Ваш текст"), disabled: busy, onInput: e => { setCaption(e.currentTarget.value); setCreated(undefined); } })),
                h("div", { class: "maker-emoji" }, icons.map(icon => h("button", { type: "button", key: icon, disabled: busy, "aria-pressed": emoji === icon, onClick: () => { setEmoji(icon); setCreated(undefined); } }, icon))),
                h("div", { class: "maker-palette" }, [tr("Персиковый"), tr("Голубой"), tr("Мятный"), tr("Ночной")].map((name, i) => h("button", { type: "button", key: i, disabled: busy, "aria-label": name, "aria-pressed": i === theme, onClick: () => { setTheme(i); setCreated(undefined); } }))),
                h("button", { type: "button", class: "primary", disabled: busy || !!created, onClick: () => void create() }, busy ? tr("Сохраняем…") : tr("Добавить в мои стикеры")))),
        tab === "ai" && h(AISticker, { onWorking: b => { working(b); if (b)
                setCreated(undefined); }, created: photo => save(photo, tr("Стикер с ИИ")) }),
        tab !== "ready" && h("small", null, tr("Комментарий отправится только после нажатия «Отправить».")));
}

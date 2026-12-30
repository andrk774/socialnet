import { h } from "../vendor/preact/index.js";
import { useRef, useState } from "../vendor/preact/hooks.js";
import { artModule } from "./creator-modules.js";
import { MotionList } from "./creator-surfaces.js";
export function useStoryLayers(reset) {
    const [state, set] = useState({ items: [], selected: null });
    const { items, selected, paint } = state;
    const current = items.find(item => item.id === selected);
    function change(next) { reset(); set(next); }
    function edit(patch) {
        change({ ...state, items: items.map(item => item === current ? { ...item, ...patch } : item) });
    }
    return { items, paint, current, change, edit, select: (id) => set({ ...state, selected: id }) };
}
const stickers = ["🍊", "💚", "⭐", "🌸", "✨", "🔥"];
const limit = 8;
const maxSide = 2048;
const stickerSizeError = "Стикер должен быть не больше 2048 × 2048.";
// Read dimensions before handing a compressed sticker to the image decoder.
// This is a size preflight, not a substitute for decoding the actual image.
function stickerSize(data, mime) {
    const end = data.byteLength;
    if (mime === "image/png") {
        if (end < 33 || data.getUint32(0) !== 0x89504e47 || data.getUint32(4) !== 0x0d0a1a0a ||
            data.getUint32(8) !== 13 || data.getUint32(12) !== 0x49484452)
            return;
        return { width: data.getUint32(16), height: data.getUint32(20) };
    }
    if (mime !== "image/jpeg" || end < 4 || data.getUint16(0) !== 0xffd8)
        return;
    // Skip JPEG metadata using segment lengths, stopping at the first frame.
    let pos = 2;
    while (pos < end) {
        if (data.getUint8(pos++) !== 0xff)
            return;
        while (pos < end && data.getUint8(pos) === 0xff)
            pos++;
        if (pos + 3 > end)
            return;
        const marker = data.getUint8(pos++);
        if (marker === 0xda || marker === 0xd9)
            return;
        const length = data.getUint16(pos);
        if (length < 2 || pos + length > end)
            return;
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
            if (length < 8)
                return;
            return { width: data.getUint16(pos + 5), height: data.getUint16(pos + 3) };
        }
        pos += length;
    }
    return;
}
export function StoryLayers({ model }) {
    const { items, current, edit, change, select, paint } = model;
    const next = useRef(1);
    const [draft, write] = useState(""), [busy, wait] = useState(false), [error, fail] = useState("");
    async function add(label, file) {
        if (busy || !label.trim() || items.length >= limit)
            return;
        fail("");
        wait(true);
        try {
            let image;
            if (file) {
                if (!["image/png", "image/jpeg"].includes(file.type) || !file.size || file.size > 2 * 1024 * 1024) {
                    fail("Выберите PNG или JPEG до 2 МБ.");
                    return;
                }
                const size = stickerSize(new DataView(await file.arrayBuffer()), file.type);
                if (!size?.width || !size.height) {
                    fail("Проверьте формат файла. Нужен PNG или JPEG.");
                    return;
                }
                if (size.width > maxSide || size.height > maxSide) {
                    fail(stickerSizeError);
                    return;
                }
                const url = URL.createObjectURL(file);
                try {
                    image = new Image();
                    image.src = url;
                    await image.decode();
                    if (image.naturalWidth > maxSide || image.naturalHeight > maxSide) {
                        fail(stickerSizeError);
                        return;
                    }
                }
                finally {
                    URL.revokeObjectURL(url);
                }
            }
            const draw = paint ?? (await artModule()).paintLayers;
            const id = next.current++;
            const item = { id, label: label.trim(), image, x: 50, y: 35 + (items.length % 4) * 12,
                size: image ? 32 : stickers.includes(label) ? 20 : 9, color: "#ffffff", angle: 0 };
            change({ items: [...items, item], selected: id, paint: draw });
            if (!file && label === draft)
                write("");
        }
        catch {
            fail("Не удалось добавить слой. Проверьте файл и подключение.");
        }
        finally {
            wait(false);
        }
    }
    return h("details", { class: "story-layers", onToggle: e => { if (!e.currentTarget.open)
            select(null); } },
        h("summary", null,
            "\u0422\u0435\u043A\u0441\u0442 \u0438 \u0441\u0442\u0438\u043A\u0435\u0440\u044B",
            items.length ? ` · ${items.length}` : ""),
        h("fieldset", { disabled: busy },
            h("div", { class: "creator-line" },
                h("input", { "aria-label": "\u041D\u043E\u0432\u0430\u044F \u043D\u0430\u0434\u043F\u0438\u0441\u044C", placeholder: "\u0412\u0430\u0448\u0430 \u043D\u0430\u0434\u043F\u0438\u0441\u044C", value: draft, maxLength: 64, onInput: e => write(e.currentTarget.value), onKeyDown: e => { if (e.key === "Enter" && !e.isComposing) {
                        e.preventDefault();
                        void add(draft);
                    } } }),
                h("button", { type: "button", disabled: items.length >= limit || !draft.trim(), onClick: () => void add(draft) }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0442\u0435\u043A\u0441\u0442")),
            h("div", { class: "creator-line" }, stickers.map(emoji => h("button", { class: "layer-emoji", type: "button", key: emoji, "aria-label": "Стикер " + emoji, disabled: items.length >= limit, onClick: () => void add(emoji) }, emoji))),
            h("label", null,
                "\u0421\u0432\u043E\u0439 \u0441\u0442\u0438\u043A\u0435\u0440 \u00B7 PNG \u0438\u043B\u0438 JPEG \u0434\u043E 2 \u041C\u0411",
                h("input", { "aria-label": "\u0421\u0432\u043E\u0439 \u0441\u0442\u0438\u043A\u0435\u0440", type: "file", accept: "image/png,image/jpeg", disabled: items.length >= limit, onChange: e => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (file)
                        void add("Стикер " + next.current, file); } })),
            items.length >= limit && h("small", null,
                "\u041D\u0430 \u0444\u043E\u0442\u043E \u043C\u043E\u0436\u043D\u043E \u0440\u0430\u0437\u043C\u0435\u0441\u0442\u0438\u0442\u044C \u0434\u043E ",
                limit,
                " \u0441\u043B\u043E\u0451\u0432."),
            busy && h("small", { role: "status" }, "\u0413\u043E\u0442\u043E\u0432\u0438\u043C \u0441\u043B\u043E\u0439\u2026"),
            error && h("p", { role: "alert" }, error),
            items.length > 0 && h(MotionList, { as: "div", class: "creator-line" }, items.map(item => h("button", { type: "button", key: item.id, "aria-pressed": item === current, onClick: () => select(item === current ? null : item.id) }, item.label))),
            current && h("div", { class: "layer-tools" },
                h("small", null, "\u041F\u0435\u0440\u0435\u0442\u0430\u0449\u0438\u0442\u0435 \u0441\u043B\u043E\u0439 \u043D\u0430 \u0444\u043E\u0442\u043E \u0438\u043B\u0438 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u0442\u0435 \u043F\u043E\u043B\u0437\u0443\u043D\u043A\u0430\u043C\u0438. \u041D\u0430\u0436\u043C\u0438\u0442\u0435 \u043D\u0430 \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u044B\u0439 \u0441\u043B\u043E\u0439 \u0435\u0449\u0451 \u0440\u0430\u0437, \u0447\u0442\u043E\u0431\u044B \u0434\u0432\u0438\u0433\u0430\u0442\u044C \u043C\u0430\u0441\u043A\u0443."),
                !current.image && h("div", { class: "creator-line" },
                    h("input", { "aria-label": "\u0422\u0435\u043A\u0441\u0442 \u0441\u043B\u043E\u044F", maxLength: 64, value: current.label, onInput: e => edit({ label: e.currentTarget.value }) }),
                    h("input", { "aria-label": "\u0426\u0432\u0435\u0442 \u0442\u0435\u043A\u0441\u0442\u0430", type: "color", value: current.color, onInput: e => edit({ color: e.currentTarget.value }) })),
                h("div", { class: "layer-sliders" }, [["size", "Размер слоя", 3, 75], ["angle", "Поворот слоя", -180, 180], ["x", "Слой по горизонтали", 0, 100], ["y", "Слой по вертикали", 0, 100]]
                    .map(([key, title, min, max]) => h("label", { key: key },
                    title,
                    h("input", { type: "range", min: min, max: max, value: current[key], onInput: e => edit({ [key]: +e.currentTarget.value }) })))),
                h("div", { class: "creator-line" },
                    h("button", { type: "button", disabled: items.at(-1) === current, onClick: () => change({ items: [...items.filter(item => item !== current), current], paint, selected: current.id }) }, "\u041D\u0430 \u043F\u0435\u0440\u0435\u0434\u043D\u0438\u0439 \u043F\u043B\u0430\u043D"),
                    h("button", { type: "button", onClick: () => change({ items: items.filter(item => item !== current), paint, selected: null }) }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0441\u043B\u043E\u0439")))));
}

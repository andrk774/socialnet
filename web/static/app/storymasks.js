import { StoryLayers, useStoryLayers } from "./storylayers.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { parseMaskPreset } from "./storymaskformat.js";
import { photoAnchor, hasPhotoDetector } from "./mask-anchor.js";
import { drawMask, maskOffset } from "./mask-renderer.js";
import { MaskPicker } from "./mask-picker.js";
import { maskCatalog } from "./mask-art.js";
import { getMaskLook, setMaskLook, maskLookEvent } from "./mask-style.js";
export const storyMasks = [["none", "Без маски"], ...maskCatalog.map(([id, label]) => [id, label])];
export function StoryMaskEditor({ file, onReady }) {
    const layers = useStoryLayers(invalidate);
    const canvas = useRef(null), dragging = useRef(null);
    const [photo, setPhoto] = useState(null), [error, setError] = useState('');
    const [revision, setRevision] = useState(0), [loadingPreset, setLoadingPreset] = useState(false);
    useEffect(() => { const changed = () => { onReady(null); setRevision(n => n + 1); }; window.addEventListener(maskLookEvent, changed); return () => window.removeEventListener(maskLookEvent, changed); }, [onReady]);
    const presetRequest = useRef(0);
    useEffect(() => () => { presetRequest.current++; }, []);
    const [template, setTemplate] = useState('original'), [title, setTitle] = useState('');
    const [brightness, light] = useState(100), [saturation, color] = useState(100), [mirror, flip] = useState(false), [square, crop] = useState(false);
    const [mask, setMask] = useState('none'), [x, setX] = useState(50), [y, setY] = useState(35), [size, setSize] = useState(45), [angle, setAngle] = useState(0);
    useEffect(() => { let live = true; const url = URL.createObjectURL(file), img = new Image(); img.onload = () => { if (live)
        setPhoto(img); }; img.onerror = () => { if (live)
        setError('Не удалось открыть фото. Выберите JPEG, PNG или GIF.'); }; img.src = url; return () => { live = false; URL.revokeObjectURL(url); }; }, [file]);
    useEffect(() => {
        onReady(null);
        if (!photo || !canvas.current || loadingPreset)
            return;
        let live = true;
        const el = canvas.current, c = el.getContext('2d');
        if (!c) {
            setError('Редактор фото недоступен в этом браузере.');
            return;
        }
        const ratio = Math.min(1, 1600 / Math.max(photo.naturalWidth, photo.naturalHeight));
        el.width = Math.max(1, Math.round(photo.naturalWidth * ratio));
        el.height = Math.max(1, Math.round(photo.naturalHeight * ratio));
        if (square)
            el.width = el.height = Math.min(el.width, el.height);
        const sw = square ? Math.min(photo.naturalWidth, photo.naturalHeight) : photo.naturalWidth, sh = square ? sw : photo.naturalHeight;
        function paint(ctx, w, h) {
            if (!photo)
                return;
            ctx.save();
            ctx.filter = 'brightness(' + brightness + '%) saturate(' + saturation + '%)';
            if (mirror) {
                ctx.translate(w, 0);
                ctx.scale(-1, 1);
            }
            ctx.drawImage(photo, (photo.naturalWidth - sw) / 2, (photo.naturalHeight - sh) / 2, sw, sh, 0, 0, w, h);
            ctx.restore();
        }
        c.fillStyle = '#fff';
        c.fillRect(0, 0, el.width, el.height);
        paint(c, el.width, el.height);
        if (template !== 'original') {
            const w = el.width, h = el.height, unit = Math.min(w, h);
            const sunset = template === 'sunset', instant = template === 'print';
            const tint = c.createLinearGradient(0, 0, 0, h);
            tint.addColorStop(0, sunset ? '#f75f333f' : '#003b6540');
            tint.addColorStop(.48, '#00000000');
            tint.addColorStop(1, sunset ? '#521128e0' : '#091932e0');
            c.fillStyle = instant ? '#fff9ef' : tint;
            if (instant) {
                c.fillRect(0, 0, w, h);
                c.save();
                c.translate(unit * .035, unit * .035);
                paint(c, w - unit * .07, h - unit * .21);
                c.restore();
            }
            else
                c.fillRect(0, 0, w, h);
            c.fillStyle = instant ? '#172e4c' : '#fff';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.font = 'bold ' + Math.max(1, Math.round(unit * .058)) + 'px system-ui';
            c.fillText(title.trim() || (instant ? 'Мой день' : sunset ? 'Золотой час' : 'На связи'), w / 2, h - unit * .09, w * .88);
        }
        if (!layers.items.length && mask === 'none' && template === 'original' && !mirror && !square && brightness === 100 && saturation === 100) {
            onReady(file);
            return;
        }
        c.save();
        c.translate(el.width * x / 100, el.height * y / 100);
        c.rotate(angle * Math.PI / 180);
        const scale = el.width * size / 100;
        c.scale(scale, scale);
        drawMask(c, mask);
        c.restore();
        if (layers.items.length)
            layers.paint?.(c, layers.items);
        el.toBlob(blob => { if (!live)
            return; if (blob)
            onReady(new File([blob], 'story-mask.jpg', { type: 'image/jpeg' }));
        else
            setError('Не удалось подготовить фото. Попробуйте выбрать его заново.'); }, 'image/jpeg', .92);
        return () => { live = false; };
    }, [photo, mask, x, y, size, angle, file, revision, loadingPreset, template, title, brightness, saturation, mirror, square, layers.items]);
    function invalidate() { onReady(null); setRevision(v => v + 1); }
    function move(e) {
        const r = canvas.current.getBoundingClientRect();
        const limit = (value) => Math.max(0, Math.min(100, Math.round(value * 100)));
        const x = limit((e.clientX - r.left) / r.width), y = limit((e.clientY - r.top) / r.height);
        if (layers.current) {
            layers.edit({ x, y });
            return;
        }
        detachAnchor();
        invalidate();
        setX(x);
        setY(y);
    }
    function adjust(set, value) { detachAnchor(); invalidate(); set(Number(value)); }
    const [locating, locate] = useState(false), [hint, explain] = useState("");
    const detector = useRef(null);
    const anchor = useRef(null);
    useEffect(() => {
        locate(false);
        explain("");
        return () => { detector.current?.abort(); detector.current = null; };
    }, [photo, mirror, square, mask, template]);
    const aligned = useRef(false);
    function detachAnchor() {
        aligned.current = false;
        detector.current?.abort();
        detector.current = null;
        locate(false);
        explain("");
    }
    function align(photo, point, kind) {
        const w = photo.naturalWidth, h = photo.naturalHeight, sw = square ? Math.min(w, h) : w, sh = square ? sw : h;
        const offset = maskOffset(kind);
        const px = (point.x * w - Math.sin(point.angle) * offset * point.w * w - (w - sw) / 2) / sw;
        const py = (point.y * h + Math.cos(point.angle) * offset * point.w * w - (h - sh) / 2) / sh;
        const frame = template === "print", unit = Math.min(sw, sh);
        const sx = frame ? 0.035 * unit : 0, sy = frame ? 0.035 * unit : 0;
        const clamp = (n) => Math.max(0, Math.min(100, Math.round(n)));
        invalidate();
        setX(clamp(100 * (sx + (mirror ? 1 - px : px) * (sw - 2 * sx)) / sw));
        setY(clamp(100 * (sy + py * (sh - (frame ? 0.21 * unit : 0))) / sh));
        setSize(Math.max(15, clamp(100 * point.w * w / sw * (1 - 2 * sx / sw))));
        setAngle(Math.round((mirror ? -1 : 1) * point.angle * 180 / Math.PI));
    }
    function selectMask(id) {
        layers.select(null);
        if (aligned.current && photo && anchor.current?.image === photo && id !== "none")
            align(photo, anchor.current.point, id);
        else
            invalidate();
        setMask(id);
    }
    async function positionOnFace() {
        if (!photo || locating)
            return;
        const request = new AbortController();
        detector.current = request;
        locate(true);
        explain("");
        try {
            const point = anchor.current?.image === photo ? anchor.current.point : await photoAnchor(photo, request.signal);
            if (request.signal.aborted)
                return;
            if (!point) {
                explain("Лицо не найдено. Перетащите маску вручную.");
                return;
            }
            anchor.current = { image: photo, point };
            aligned.current = true;
            align(photo, point, mask);
            explain("Маска установлена. Положение можно поправить.");
        }
        catch {
            if (!request.signal.aborted)
                explain("Автоподбор недоступен. Перетащите маску вручную.");
        }
        finally {
            if (detector.current === request) {
                detector.current = null;
                locate(false);
            }
        }
    }
    function savePreset() {
        const preset = { format: 'socialnet.story-mask', version: 1, effects: mask === 'none' ? [] : [{ kind: mask, anchor: 'image', x, y, size, rotation: angle, look: getMaskLook() }] };
        const url = URL.createObjectURL(new Blob([JSON.stringify(preset, null, 2)], { type: 'application/json' })), a = document.createElement('a');
        a.href = url;
        a.download = 'socialnet-mask.json';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    async function loadPreset(file) { detachAnchor(); const request = ++presetRequest.current; onReady(null); setLoadingPreset(true); try {
        if (file.size > 16384)
            throw new Error("Файл настроек слишком большой (максимум 16 КБ).");
        const text = await file.text();
        if (request !== presetRequest.current)
            return;
        const preset = parseMaskPreset(text), e = preset.effects[0];
        invalidate();
        setMaskLook(e?.look ?? "volume");
        setMask(e?.kind ?? "none");
        setX(e?.x ?? 50);
        setY(e?.y ?? 35);
        setSize(e?.size ?? 45);
        setAngle(e?.rotation ?? 0);
        setError("");
    }
    catch (e) {
        if (request === presetRequest.current)
            setError(e instanceof Error ? e.message : "Не удалось открыть настройки маски.");
    }
    finally {
        if (request === presetRequest.current)
            setLoadingPreset(false);
    } }
    return h("section", { class: "story-mask-editor", "aria-label": "\u041C\u0430\u0441\u043A\u0438 \u0434\u043B\u044F \u0438\u0441\u0442\u043E\u0440\u0438\u0438" },
        h("div", { class: "story-mask-preview" },
            h("canvas", { ref: canvas, "aria-label": "\u041F\u0440\u0435\u0434\u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0444\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u0438 \u0441 \u043C\u0430\u0441\u043A\u043E\u0439", style: { touchAction: !layers.current && mask === 'none' ? 'auto' : 'none' }, onPointerDown: e => { if (!layers.current && mask === 'none')
                    return; dragging.current = e.pointerId; e.currentTarget.setPointerCapture(e.pointerId); move(e); }, onPointerMove: e => { if (dragging.current === e.pointerId)
                    move(e); }, onPointerUp: () => { dragging.current = null; }, onPointerCancel: () => { dragging.current = null; } }),
            !photo && !error && h("p", { role: "status" }, "\u041E\u0442\u043A\u0440\u044B\u0432\u0430\u0435\u043C \u0444\u043E\u0442\u043E\u2026")),
        h(StoryLayers, { model: layers }),
        h(MaskPicker, { value: mask, mode: "photo", select: selectMask }),
        mask !== 'none' && h(Fragment, null,
            h("p", { class: "hint" }, "\u041F\u0435\u0440\u0435\u0442\u0430\u0449\u0438\u0442\u0435 \u043C\u0430\u0441\u043A\u0443 \u043D\u0430 \u043B\u0438\u0446\u043E \u0438\u043B\u0438 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u0442\u0435 \u043F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u043F\u043E\u043B\u0437\u0443\u043D\u043A\u0430\u043C\u0438."),
            hasPhotoDetector() && h("button", { class: "mask-locate", type: "button", disabled: locating || !photo, onClick: () => void positionOnFace() }, locating ? "Ищем лицо…" : "На лицо · на этом устройстве"),
            hint && h("p", { role: "status" }, hint),
            h("div", { class: "story-mask-controls" },
                h("label", null,
                    "\u0420\u0430\u0437\u043C\u0435\u0440 \u043C\u0430\u0441\u043A\u0438",
                    h("input", { type: "range", min: "15", max: "100", value: size, onInput: e => adjust(setSize, e.currentTarget.value) })),
                h("label", null,
                    "\u041F\u043E\u0432\u043E\u0440\u043E\u0442 \u043C\u0430\u0441\u043A\u0438",
                    h("input", { type: "range", min: "-180", max: "180", value: angle, onInput: e => adjust(setAngle, e.currentTarget.value) })),
                h("label", null,
                    "\u041F\u043E \u0433\u043E\u0440\u0438\u0437\u043E\u043D\u0442\u0430\u043B\u0438",
                    h("input", { type: "range", min: "0", max: "100", value: x, onInput: e => adjust(setX, e.currentTarget.value) })),
                h("label", null,
                    "\u041F\u043E \u0432\u0435\u0440\u0442\u0438\u043A\u0430\u043B\u0438",
                    h("input", { type: "range", min: "0", max: "100", value: y, onInput: e => adjust(setY, e.currentTarget.value) }))),
            h("button", { type: "button", class: "ghost", onClick: () => { detachAnchor(); invalidate(); setX(50); setY(35); setSize(45); setAngle(0); } }, "\u0421\u0431\u0440\u043E\u0441\u0438\u0442\u044C \u043F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u0435"),
            h("p", { class: "hint" },
                "\u041C\u0430\u0441\u043A\u0430 \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F \u043D\u0430 \u0444\u043E\u0442\u043E.",
                file.type === 'image/gif' ? ' GIF будет опубликован как неподвижное изображение.' : '')),
        h("details", null,
            h("summary", null, "\u0421\u0432\u0435\u0442, \u0446\u0432\u0435\u0442 \u0438 \u043A\u0430\u0434\u0440\u0438\u0440\u043E\u0432\u0430\u043D\u0438\u0435"),
            h("div", { class: "story-mask-controls" },
                photo && canvas.current && "filter" in (canvas.current.getContext("2d") ?? {}) && h(Fragment, null,
                    h("label", null,
                        "\u042F\u0440\u043A\u043E\u0441\u0442\u044C \u00B7 ",
                        brightness,
                        "%",
                        h("input", { type: "range", min: "50", max: "160", value: brightness, onInput: e => adjust(light, e.currentTarget.value) })),
                    h("label", null,
                        "\u041D\u0430\u0441\u044B\u0449\u0435\u043D\u043D\u043E\u0441\u0442\u044C \u00B7 ",
                        saturation,
                        "%",
                        h("input", { type: "range", min: "0", max: "200", value: saturation, onInput: e => adjust(color, e.currentTarget.value) }))),
                h("label", null,
                    h("input", { type: "checkbox", checked: square, onChange: () => { invalidate(); crop(!square); } }),
                    " \u041A\u0432\u0430\u0434\u0440\u0430\u0442 \u043F\u043E \u0446\u0435\u043D\u0442\u0440\u0443"),
                h("label", null,
                    h("input", { type: "checkbox", checked: mirror, onChange: () => { invalidate(); flip(!mirror); } }),
                    " \u041E\u0442\u0440\u0430\u0437\u0438\u0442\u044C \u043F\u043E \u0433\u043E\u0440\u0438\u0437\u043E\u043D\u0442\u0430\u043B\u0438"),
                h("button", { type: "button", class: "ghost", onClick: () => { invalidate(); light(100); color(100); flip(false); crop(false); } }, "\u0421\u0431\u0440\u043E\u0441\u0438\u0442\u044C \u043A\u043E\u0440\u0440\u0435\u043A\u0446\u0438\u044E"))),
        h("h3", null, "\u0428\u0430\u0431\u043B\u043E\u043D\u044B"),
        h("div", { class: "story-template-options", style: { display: "flex", flexWrap: "wrap", gap: "6px" } }, [["original", "Оригинал"], ["print", "Фотокарточка"], ["sunset", "Закат"], ["night", "Ночь"]].map(([id, label]) => h("button", { type: "button", "aria-pressed": template === id, onClick: () => { invalidate(); setTemplate(id); } }, label))),
        template !== "original" && h("label", null,
            "\u0422\u0435\u043A\u0441\u0442 \u043D\u0430 \u0444\u043E\u0442\u043E",
            h("input", { type: "text", maxLength: 64, value: title, onInput: e => { invalidate(); setTitle(e.currentTarget.value); } }),
            file.type === "image/gif" && h("small", null, "\u0428\u0430\u0431\u043B\u043E\u043D \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0435\u0442 \u043E\u0434\u0438\u043D \u043A\u0430\u0434\u0440 GIF.")),
        h("details", { class: "story-mask-presets" },
            h("summary", null, "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u043C\u0430\u0441\u043A\u0438"),
            h("p", { class: "hint" }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0435 \u043F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u043C\u0430\u0441\u043A\u0438 \u0438 \u043F\u0440\u0438\u043C\u0435\u043D\u0438\u0442\u0435 \u0435\u0433\u043E \u043A \u0434\u0440\u0443\u0433\u043E\u0439 \u0444\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u0438. \u0424\u043E\u0442\u043E \u0432 \u0444\u0430\u0439\u043B \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043A \u043D\u0435 \u0432\u0445\u043E\u0434\u0438\u0442."),
            h("button", { type: "button", class: "ghost", onClick: savePreset }, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u043C\u0430\u0441\u043A\u0438"),
            h("label", null,
                "\u0417\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u043C\u0430\u0441\u043A\u0438",
                h("input", { type: "file", accept: "application/json,.json", onChange: e => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (f)
                        void loadPreset(f); } }))),
        error && h("p", { role: "alert" }, error));
}

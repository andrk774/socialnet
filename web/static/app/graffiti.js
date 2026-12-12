import { tr, useLocale } from "./i18n.js";
import { h } from "../vendor/preact/index.js";
import { useRef, useState } from "../vendor/preact/hooks.js";
import { Icon } from "./shellparts.js";
const SIZE = 640, HISTORY = 16;
export function drawingFile(canvas) {
    return new Promise((resolve, reject) => canvas.toBlob(blob => blob
        ? resolve(new File([blob], "drawing.png", { type: "image/png" }))
        : reject(new Error(tr("Не удалось сохранить рисунок. Попробуйте ещё раз."))), "image/png"));
}
export function Graffiti({ canvasRef, disabled, changed }) {
    useLocale();
    const [color, setColor] = useState("#2878df"), [width, setWidth] = useState(10), [eraser, setEraser] = useState(false);
    const [history, setHistory] = useState({ undo: 0, redo: 0 }), [hasInk, setHasInk] = useState(false);
    const undo = useRef([]), redo = useRef([]);
    const stroke = useRef(null);
    const context = () => canvasRef.current?.getContext("2d", { willReadFrequently: true });
    function notify() {
        const ctx = context();
        if (!ctx)
            return;
        const pixels = ctx.getImageData(0, 0, SIZE, SIZE).data;
        let ink = false;
        for (let i = 3; i < pixels.length; i += 4) {
            if (pixels[i]) {
                ink = true;
                break;
            }
        }
        setHasInk(ink);
        setHistory({ undo: undo.current.length, redo: redo.current.length });
        changed(ink);
    }
    function remember(snapshot) { undo.current.push(snapshot); if (undo.current.length > HISTORY)
        undo.current.shift(); redo.current = []; }
    function point(e) {
        const rect = canvasRef.current.getBoundingClientRect();
        return { x: (e.clientX - rect.left) * SIZE / rect.width, y: (e.clientY - rect.top) * SIZE / rect.height };
    }
    function paint(from, to) {
        const ctx = context();
        if (!ctx)
            return;
        ctx.globalCompositeOperation = eraser ? "destination-out" : "source-over";
        ctx.lineWidth = width;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        if (from.x === to.x && from.y === to.y) {
            ctx.beginPath();
            ctx.arc(to.x, to.y, width / 2, 0, Math.PI * 2);
            ctx.fill();
        }
        else {
            ctx.beginPath();
            ctx.moveTo(from.x, from.y);
            ctx.lineTo(to.x, to.y);
            ctx.stroke();
        }
    }
    function finish() {
        const current = stroke.current;
        if (!current)
            return;
        stroke.current = null;
        remember(current.before);
        notify();
        if (canvasRef.current?.hasPointerCapture(current.id))
            canvasRef.current.releasePointerCapture(current.id);
    }
    function restore(back) {
        const ctx = context(), from = back ? undo.current : redo.current, to = back ? redo.current : undo.current;
        if (disabled || stroke.current || !ctx || !from.length)
            return;
        to.push(ctx.getImageData(0, 0, SIZE, SIZE));
        ctx.putImageData(from.pop(), 0, 0);
        notify();
    }
    return h("div", { class: "graffiti-editor" },
        h("div", { class: "graffiti-tools", role: "group", "aria-label": tr("Инструменты рисования") },
            h("button", { type: "button", disabled: disabled, "aria-pressed": !eraser, onClick: () => setEraser(false) },
                h(Icon, { name: "edit" }),
                tr("Кисть")),
            h("button", { type: "button", disabled: disabled, "aria-pressed": eraser, onClick: () => setEraser(true) }, tr("Ластик")),
            h("label", { class: "graffiti-color" },
                tr("Цвет"),
                h("input", { type: "color", value: color, disabled: disabled, onInput: e => { setColor(e.currentTarget.value); setEraser(false); } })),
            h("label", { class: "graffiti-width" },
                tr("Толщина"),
                " ",
                h("output", null, width),
                h("input", { type: "range", min: "2", max: "48", value: width, disabled: disabled, onInput: e => setWidth(Number(e.currentTarget.value)) }))),
        h("div", { class: "graffiti-surface" },
            h("canvas", { ref: canvasRef, width: SIZE, height: SIZE, tabIndex: disabled ? -1 : 0, "aria-label": tr("Холст для рисунка"), "aria-describedby": "graffiti-help", "aria-disabled": disabled, onKeyDown: e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
                    e.preventDefault();
                    restore(!e.shiftKey);
                } }, onPointerDown: e => { if (disabled || stroke.current || e.button !== 0)
                    return; const ctx = context(); if (!ctx)
                    return; e.preventDefault(); e.currentTarget.focus({ preventScroll: true }); const p = point(e); stroke.current = { id: e.pointerId, before: ctx.getImageData(0, 0, SIZE, SIZE), point: p }; e.currentTarget.setPointerCapture(e.pointerId); paint(p, p); }, onPointerMove: e => { if (disabled || stroke.current?.id !== e.pointerId)
                    return; e.preventDefault(); const p = point(e); paint(stroke.current.point, p); stroke.current.point = p; }, onPointerUp: e => { if (stroke.current?.id === e.pointerId)
                    finish(); }, onPointerCancel: finish, onLostPointerCapture: finish },
                " ",
                tr("Можно загрузить картинку вместо рисования."),
                " "),
            !hasInk && !history.undo && h("span", { class: "graffiti-hint", "aria-hidden": "true" },
                h(Icon, { name: "edit" }),
                tr("Нарисуйте свою идею"))),
        h("div", { class: "graffiti-actions" },
            h("button", { type: "button", disabled: disabled || !history.undo, onClick: () => restore(true) }, tr("Отменить штрих")),
            h("button", { type: "button", disabled: disabled || !history.redo, onClick: () => restore(false) }, tr("Повторить штрих")),
            h("button", { type: "button", disabled: disabled || !hasInk, onClick: () => { const ctx = context(); if (!ctx)
                    return; remember(ctx.getImageData(0, 0, SIZE, SIZE)); ctx.clearRect(0, 0, SIZE, SIZE); notify(); } },
                h(Icon, { name: "trash" }),
                tr("Очистить"))),
        h("p", { id: "graffiti-help", class: "muted" }, tr("Рисуйте мышью, пальцем или пером. Можно отменить последние 16 действий, включая очистку. Рисунок хранится до закрытия окна.")));
}

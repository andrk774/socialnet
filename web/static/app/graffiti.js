import { h } from "../vendor/preact/index.js";
import { useRef, useState } from "../vendor/preact/hooks.js";
import { Icon } from "./shellparts.js";
const SIZE = 640, HISTORY = 16;
export function drawingFile(canvas) {
    return new Promise((resolve, reject) => canvas.toBlob(blob => blob
        ? resolve(new File([blob], "drawing.png", { type: "image/png" }))
        : reject(new Error("Не удалось сохранить рисунок. Попробуйте ещё раз.")), "image/png"));
}
export function Graffiti({ canvasRef, disabled, changed }) {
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
        h("div", { class: "graffiti-tools", role: "group", "aria-label": "\u0418\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442\u044B \u0440\u0438\u0441\u043E\u0432\u0430\u043D\u0438\u044F" },
            h("button", { type: "button", disabled: disabled, "aria-pressed": !eraser, onClick: () => setEraser(false) },
                h(Icon, { name: "edit" }),
                "\u041A\u0438\u0441\u0442\u044C"),
            h("button", { type: "button", disabled: disabled, "aria-pressed": eraser, onClick: () => setEraser(true) }, "\u041B\u0430\u0441\u0442\u0438\u043A"),
            h("label", { class: "graffiti-color" },
                "\u0426\u0432\u0435\u0442",
                h("input", { type: "color", value: color, disabled: disabled, onInput: e => { setColor(e.currentTarget.value); setEraser(false); } })),
            h("label", { class: "graffiti-width" },
                "\u0422\u043E\u043B\u0449\u0438\u043D\u0430 ",
                h("output", null, width),
                h("input", { type: "range", min: "2", max: "48", value: width, disabled: disabled, onInput: e => setWidth(Number(e.currentTarget.value)) }))),
        h("div", { class: "graffiti-surface" },
            h("canvas", { ref: canvasRef, width: SIZE, height: SIZE, tabIndex: disabled ? -1 : 0, "aria-label": "\u0425\u043E\u043B\u0441\u0442 \u0434\u043B\u044F \u0440\u0438\u0441\u0443\u043D\u043A\u0430", "aria-describedby": "graffiti-help", "aria-disabled": disabled, onKeyDown: e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
                    e.preventDefault();
                    restore(!e.shiftKey);
                } }, onPointerDown: e => { if (disabled || stroke.current || e.button !== 0)
                    return; const ctx = context(); if (!ctx)
                    return; e.preventDefault(); e.currentTarget.focus({ preventScroll: true }); const p = point(e); stroke.current = { id: e.pointerId, before: ctx.getImageData(0, 0, SIZE, SIZE), point: p }; e.currentTarget.setPointerCapture(e.pointerId); paint(p, p); }, onPointerMove: e => { if (disabled || stroke.current?.id !== e.pointerId)
                    return; e.preventDefault(); const p = point(e); paint(stroke.current.point, p); stroke.current.point = p; }, onPointerUp: e => { if (stroke.current?.id === e.pointerId)
                    finish(); }, onPointerCancel: finish, onLostPointerCapture: finish }, "\u041C\u043E\u0436\u043D\u043E \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u043A\u0430\u0440\u0442\u0438\u043D\u043A\u0443 \u0432\u043C\u0435\u0441\u0442\u043E \u0440\u0438\u0441\u043E\u0432\u0430\u043D\u0438\u044F."),
            !hasInk && !history.undo && h("span", { class: "graffiti-hint", "aria-hidden": "true" },
                h(Icon, { name: "edit" }),
                "\u041D\u0430\u0440\u0438\u0441\u0443\u0439\u0442\u0435 \u0441\u0432\u043E\u044E \u0438\u0434\u0435\u044E")),
        h("div", { class: "graffiti-actions" },
            h("button", { type: "button", disabled: disabled || !history.undo, onClick: () => restore(true) }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u0448\u0442\u0440\u0438\u0445"),
            h("button", { type: "button", disabled: disabled || !history.redo, onClick: () => restore(false) }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u0448\u0442\u0440\u0438\u0445"),
            h("button", { type: "button", disabled: disabled || !hasInk, onClick: () => { const ctx = context(); if (!ctx)
                    return; remember(ctx.getImageData(0, 0, SIZE, SIZE)); ctx.clearRect(0, 0, SIZE, SIZE); notify(); } },
                h(Icon, { name: "trash" }),
                "\u041E\u0447\u0438\u0441\u0442\u0438\u0442\u044C")),
        h("p", { id: "graffiti-help", class: "muted" }, "\u0420\u0438\u0441\u0443\u0439\u0442\u0435 \u043C\u044B\u0448\u044C\u044E, \u043F\u0430\u043B\u044C\u0446\u0435\u043C \u0438\u043B\u0438 \u043F\u0435\u0440\u043E\u043C. \u041C\u043E\u0436\u043D\u043E \u043E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 16 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0439, \u0432\u043A\u043B\u044E\u0447\u0430\u044F \u043E\u0447\u0438\u0441\u0442\u043A\u0443. \u0420\u0438\u0441\u0443\u043D\u043E\u043A \u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F \u0434\u043E \u0437\u0430\u043A\u0440\u044B\u0442\u0438\u044F \u043E\u043A\u043D\u0430."));
}

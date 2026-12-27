import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
export function Artwork({ url, title }) {
    const [failed, setFailed] = useState(false);
    useEffect(() => setFailed(false), [url]);
    return url && !failed
        ? h("img", { key: url, src: url, draggable: false, alt: "Обложка: " + title, onError: () => setFailed(true) })
        : h("span", { class: "deck-art-placeholder", "aria-label": "\u041D\u0435\u0442 \u043E\u0431\u043B\u043E\u0436\u043A\u0438" }, "\u266B");
}
export function CoverCarousel({ queue, position, choose, children }) {
    const [zoom, setZoom] = useState(false);
    const drag = useRef(null);
    const suppressClick = useRef(false);
    const viewport = useRef(null);
    useEffect(() => {
        setZoom(false);
        drag.current = null;
        viewport.current?.style.removeProperty("--drag");
        viewport.current?.removeAttribute("data-dragging");
    }, [position, queue[position]?.id]);
    function step(delta) {
        const index = position + delta;
        if (!zoom && queue[index])
            choose(index);
    }
    function release() {
        drag.current = null;
        viewport.current?.style.removeProperty("--drag");
        viewport.current?.removeAttribute("data-dragging");
    }
    return h("div", { ref: viewport, class: "cover-carousel", role: "group", "aria-label": "\u041E\u0431\u043B\u043E\u0436\u043A\u0438 \u0442\u0440\u0435\u043A\u043E\u0432", "data-zoom": zoom ? "true" : "false", "data-single": queue.length === 1 ? "true" : "false", onKeyDown: e => {
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                step(e.key === "ArrowRight" ? 1 : -1);
            }
            else if (zoom && e.key === "Escape") {
                e.preventDefault();
                setZoom(false);
            }
        }, onClickCapture: e => {
            if (suppressClick.current && e.detail) {
                e.preventDefault();
                e.stopPropagation();
            }
            suppressClick.current = false;
        }, onPointerDown: e => {
            if (!e.isPrimary || e.button !== 0)
                return;
            suppressClick.current = false;
            if (!zoom && queue.length > 1)
                drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, index: position, moving: false };
        }, onPointerMove: e => {
            const d = drag.current;
            if (!d || e.pointerId !== d.id)
                return;
            const dx = e.clientX - d.x, dy = e.clientY - d.y;
            if (!d.moving) {
                if (Math.max(Math.abs(dx), Math.abs(dy)) < 7)
                    return;
                if (Math.abs(dx) <= Math.abs(dy)) {
                    release();
                    return;
                }
                d.moving = true;
                suppressClick.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                e.currentTarget.setAttribute("data-dragging", "true");
            }
            const bound = e.currentTarget.clientWidth * .65;
            const offset = queue[position + (dx > 0 ? -1 : 1)] ? dx : dx * .14;
            e.currentTarget.style.setProperty("--drag", Math.max(-bound, Math.min(bound, offset)) + "px");
        }, onPointerCancel: e => { if (drag.current?.id === e.pointerId)
            release(); }, onLostPointerCapture: e => {
            // Touch starts with implicit capture on the image. Its loss bubbles here
            // when this viewport takes over the horizontal gesture.
            if (e.target === e.currentTarget && drag.current?.id === e.pointerId)
                release();
        }, onPointerUp: e => {
            const d = drag.current;
            if (!d || e.pointerId !== d.id)
                return;
            release();
            const dx = e.clientX - d.x;
            if (d.moving && d.index === position && Math.abs(dx) > Math.min(68, e.currentTarget.clientWidth * .14))
                step(dx < 0 ? 1 : -1);
        } }, [-1, 0, 1].map(delta => {
        const index = position + delta, track = queue[index];
        if (!track || (zoom && delta !== 0))
            return null;
        return h("div", { key: track.id + "-" + index, class: "cc-slot " + (delta < 0 ? "cc-prev" : delta > 0 ? "cc-next" : "cc-current") }, delta === 0 ? h(Fragment, null,
            children,
            h("button", { type: "button", class: "cc-zoom", "aria-label": zoom ? "Уменьшить обложку" : "Увеличить обложку", onClick: () => setZoom(!zoom) },
                h("svg", { "aria-hidden": "true", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2.4", "stroke-linecap": "round", "stroke-linejoin": "round" },
                    h("path", { d: zoom ? "M3 14h7v7M21 10h-7V3M3 21l7-7M14 10l7-7" : "M4 13v7h7M20 11V4h-7M4 20 20 4" })))) : h(Fragment, null,
            h("div", { class: "cc-art", "aria-hidden": "true" },
                h(Artwork, { url: track.cover_thumb_url || track.cover_url || track.cover_large_url, title: track.title })),
            h("button", { type: "button", class: "cc-play", onClick: () => choose(index), "aria-label": (delta < 0 ? "Предыдущая обложка, включить " : "Следующая обложка, включить ") + track.title })));
    }));
}

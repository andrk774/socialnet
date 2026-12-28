import { Fragment, h } from "../vendor/preact/index.js";
import { useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { activeAnimations } from "./api.js";
import { useMe } from "./session.js";
function useMotion() {
    const me = useMe();
    const style = activeAnimations(me).carousel ?? "slide";
    const [, refresh] = useState(0);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    useLayoutEffect(() => {
        const update = () => refresh(n => n + 1);
        reduced.addEventListener("change", update);
        window.addEventListener("mango:motion-change", update);
        return () => {
            reduced.removeEventListener("change", update);
            window.removeEventListener("mango:motion-change", update);
        };
    }, []);
    const preferences = window.mangoMotion;
    const enabled = (key) => style !== "off" && !reduced.matches &&
        preferences?.level !== "off" && preferences?.enabled?.(key) !== false;
    return { owner: me?.id, style, enabled, soft: preferences?.level === "soft" };
}
// Keep native vertical scrolling, pinch zoom and button taps. Capture only after
// establishing a horizontal drag. A swipe never opens a photo as a side effect.
function swipe(host, follow, step) {
    const controller = new AbortController();
    const { signal } = controller;
    let start;
    let dragging = false, suppressUntil = 0;
    const reset = () => {
        start = undefined;
        dragging = false;
        delete host.dataset.dragging;
        host.style.removeProperty("--sn-drag");
    };
    host.addEventListener("pointerdown", e => {
        suppressUntil = 0;
        if (!e.isPrimary || e.button !== 0 || (window.visualViewport?.scale ?? 1) > 1)
            return reset();
        if (e.target.closest("a,button:not(.sn-frame)"))
            return;
        start = { id: e.pointerId, x: e.clientX, y: e.clientY, width: host.clientWidth };
    }, { signal });
    host.addEventListener("pointermove", e => {
        if (!start || start.id !== e.pointerId)
            return;
        const dx = e.clientX - start.x, dy = e.clientY - start.y;
        if (!dragging) {
            if (Math.hypot(dx, dy) < 7)
                return;
            if (Math.abs(dx) < 1.35 * Math.abs(dy))
                return reset();
            dragging = true;
            host.setPointerCapture(e.pointerId);
            host.dataset.dragging = "";
        }
        if (follow)
            host.style.setProperty("--sn-drag", String(Math.min(.65, Math.max(-.65, dx / start.width))));
    }, { signal });
    host.addEventListener("pointerup", e => {
        if (!start || start.id !== e.pointerId)
            return;
        const dx = e.clientX - start.x, dy = e.clientY - start.y;
        const turn = Math.abs(dx) >= Math.min(60, start.width * .14) && Math.abs(dx) > 1.35 * Math.abs(dy);
        if (dragging || turn)
            suppressUntil = performance.now() + 450;
        reset();
        if (turn && (window.visualViewport?.scale ?? 1) <= 1)
            step(dx < 0 ? 1 : -1);
    }, { signal });
    host.addEventListener("click", e => {
        if (e.detail && performance.now() < suppressUntil) {
            e.preventDefault();
            e.stopPropagation();
        }
    }, { signal, capture: true });
    host.addEventListener("pointercancel", reset, { signal });
    host.addEventListener("lostpointercapture", e => { if (e.target === host)
        reset(); }, { signal });
    return () => { controller.abort(); reset(); };
}
export function PhotoRibbon({ items, open }) {
    const [current, select] = useState(0);
    const { owner, enabled, soft } = useMotion();
    const key = "sn-photo-layout-" + owner;
    const [stack, setStack] = useState(() => {
        try {
            return !!owner && localStorage.getItem(key) === "stack";
        }
        catch {
            return false;
        }
    });
    function chooseStack(value) {
        setStack(value);
        try {
            if (owner)
                localStorage.setItem(key, value ? "stack" : "carousel");
        }
        catch { /* Current view only. */ }
    }
    const stage = useRef(null);
    const count = items.length;
    const index = Math.min(current, count - 1);
    const animate = enabled(stack ? "stack" : "carousel");
    const step = (delta) => {
        const front = stage.current?.querySelector(".sn-front");
        if (stack && animate && !soft && front) {
            // The same keyed card slips underneath its two neighbours.
            front.animate([{ transform: getComputedStyle(front).transform },
                { transform: `translate3d(${delta > 0 ? -68 : 68}%,1%,12px) rotate(${-delta * 11}deg)`, offset: .42 },
                { transform: `translate3d(${delta > 0 ? -46 : 46}%,0,-65px) rotate(${-delta * 9}deg)`, offset: .55 },
                { transform: `translate3d(${delta > 0 ? -13 : 13}%,0,-65px) rotate(${-delta * 6}deg)` }], { duration: 420, easing: "cubic-bezier(.22,.58,.26,1)" });
        }
        const keepFocus = stage.current?.contains(document.activeElement);
        select((index + count + delta) % count);
        if (keepFocus)
            requestAnimationFrame(() => stage.current?.querySelector(".sn-front")?.focus({ preventScroll: true }));
    };
    const move = useRef(step);
    move.current = step;
    useLayoutEffect(() => swipe(stage.current, animate && !soft, n => move.current(n)), [animate, soft, stack]);
    const en = document.documentElement.lang.startsWith("en");
    const title = en ? "Photos" : "Фотографии";
    const modes = en ? ["3D carousel", "Stack"] : ["3D-карусель", "Стопка"];
    const date = new Date(items[index].created_at);
    const offsets = !stack && count >= 5 ? [-2, -1, 0, 1, 2] : [-1, 0, 1];
    return h("section", { class: "sn-photo-strip", "data-view": stack ? "stack" : "carousel", "data-animate": !animate ? "off" : soft ? "soft" : "full", "aria-label": title, onKeyDown: e => {
            if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)
                return;
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                step(e.key === "ArrowRight" ? 1 : -1);
            }
        } },
        h("div", { class: "sn-strip-switch", role: "group", "aria-label": en ? "Photo layout" : "Вид фотографий" }, modes.map((name, n) => h("button", { type: "button", "aria-pressed": stack === !!n, onClick: () => chooseStack(!!n) },
            h("svg", { width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.7", "stroke-linejoin": "round", "aria-hidden": "true" },
                h("path", { d: n ? "M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4" : "M7 5h10v14H7zM4 7l-3 1v8l3 1M20 7l3 1v8l-3 1" })),
            name))),
        h("div", { class: "sn-strip-stage", ref: stage }, offsets.map(offset => {
            const item = items[(index + offset + count) % count];
            return h("button", { key: item.id, type: "button", "data-offset": offset, class: "sn-frame" + (offset ? "" : " sn-front"), "aria-label": offset ? (en ? "Photo " : "Фото ") + ((index + offset + count) % count + 1) : en ? "Open photo" : "Открыть фотографию", onClick: () => offset ? step(offset) : open(item.id) },
                h("img", { draggable: false, src: item.thumb_url || item.url, alt: "", decoding: "async" }));
        })),
        h("div", { class: "sn-strip-controls" },
            h("button", { type: "button", "aria-label": en ? "Previous photo" : "Предыдущее фото", onClick: () => step(-1) }, "\u2039"),
            h("span", { "aria-live": "polite", "aria-atomic": "true" },
                Number.isFinite(+date) && date.toLocaleDateString(en ? "en" : "ru", { day: "numeric", month: "long", year: "numeric" }),
                " ",
                h("b", null,
                    index + 1,
                    " / ",
                    count)),
            h("button", { type: "button", "aria-label": en ? "Next photo" : "Следующее фото", onClick: () => step(1) }, "\u203A")));
}
export function GalleryImage({ photos, index, label, zoom, failed, step }) {
    const { style, enabled, soft } = useMotion();
    const center = useRef(null);
    const last = useRef(index);
    const move = useRef(step);
    move.current = step;
    const count = photos.length;
    const interactive = !!step && !zoom && count > 1;
    const flow = style === "coverflow" && count >= 3 && !zoom;
    const parallax = interactive && enabled("parallax") && !soft && style !== "fade";
    const animate = enabled("carousel") && !zoom;
    useLayoutEffect(() => {
        const host = center.current.parentElement;
        if (interactive)
            return swipe(host, parallax, n => move.current?.(n));
        return undefined;
    }, [interactive, parallax]);
    useLayoutEffect(() => {
        const previous = last.current;
        last.current = index;
        const image = center.current;
        if (!animate || previous === index || !image.animate)
            return;
        const sign = (index - previous + count) % count <= count / 2 ? 1 : -1;
        const from = soft || style === "fade" ? "none" : flow
            ? `perspective(900px) translate3d(${sign * 50}%,0,-110px) rotateY(${-sign * 42}deg)`
            : `translateX(${sign * 24}%)`;
        const animation = image.animate([{ transform: from, opacity: .35 }, { transform: "none", opacity: 1 }], { duration: soft ? 155 : flow ? 390 : 280, easing: "cubic-bezier(.18,.76,.21,1)" });
        return () => animation.cancel();
    }, [index, animate, style, soft, count, flow]);
    return h(Fragment, null,
        h("img", { key: photos[index].url, ref: center, class: flow ? "sn-gallery-center" : "", "data-carousel": style, src: photos[index].url, alt: label, draggable: false, "data-swipe": String(interactive), onError: failed }),
        (flow || parallax) && [-1, 1].map(offset => {
            const side = photos[(index + offset + count) % count];
            return h("span", { key: offset, "aria-hidden": "true", class: `${flow ? "sn-gallery-side" : "sn-gallery-peek"} ${offset < 0 ? "before" : "after"}` },
                h("img", { src: side.thumb_url || side.url, alt: "", draggable: false, decoding: "async" }));
        }));
}
// The tab bar uses equal-width grid tracks. A relative position also survives
// orientation changes and networks with some tabs hidden.
export function dockPosition(bar) {
    if (!bar)
        return;
    const selected = bar.querySelector(".tab.active") || bar.querySelector(".tab[aria-current=page]");
    if (!selected) {
        bar.style.removeProperty("--sn-tab-x");
        return;
    }
    const index = Array.from(bar.children).indexOf(selected);
    bar.style.setProperty("--sn-tab-x", (100 * (index + .5) / bar.children.length) + "%");
}
export function LikeBurst() {
    return h("g", { class: "sn-like-burst", stroke: "none" }, Array.from({ length: 10 }, (_, i) => h("g", { transform: `rotate(${i * 36 + 7} 12 12)` },
        h("circle", { cx: "12", cy: "12", r: i % 2 ? 1.35 : 1.85, fill: ["#ff5174", "#ffb347", "#fb759b"][i % 3] }))));
}

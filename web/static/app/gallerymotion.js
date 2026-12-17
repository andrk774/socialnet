import { activeAnimations } from "./api.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useRef } from "../vendor/preact/hooks.js";
import { useMe } from "./session.js";
export function enterPhoto(element, style, direction) {
    if (!element.animate || style === "off" || matchMedia("(prefers-reduced-motion: reduce)").matches)
        return;
    const from = style === "coverflow"
        ? `perspective(750px) translateX(${direction * 36}%) rotateY(${direction * -49}deg) scale(.77)`
        : style === "slide" ? `translateX(${direction * 23}%)` : "none";
    element.animate([{ transform: from, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: style === "coverflow" ? 440 : 280, easing: "cubic-bezier(.18,.76,.21,1)" });
}
export function GalleryImage({ photos, index, label, zoom, failed, step }) {
    const last = useRef(index);
    const origin = useRef(null);
    function begin(e) {
        const p = e.touches[0];
        origin.current = !zoom && step && photos.length > 1 && e.touches.length === 1 ? { x: p.clientX, y: p.clientY } : null;
    }
    function end(e) {
        const start = origin.current;
        origin.current = null;
        if (!start || zoom || e.touches.length || !e.changedTouches.length)
            return;
        const dx = e.changedTouches[0].clientX - start.x, dy = e.changedTouches[0].clientY - start.y;
        if (Math.abs(dx) > 48 && Math.abs(dx) > 1.6 * Math.abs(dy))
            step?.(dx < 0 ? 1 : -1);
    }
    const style = activeAnimations(useMe()).carousel ?? "slide";
    const count = photos.length;
    const sides = style === "coverflow" && count >= 3 && !zoom;
    function show(img) {
        const before = last.current;
        last.current = index;
        if (before === index || zoom)
            return;
        const forward = (index - before + count) % count <= count / 2;
        enterPhoto(img, style, forward ? 1 : -1);
    }
    return h(Fragment, null,
        h("img", { key: photos[index].url, class: sides ? "sn-gallery-center" : "", "data-carousel": style, src: photos[index].url, alt: label, onTouchStart: begin, onTouchEnd: end, onTouchCancel: () => { origin.current = null; }, "data-swipe": !!step && !zoom && count > 1 ? "true" : "false", onError: failed, onLoad: e => show(e.currentTarget) }),
        sides && [-1, 1].map(step => {
            const side = photos[(index + step + count) % count];
            return h("span", { key: step, "aria-hidden": "true", class: `sn-gallery-side ${step < 0 ? "before" : "after"}` },
                h("img", { src: side.thumb_url || side.url, alt: "", decoding: "async" }));
        }));
}
export function animateCart(source, target, style) {
    if (style === "off" || !source.isConnected || !source.animate || matchMedia("(prefers-reduced-motion: reduce)").matches)
        return;
    const pulse = [{ transform: "scale(1)" }, { transform: "scale(.91)", offset: .22 },
        { transform: "scale(1.075)", offset: .58, boxShadow: "0 0 20px #00c7d499" }, { transform: "scale(1)" }];
    const to = target?.getBoundingClientRect();
    const demo = !!source.closest(".motion-demo");
    const visible = demo || (to && to.top > 36 && to.bottom < innerHeight && to.left >= 0 && to.right <= innerWidth);
    if (style === "pulse" || !to || !target) {
        source.animate(pulse, { duration: 485, easing: "ease-out" });
        return;
    }
    const from = source.getBoundingClientRect();
    const x = from.left + from.width / 2, y = from.top + from.height / 2;
    const dx = (visible ? to.left + to.width / 2 : Math.min(innerWidth - 28, x + 70)) - x;
    const dy = (visible ? to.top + to.height / 2 : Math.max(30, y - 138)) - y;
    const token = document.createElement("span");
    token.className = "sn-cart-token";
    token.setAttribute("aria-hidden", "true");
    token.style.left = x - 17 + "px";
    token.style.top = y - 17 + "px";
    const symbol = target.querySelector("svg");
    if (symbol)
        token.append(symbol.cloneNode(true));
    else
        token.textContent = "+1";
    document.body.append(token);
    const flight = token.animate([
        { transform: "scale(.52)", opacity: 0 },
        { transform: `translate(${dx * .32}px,${dy * .48 - (demo ? 15 : 38)}px) scale(1.14) rotate(-12deg)`, opacity: 1, offset: .39 },
        { transform: `translate(${dx}px,${dy}px) scale(.42)`, opacity: 0 }
    ], { duration: 600, easing: "cubic-bezier(.25,.64,.54,1)" });
    flight.finished.then(() => {
        if (target.isConnected && visible && !matchMedia("(prefers-reduced-motion: reduce)").matches)
            target.animate(pulse, { duration: 320, easing: "ease-out" });
    }, () => { }).finally(() => token.remove());
}

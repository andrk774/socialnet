import { h } from "../vendor/preact/index.js";
import { useLayoutEffect, useRef } from "../vendor/preact/hooks.js";
import { activeAnimations } from "./api.js";
import { me } from "./session.js";
const icons = {
    messages: "M21 3 14 21l-4-7-7-4L21 3Zm0 0L10 14",
    receipts: "m2 12 4 4 9-10m-5 8 3 3 9-10",
    notifications: "M5 10a7 7 0 1 1 14 0q0 4 2 7H3q2-3 2-7Zm5 10q2 2 4 0M12 2v1",
    friends: "M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 20a7 6 0 0 1 14 0m3-12v6m-3-3h6",
    subscriptions: "M3 5q0-2 2-2h14q2 0 2 2v15l-9-4-9 4ZM8 9l3 3 5-5",
    stories: "M12 2a10 10 0 1 1-9 14M2 12q0-2 1-4m2-3 3-2m2 5 6 4-6 4Z",
    music: "M10 17V6l11-3v12M10 9l11-3M10 17a4 3 0 1 1-8 0 4 3 0 1 1 8 0Zm11-2a4 3 0 1 1-8 0 4 3 0 1 1 8 0Z",
    comments: "M4 20l1-5a8 8 0 0 1-2-5C3 0 21 0 21 10q0 9-12 8ZM8 9h8m-8 4h5",
    navigation: "M3 4h7v6H3Zm11 0h7v6h-7ZM3 14h7v6H3Zm11 0h7v6h-7Z",
    gifts: "M2 8h20v4H2Zm2 4v9h16v-9M12 8v13m0-13C6 8 4 6 5 4s5-3 7 4Zm0 0c6 0 8-2 7-4s-5-3-7 4Z",
    search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
    coins: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Zm-10-6 4 6-4 6-4-6Z"
};
export function SocialGlyph({ kind }) {
    return h("svg", { viewBox: "0 0 24 24", width: "24", height: "24", fill: "none", stroke: "currentColor", "stroke-width": "1.9", "stroke-linejoin": "round", "stroke-linecap": "round", "aria-hidden": "true" },
        h("path", { d: icons[kind] }));
}
const frames = {
    scan: [{ transform: "none" }, { transform: "translate(-16%,6%) rotate(48deg)", offset: .28 },
        { transform: "translate(14%,-8%) rotate(-32deg)", offset: .72 }, { transform: "none" }],
    lift: [{ opacity: .35, transform: "translateY(13px)" }, { transform: "translateY(-1px)", opacity: 1, offset: .78 }, { transform: "none" }],
    slide: [{ opacity: .2, transform: "translateX(18px)" }, { opacity: 1, transform: "none" }],
    fade: [{ opacity: 0 }, { opacity: 1 }],
    zoom: [{ opacity: .4, transform: "scale(.88)" }, { opacity: 1, transform: "none" }],
    pop: [{ transform: "scale(.87)" }, { transform: "scale(1.07)", offset: .55 }, { transform: "none" }],
    swing: [0, -19, 15, -8, 4, 0].map(n => ({ transform: "rotate(" + n + "deg)", transformOrigin: "50% 20%" })),
    glow: [{ filter: "none" }, { filter: "drop-shadow(0 0 5px #00cbbf) brightness(1.25)" }, { filter: "none" }],
    spin: [{ transform: "perspective(450px) rotateY(-90deg)", opacity: .4 }, { transform: "perspective(450px) rotateY(12deg)", offset: .7, opacity: 1 }, { transform: "none" }],
    draw: [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0)" }]
};
const running = new Map();
export function animateSocial(el, kind, style = activeAnimations(me())[kind]) {
    if (!el?.animate)
        return;
    running.get(el)?.cancel();
    if (!style || style === "off" || !frames[style] || matchMedia("(prefers-reduced-motion: reduce)").matches)
        return;
    const duration = style === "scan" ? 1450 : style === "swing" || style === "glow" ? 580 : style === "spin" ? 480 : 320;
    const a = el.animate(frames[style], { id: "sn-" + kind, duration, easing: style === "swing" ? "ease-in-out" : "cubic-bezier(.18,.7,.3,1)" });
    running.set(el, a);
    a.onfinish = a.oncancel = () => { if (running.get(el) === a)
        running.delete(el); };
}
export function animateTargets(kind, selector) {
    document.querySelectorAll(selector).forEach(el => animateSocial(el, kind));
}
export function useSectionMotion(path, enabled) {
    const section = path.split("?")[0].split("/")[1];
    const last = useRef(section);
    useLayoutEffect(() => {
        if (section !== last.current) {
            animateTargets("navigation", '.sidenav a[aria-current="page"]');
            if (window.mangoMotion?.enabled("nav") !== false)
                animateTargets("navigation", '.tabbar a[aria-current="page"]');
        }
        last.current = section;
    }, [section]);
    useLayoutEffect(() => {
        const reduced = matchMedia("(prefers-reduced-motion: reduce)");
        const stop = () => running.forEach(a => a.cancel());
        if (!enabled)
            stop();
        reduced.addEventListener("change", stop);
        return () => { reduced.removeEventListener("change", stop); stop(); };
    }, [enabled]);
}
export function celebrate(kind) {
    if (activeAnimations(me())[kind] !== "off")
        window.dispatchEvent(new CustomEvent("sn-confirmed", { detail: kind }));
}
export function ActionFlourish() {
    const ref = useRef(null);
    useLayoutEffect(() => {
        const root = ref.current;
        let timer;
        function hide() {
            clearTimeout(timer);
            if (typeof root.hidePopover === "function" && root.matches(":popover-open"))
                root.hidePopover();
            root.hidden = true;
        }
        function show(event) {
            const kind = event.detail;
            if (!activeAnimations(me()).enabled || matchMedia("(prefers-reduced-motion: reduce)").matches)
                return;
            const icon = root.querySelector('[data-kind="' + kind + '"]');
            if (!icon)
                return;
            root.querySelectorAll("span").forEach(node => node.hidden = node !== icon);
            clearTimeout(timer);
            root.hidden = false;
            if (typeof root.showPopover === "function" && !root.matches(":popover-open"))
                root.showPopover();
            animateSocial(icon, kind);
            timer = window.setTimeout(hide, 920);
        }
        if (typeof root.showPopover === "function")
            root.setAttribute("popover", "manual");
        window.addEventListener("sn-confirmed", show);
        return () => { window.removeEventListener("sn-confirmed", show); clearTimeout(timer); };
    }, []);
    return h("div", { ref: ref, hidden: true, class: "sn-flourish", "aria-hidden": "true" }, ["friends", "subscriptions", "gifts", "coins"].map(kind => h("span", { key: kind, "data-kind": kind },
        h(SocialGlyph, { kind: kind }))));
}
// Animate the first visible batch once, then only the newly created row on refresh.
export function useCommentMotion(owner) {
    const pending = useRef(null);
    const opened = useRef(null);
    return {
        sent(id) { pending.current = id; },
        list(el) {
            if (!el || opened.current === owner)
                return;
            opened.current = owner;
            animateSocial(el, "comments");
        },
        row(id, el) {
            if (!el || id !== pending.current)
                return;
            pending.current = null;
            animateSocial(el, "comments");
        }
    };
}

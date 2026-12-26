// Маршрутизация через History API: адреса обычные (/u/anna, /im/12).
import { useEffect, useState } from "../vendor/preact/hooks.js";
const subs = new Set();
const notify = () => subs.forEach((fn) => fn());
// Positions live only for the current session. Do not retain arbitrary URLs or searches.
const positions = new Map();
const section = () => location.pathname + location.search;
const remember = (path) => ["/", "/music", "/im"].includes(path);
let currentPath = section();
let cancelRestore = () => { };
if ("scrollRestoration" in history)
    history.scrollRestoration = "manual";
export function resetPositions() {
    cancelRestore();
    positions.clear();
}
function restorePosition(y) {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    if (!y)
        return;
    // Wait for Preact to commit the route, then for async lists to reach the target.
    const events = ["touchstart", "wheel", "pointerdown", "keydown"];
    const observer = new ResizeObserver(attempt);
    const frame = requestAnimationFrame(() => {
        observer.observe(document.body);
        attempt();
    });
    const timeout = window.setTimeout(stop, 4000);
    function stop() {
        cancelAnimationFrame(frame);
        observer.disconnect();
        clearTimeout(timeout);
        for (const event of events)
            window.removeEventListener(event, stop, true);
        cancelRestore = () => { };
    }
    function attempt() {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        if (max < y)
            return;
        window.scrollTo({ top: y, left: 0, behavior: "instant" });
        stop();
    }
    for (const event of events)
        window.addEventListener(event, stop, { capture: true, passive: true });
    cancelRestore = stop;
}
function changeRoute() {
    const next = section();
    if (next === currentPath)
        return;
    cancelRestore();
    if (remember(currentPath))
        positions.set(currentPath, window.scrollY);
    currentPath = next;
    notify();
    restorePosition(positions.get(next) ?? 0);
}
window.addEventListener("popstate", changeRoute);
export function navigate(to, replace = false) {
    if (replace)
        history.replaceState(null, "", to);
    else
        history.pushState(null, "", to);
    if (section() === currentPath)
        window.scrollTo(0, 0);
    else
        changeRoute();
    window.dispatchEvent(new CustomEvent("sn-navigate", { detail: to }));
}
export function usePath() {
    const [path, setPath] = useState(location.pathname + location.search);
    useEffect(() => {
        const fn = () => setPath(location.pathname + location.search);
        subs.add(fn);
        return () => { subs.delete(fn); };
    }, []);
    return path;
}
// Перехват кликов по внутренним ссылкам: без перезагрузки страницы.
document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
        return;
    const a = e.target.closest?.("a");
    if (!a || a.target || a.hasAttribute("download") || a.origin !== location.origin || a.dataset.external !== undefined)
        return;
    // Let the browser move focus/scroll to same-page anchors (including the skip link).
    if (a.hash && a.pathname === location.pathname && a.search === location.search)
        return;
    // The public trail catalog and its detail pages are rendered by Go.
    if (a.pathname === "/trails" || a.pathname.startsWith("/trails/"))
        return;
    // Authentication redirects and file responses must reach the server.
    const serverPaths = ["/api/", "/legal/", "/media/", "/audio/", "/video/", "/static/", "/.well-known/"];
    if (serverPaths.some((prefix) => a.pathname.startsWith(prefix)) || a.pathname === "/away" || location.pathname === "/away")
        return;
    e.preventDefault();
    navigate(a.pathname + a.search + a.hash);
});
// match("/u/:name", "/u/anna") → { name: "anna" }
export function match(pattern, path) {
    const [p] = path.split("?");
    const a = pattern.split("/"), b = p.split("/");
    if (a.length !== b.length)
        return null;
    const out = {};
    for (let i = 0; i < a.length; i++) {
        if (a[i].startsWith(":"))
            out[a[i].slice(1)] = decodeURIComponent(b[i]);
        else if (a[i] !== b[i])
            return null;
    }
    return out;
}
export const query = (name) => new URLSearchParams(location.search).get(name);

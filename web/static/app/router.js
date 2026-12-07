// Маршрутизация через History API: адреса обычные (/u/anna, /im/12).
import { useEffect, useState } from "../vendor/preact/hooks.js";
const subs = new Set();
const notify = () => subs.forEach((fn) => fn());
window.addEventListener("popstate", notify);
export function navigate(to, replace = false) {
    if (replace)
        history.replaceState(null, "", to);
    else
        history.pushState(null, "", to);
    window.scrollTo(0, 0);
    notify();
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
    // Authentication redirects and file responses must reach the server.
    const serverPaths = ["/api/", "/legal/", "/media/", "/audio/", "/video/", "/static/", "/.well-known/"];
    if (serverPaths.some((prefix) => a.pathname.startsWith(prefix)) || a.pathname === "/away" || location.pathname === "/away")
        return;
    e.preventDefault();
    navigate(a.pathname + a.search);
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

import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { Empty, Loading, duration } from "./ui.js";
import { Icon } from "./shellparts.js";
import { ArtistLink } from "./musicartist.js";
export function MusicYearBanner({ userId, open }) {
    const year = new Date().getUTCFullYear();
    const key = "sn-music-recap-" + userId;
    const [hidden, hide] = useState(() => {
        try {
            return localStorage.getItem(key) === String(year);
        }
        catch {
            return false;
        }
    });
    if (hidden)
        return null;
    return h("section", { class: "music-recap", style: "--winter-image:url(/static/music-winter.webp)", "aria-label": "\u0418\u0442\u043E\u0433\u0438 \u0433\u043E\u0434\u0430" },
        h("h2", null,
            "\u0412\u0430\u0448\u0438 \u0438\u0442\u043E\u0433\u0438 ",
            year),
        h("p", null, "\u0412\u0430\u0448 \u0433\u043E\u0434 \u0432 \u043C\u0443\u0437\u044B\u043A\u0435"),
        h("button", { class: "recap-open", type: "button", onClick: open }, "\u041F\u043E\u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C"),
        h("button", { class: "recap-close", type: "button", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0431\u0430\u043D\u043D\u0435\u0440 \u0441 \u0438\u0442\u043E\u0433\u0430\u043C\u0438", onClick: () => {
                hide(true);
                try {
                    localStorage.setItem(key, String(year));
                }
                catch { /* Current visit only. */ }
            } },
            h(Icon, { name: "close" })));
}
export function PlayMark({ paused = true }) {
    return h("svg", { width: "24", height: "24", viewBox: "0 0 24 24", fill: "currentColor", "aria-hidden": "true" },
        h("path", { d: paused ? "M6 4.8a1.45 1.45 0 0 1 2.2-1.25l12.1 7.2a1.45 1.45 0 0 1 0 2.5l-12.1 7.2A1.45 1.45 0 0 1 6 19.2z" : "M5 4h5v16H5zm9 0h5v16h-5z" }));
}
function ShelfItem({ item, playing, current, toggle, open }) {
    const [broken, setBroken] = useState(false);
    const src = item.cover_thumb_url || item.cover_url;
    useEffect(() => setBroken(false), [src]);
    const version = item.title.match(/\s+(?:Radio Edit|Original Mix|Extended Mix|Club Mix|Original|Remix)$/i)?.[0];
    return h("li", { class: current ? "library-song is-current" : "library-song" },
        h("button", { type: "button", class: "song-cover", onClick: toggle, "aria-label": (playing ? "Пауза: " : "Слушать: ") + item.artist + " — " + item.title },
            src && !broken && h("img", { alt: "", loading: "lazy", src: src, onError: () => setBroken(true) }),
            h(PlayMark, { paused: !playing })),
        h("div", { class: "song-label" },
            h("button", { type: "button", class: "song-name", title: item.title, tabIndex: -1, onClick: toggle },
                h("span", null,
                    version ? item.title.slice(0, -version.length) : item.title,
                    version && h("span", { class: "song-version" }, version)),
                item.explicit && h("span", { class: "profile-track-explicit", title: "\u041D\u0435\u043D\u043E\u0440\u043C\u0430\u0442\u0438\u0432\u043D\u0430\u044F \u043B\u0435\u043A\u0441\u0438\u043A\u0430", "aria-label": "\u041D\u0435\u043D\u043E\u0440\u043C\u0430\u0442\u0438\u0432\u043D\u0430\u044F \u043B\u0435\u043A\u0441\u0438\u043A\u0430", role: "img" }, "!")),
            h("span", { class: "song-artist", title: item.artist },
                h(ArtistLink, { name: item.artist }))),
        h("span", { class: "song-duration" }, duration(item.duration_sec)),
        h("button", { type: "button", class: "song-menu", "aria-haspopup": "dialog", "aria-label": "Действия: " + item.title, onClick: open },
            h(Icon, { name: "more" })));
}
export function HomeTracks({ tracks, current, paused, busy, showAll, toggle, actions }) {
    const shelf = useRef(null);
    const dialog = useRef(null);
    const [selected, select] = useState(null);
    const [edges, show] = useState({ left: false, right: false });
    useEffect(() => {
        const el = shelf.current;
        if (!el)
            return;
        const measure = () => {
            const left = el.scrollLeft > 1, right = el.scrollWidth - el.scrollLeft - el.clientWidth > 1;
            show(old => old.left === left && old.right === right ? old : { left, right });
        };
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        el.addEventListener('scroll', measure);
        measure();
        return () => { observer.disconnect(); el.removeEventListener('scroll', measure); };
    }, [tracks.length]);
    const close = () => dialog.current?.close();
    function step(dir) {
        const el = shelf.current;
        if (!el)
            return;
        const column = el.firstElementChild?.getBoundingClientRect().width ?? el.clientWidth;
        el.scrollBy({ left: dir * (column + 8), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    }
    return h("section", { class: "music-panel home-tracks", "aria-label": "\u041C\u043E\u0438 \u0442\u0440\u0435\u043A\u0438" },
        h("div", { class: "music-section-head" },
            h("h2", null, "\u041C\u043E\u0438 \u0442\u0440\u0435\u043A\u0438"),
            h("button", { type: "button", class: "link shelf-all", onClick: showAll },
                "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0432\u0441\u0435",
                h(Icon, { name: "chevron" }))),
        !tracks.length ? (busy ? h(Loading, null) : h(Empty, null, "\u0414\u043E\u0431\u0430\u0432\u044C\u0442\u0435 \u043F\u0435\u0440\u0432\u044B\u0435 \u0442\u0440\u0435\u043A\u0438 \u0447\u0435\u0440\u0435\u0437 \u043A\u043D\u043E\u043F\u043A\u0443 \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0438 \u0438\u043B\u0438 \u043F\u043E\u0438\u0441\u043A.")) :
            h("div", { class: "song-carousel" },
                h("ol", { class: "song-columns", ref: shelf }, tracks.slice(0, 15).map((t, i) => h(ShelfItem, { item: t, key: t.id, current: current === t.id, playing: current === t.id && !paused, toggle: () => toggle(tracks, i), open: () => { select(t); dialog.current?.showModal(); } }))),
                edges.left && h("button", { type: "button", class: "song-prev", "aria-label": "\u041F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0438\u0435 \u0442\u0440\u0435\u043A\u0438", onClick: () => step(-1) },
                    h(Icon, { name: "chevron" })),
                edges.right && h("button", { type: "button", class: "song-next", "aria-label": "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0435 \u0442\u0440\u0435\u043A\u0438", onClick: () => step(1) },
                    h(Icon, { name: "chevron" }))),
        h("dialog", { class: "music-dialog song-dialog", ref: dialog, "aria-label": "\u0414\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u0441 \u0442\u0440\u0435\u043A\u043E\u043C", onClose: () => select(null) },
            h("button", { class: "music-dialog-close", onClick: close, "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043E\u043A\u043D\u043E" }, "\u00D7"),
            selected && h("div", null,
                h("h2", null, selected.title),
                h("p", { class: "muted" }, selected.artist),
                h("div", { class: "song-commands" }, actions(selected, close)))));
}

import { AccountSwitcher } from "./accountswitcher.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { fullName, logout } from "./api.js";
import { Avatar } from "./ui.js";
const paths = {
    volume: "M11 4 6 8H3v8h3l5 4V4ZM15 8a6 6 0 0 1 0 8M18 4a11 11 0 0 1 0 16",
    muted: "M11 4 6 8H3v8h3l5 4V4ZM16 9l6 6M22 9l-6 6",
    share: "M14 4l8 7-8 7v-5C8 13 5 15 2 20c0-9 4-13 12-13V4Z",
    more: "M5 12h.01M12 12h.01M19 12h.01",
    arrowup: "M12 21V3M5 10l7-7 7 7",
    arrowdown: "M12 3v18M5 14l7 7 7-7",
    play: "m8 4 13 8-13 8V4Z",
    pause: "M8 4v16M16 4v16",
    dislike: "M8 14H4V3h4m0 11 5 7c3 0 1-6 1-7h5a2 2 0 0 0 2-2l-2-7a3 3 0 0 0-3-2H8v11Z",
    smile: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM8 9h.01M16 9h.01M8 14a4.5 4.5 0 0 0 8 0",
    microphone: "M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0V5ZM5.5 10.5V12a6.5 6.5 0 0 0 13 0v-1.5M12 18.5V22M8.5 22h7",
    camera: "M5 6h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Zm11 4 5-3v10l-5-3",
    stop: "M7 5h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z",
    bag: "M5 7h14l2 14H3L5 7Zm3 0V5a4 4 0 0 1 8 0v2",
    game: "M6 7h12c3 0 5 12 2 13-2 1-4-3-5-3H9c-1 0-3 4-5 3C1 19 3 7 6 7Zm0 5h4m-2-2v4m7-3h.1m3 3h.1",
    diamond: "m3 8 4-5h10l4 5-9 13L3 8Zm0 0h18M7 3l5 18 5-18",
    grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
    feeds: "M5 3h15v14M2 7h14v14H2zM5 11h8M5 15h8M5 18h5",
    nearby: "M12 21s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12zM12 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
    hike: "M2 20L9 5l5 9 3-5 5 11H2zM6 11l3 2 3-2",
    car: "M4 10l2-6h12l2 6M3 10h18v8H3zM5 18v3M19 18v3M6 14h2M16 14h2",
    heart: "M12 21S2 14 2 7a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 7-10 14-10 14z",
    offline: "M3 9a15 15 0 0 1 18 0M6 13a10 10 0 0 1 9-2M9 17a5 5 0 0 1 6 0M12 21h.01M3 3l18 18",
    clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l4 2",
    ads: "M3 10v5h5l10 5V4L8 10H3zM8 15l2 6H6l-2-6M21 9v6",
    clips: "M8 3h8l5 5v8l-5 5H8l-5-5V8zM10 8l6 4-6 4z",
    help: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M9 9a3 3 0 1 1 5 2c-2 1-2 2-2 3M12 17h.01",
    poll: "M4 20V10h4v10M10 20V4h4v16M16 20v-7h4v7",
    calendar: "M4 5h16v16H4zM4 10h16M8 2v6M16 2v6M8 14h3M14 14h3M8 17h3",
    studio: "M3 4h18v16H3zM3 9h18M7 14h2M7 17h6M15 12l4 3-4 3z",
    live: "M9 8l7 4-7 4zM5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14",
    route: "M6 5a2 2 0 1 0 0 .1M18 17a2 2 0 1 0 0 .1M6 7v7a4 4 0 0 0 8 0V9a4 4 0 0 1 4-4h2",
    download: "M12 3v12M7 10l5 5 5-5M4 17v4h16v-4",
    close: "M6 6l12 12M18 6L6 18",
    chevron: "M7 10l5 5 5-5",
    statistics: "M3 20h18M5 15l6-6 4 3 6-8M15 4h6v6",
    shield: "M12 2l9 4v6c0 5-9 10-9 10S3 17 3 12V6zM8 12l3 3 5-6",
    edit: "M14 5l5 5M4 16L17 3l4 4L8 20H4z",
    trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7",
    phone: "M6 3H3v3c0 8 7 15 15 15h3v-5l-5-2-2 2c-3-1-5-3-6-6l2-2-2-5z",
    photo: "M4 3h16a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM3 17l6-6 4 4 3-3 5 5M15 7h.01",
    sticker: "M8 3h8a5 5 0 0 1 5 5v5l-8 8H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5Zm5 18v-4a4 4 0 0 1 4-4h4M8 8h.01M15 8h.01M7 12a5 5 0 0 0 5 3",
    profile: "M20 21v-2a7 7 0 0 0-14 0v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
    feed: "M4 4h16v16H4zM4 9h16M8 13h8M8 17h5",
    message: "M21 11a9 9 0 0 1-9 9H4l-2 2V11a9 9 0 0 1 19 0M7 9h9M7 13h6",
    bell: "M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4",
    people: "M16 21v-2a6 6 0 0 0-12 0v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M17 4a4 4 0 0 1 0 7M20 21v-3a5 5 0 0 0-3-4",
    music: "M9 18V5l11-2v13M9 9l11-2M9 18a3 3 0 1 1-3-3c2 0 3 1 3 3M20 16a3 3 0 1 1-3-3c2 0 3 1 3 3",
    bookmark: "M6 3h12v19l-6-4-6 4z",
    video: "M3 4h18v16H3zM10 8l6 4-6 4z",
    upload: "M12 16V3M6 9l6-6 6 6M4 16v5h16v-5",
    file: "M5 2h9l5 5v15H5zM14 2v6h5M8 12h8M8 16h8",
    settings: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z",
    search: "M21 21l-5-5M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16",
    map: "M3 5l6-3 6 3 6-3v17l-6 3-6-3-6 3zM9 2v17M15 5v17",
    wallet: "M3 5h17v16H3zM3 5V3h14v2M15 11h6v5h-6z",
    qr: "M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h2v2h4v4h-6z",
    theme: "M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11",
    exit: "M9 3H3v18h6M8 12h13M17 8l4 4-4 4",
    plus: "M12 5v14M5 12h14",
};
export function Icon({ name }) {
    return h("svg", { class: "nav-icon", width: "22", height: "22", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
        h("path", { d: paths[name] ?? paths.map }));
}
export function navIcon(href) {
    if (href.startsWith("/u/"))
        return "profile";
    return { "/": "feed", "/ideas": "photo", "/feeds": "feeds", "/im": "message", "/nearby": "nearby", "/calls": "phone", "/notifications": "bell", "/communities": "people", "/friends": "people", "/hikes": "hike", "/record": "route", "/companions": "people", "/rides": "car", "/articles": "file", "/fundraisers": "heart", "/offline": "offline", "/photos": "photo", "/music": "music", "/videos": "video", "/clips": "clips", "/bookmarks": "bookmark", "/documents": "file", "/scheduled": "clock", "/dating": "heart", "/market": "bag", "/spoken": "music", "/games": "game", "/learn": "file", "/loyalty": "diamond", "/ads": "ads", "/services": "grid", "/wallet": "wallet", "/plus": "plus", "/settings": "settings", "/search": "search", "/admin": "shield", "/help": "help", "/maps": "map" }[href] ?? "grid";
}
export function AccountMenu({ user }) {
    const qrHelp = useRef(null);
    const ref = useRef(null);
    const [theme, setTheme] = useState(() => {
        try {
            const saved = localStorage.getItem("sn-theme");
            return saved === "light" || saved === "dark" ? saved : "system";
        }
        catch {
            return "system";
        }
    });
    useEffect(() => {
        if (theme === "system")
            delete document.documentElement.dataset.theme;
        else
            document.documentElement.dataset.theme = theme;
        try {
            localStorage.setItem("sn-theme", theme);
        }
        catch { /* storage may be unavailable */ }
        window.dispatchEvent(new Event("sn-theme-change"));
    }, [theme]);
    useEffect(() => { const sync = () => { try {
        const value = localStorage.getItem("sn-theme");
        setTheme(value === "light" || value === "dark" ? value : "system");
    }
    catch { } }; window.addEventListener("sn-theme-change", sync); return () => window.removeEventListener("sn-theme-change", sync); }, []);
    useEffect(() => {
        const outside = (event) => { if (ref.current && !ref.current.contains(event.target))
            ref.current.open = false; };
        const escape = (event) => { if (event.key === "Escape" && ref.current?.open) {
            ref.current.open = false;
            ref.current.querySelector("summary")?.focus();
        } };
        document.addEventListener("pointerdown", outside);
        document.addEventListener("keydown", escape);
        return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
    }, []);
    return h("details", { class: "account-menu", ref: ref },
        h("summary", { "aria-label": "\u041C\u0435\u043D\u044E \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430" },
            h(Avatar, { user: user, size: 32 }),
            h("svg", { class: "account-chevron", width: "16", height: "16", viewBox: "0 0 16 16", "aria-hidden": "true" },
                h("path", { d: "m4 6 4 4 4-4", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round" }))),
        h("div", { class: "account-panel", onClick: (event) => { if (event.target.closest("a") && ref.current)
                ref.current.open = false; } },
            h("a", { class: "account-identity", href: `/u/${user.username}` },
                h(Avatar, { user: user, size: 64 }),
                h("strong", null, fullName(user)),
                h("span", { class: "muted" },
                    "@",
                    user.username)),
            h("dialog", { ref: qrHelp, class: "music-dialog", "aria-label": "\u0412\u0445\u043E\u0434 \u043F\u043E QR-\u043A\u043E\u0434\u0443" },
                h("h2", null, "\u0412\u0445\u043E\u0434 \u043F\u043E QR-\u043A\u043E\u0434\u0443"),
                h("p", null, "\u041D\u0430 \u043D\u043E\u0432\u043E\u043C \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435 \u043E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 socialnet \u0438 \u0432\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u00AB\u0412\u0445\u043E\u0434 \u043F\u043E QR-\u043A\u043E\u0434\u0443 \u0441 \u0442\u0435\u043B\u0435\u0444\u043E\u043D\u0430\u00BB. \u041D\u0430 \u0442\u0435\u043B\u0435\u0444\u043E\u043D\u0435, \u0433\u0434\u0435 \u0432\u044B \u0443\u0436\u0435 \u0432\u043E\u0448\u043B\u0438, \u043E\u0442\u0441\u043A\u0430\u043D\u0438\u0440\u0443\u0439\u0442\u0435 \u043A\u043E\u0434 \u043A\u0430\u043C\u0435\u0440\u043E\u0439 \u0438 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0434\u0438\u0442\u0435 \u0432\u0445\u043E\u0434."),
                h("p", { class: "muted" }, "\u041F\u0440\u043E\u0432\u0435\u0440\u044F\u0439\u0442\u0435 \u0430\u0434\u0440\u0435\u0441 \u0441\u0430\u0439\u0442\u0430 \u0438 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u043E \u043F\u0435\u0440\u0435\u0434 \u043F\u043E\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043D\u0438\u0435\u043C. \u041A\u043E\u0434 \u0434\u0435\u0439\u0441\u0442\u0432\u0443\u0435\u0442 \u0434\u0432\u0435 \u043C\u0438\u043D\u0443\u0442\u044B."),
                h("button", { onClick: () => qrHelp.current?.close() }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C")),
            h("a", { class: "account-manage", href: "/settings" }, "\u0423\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u043E\u043C"),
            h("nav", { "aria-label": "\u0410\u043A\u043A\u0430\u0443\u043D\u0442" },
                h("a", { href: "/wallet" },
                    h(Icon, { name: "wallet" }),
                    "\u041A\u043E\u0448\u0435\u043B\u0451\u043A"),
                h("button", { onClick: () => qrHelp.current?.showModal() },
                    h(Icon, { name: "profile" }),
                    "\u0412\u0445\u043E\u0434 \u043F\u043E QR-\u043A\u043E\u0434\u0443"),
                h("a", { href: "/help" },
                    h(Icon, { name: "settings" }),
                    "\u041F\u043E\u043C\u043E\u0449\u044C"),
                h("a", { href: "/bookmarks" },
                    h(Icon, { name: "bookmark" }),
                    "\u041C\u043E\u0438 \u0437\u0430\u043A\u043B\u0430\u0434\u043A\u0438"),
                h("a", { href: "/settings" },
                    h(Icon, { name: "settings" }),
                    "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438"),
                h("button", { class: "mango-theme", "data-mode": theme, onClick: () => setTheme(theme === "system" ? "light" : theme === "light" ? "dark" : "system") },
                    h(Icon, { name: "theme" }),
                    "\u0422\u0435\u043C\u0430: ",
                    { system: "Системная", light: "Светлая", dark: "Тёмная" }[theme]),
                h("button", { onClick: () => void logout().catch(() => { }) },
                    h(Icon, { name: "exit" }),
                    "\u0412\u044B\u0439\u0442\u0438")),
            h(AccountSwitcher, { user: user })));
}
export function FeedAside() {
    return h("aside", { class: "feed-aside", "aria-label": "\u041D\u0430\u0432\u0438\u0433\u0430\u0446\u0438\u044F \u043F\u043E \u043B\u0435\u043D\u0442\u0435" },
        h("nav", { class: "aside-card" },
            h("a", { class: "aside-selected", href: "/" },
                "\u041B\u0435\u043D\u0442\u0430 ",
                h(Icon, { name: "feed" })),
            h("a", { href: "/feeds" }, "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u043C\u043E\u0438 \u043B\u0435\u043D\u0442\u044B"),
            h("a", { href: "/bookmarks" }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0435 \u0437\u0430\u043F\u0438\u0441\u0438"),
            h("a", { href: "/search" }, "\u041D\u0430\u0439\u0442\u0438 \u043B\u044E\u0434\u0435\u0439 \u0438 \u0441\u043E\u043E\u0431\u0449\u0435\u0441\u0442\u0432\u0430"),
            h("a", { href: "/scheduled" }, "\u041E\u0442\u043B\u043E\u0436\u0435\u043D\u043D\u044B\u0435 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438")),
        h("section", { class: "aside-card aside-discover" },
            h("span", { class: "muted" }, "\u0412\u043D\u0435 \u043B\u0435\u043D\u0442\u044B"),
            h("h2", null, "\u041F\u043B\u0430\u043D\u044B \u043D\u0430 \u0432\u044B\u0445\u043E\u0434\u043D\u044B\u0435"),
            h("p", null, "\u041D\u0430\u0439\u0434\u0438\u0442\u0435 \u043F\u043E\u0445\u043E\u0434 \u0438 \u043A\u043E\u043C\u043F\u0430\u043D\u0438\u044E \u0434\u043B\u044F \u043D\u043E\u0432\u043E\u0433\u043E \u043C\u0430\u0440\u0448\u0440\u0443\u0442\u0430."),
            h("a", { href: "/hikes" }, "\u041F\u043E\u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u043F\u043E\u0445\u043E\u0434\u044B")),
        h("div", { class: "aside-footer" },
            h("a", { href: "/legal/terms" }, "\u0423\u0441\u043B\u043E\u0432\u0438\u044F \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u043D\u0438\u044F"),
            h("a", { href: "/legal/privacy" }, "\u041A\u043E\u043D\u0444\u0438\u0434\u0435\u043D\u0446\u0438\u0430\u043B\u044C\u043D\u043E\u0441\u0442\u044C"),
            h("span", null, "socialnet")));
}

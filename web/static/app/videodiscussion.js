import { h, Fragment } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get } from "./api.js";
import { RichText } from "./ui.js";
const clock = /(?:\d{1,2}:)?[0-5]?\d:[0-5]\d/g;
function seconds(mark) {
    return mark.split(":").reduce((n, x) => n * 60 + Number(x), 0);
}
// Ignore clocks inside URLs, long numbers and malformed timestamps.
export function VideoText({ text, video }) {
    if (!video)
        return h(RichText, { text: text });
    let last = 0;
    const parts = [];
    for (const m of text.matchAll(clock)) {
        const i = m.index, end = i + m[0].length, t = seconds(m[0]);
        if ((i && !/[\s(\[—–]/.test(text[i - 1])) || /[\d:/\p{L}]/u.test(text[end] ?? "") || t >= video.length)
            continue;
        parts.push(h(RichText, { text: text.slice(last, i) }), h("button", { class: "link video-timecode", type: "button", onClick: () => video.seek(t) }, m[0]));
        last = end;
    }
    return h(Fragment, null,
        parts,
        h(RichText, { text: text.slice(last) }));
}
export function chapters(text, length) {
    const result = new Map();
    for (const line of text.split(/\r?\n/)) {
        const match = line.trim().match(/^(?:[-•*]\s*)?\[?((?:\d{1,2}:)?[0-5]?\d:[0-5]\d)\]?\s+(?:[-–—]\s*)?(.+)$/);
        if (!match)
            continue;
        const t = seconds(match[1]);
        if (t < length && !result.has(t))
            result.set(t, match[2].trim());
    }
    return Array.from(result).sort((a, b) => a[0] - b[0]);
}
// Persist only a per-account comment ID. Re-fetch under current visibility rules.
export function useDiscussionOrder(user, post, enabled) {
    const key = enabled && user ? `sn-comment-pin:${user}:${post}` : "";
    const [pin, setPin] = useState(() => {
        try {
            const n = key ? Number(localStorage.getItem(key)) : 0;
            return Number.isSafeInteger(n) && n > 0 ? n : 0;
        }
        catch {
            return 0;
        }
    });
    const [temporary, setTemporary] = useState(false);
    const [order, setOrder] = useState("first");
    function toggle(id) {
        const next = pin === id ? 0 : id;
        setPin(next);
        if (!key)
            return;
        try {
            if (next)
                localStorage.setItem(key, String(next));
            else
                localStorage.removeItem(key);
            setTemporary(false);
        }
        catch {
            setTemporary(true);
        }
    }
    async function load() {
        const url = `/posts/${post}/comments`;
        const page = await get(url + "?limit=50");
        if (pin && page.next_cursor && pin > page.next_cursor) {
            const extra = await get(`${url}?limit=1&after=${pin - 1}`).catch(() => null);
            if (extra?.items[0]?.id === pin)
                page.items.unshift(extra.items[0]);
        }
        return page;
    }
    function sorted(items) {
        if (!enabled)
            return items;
        return [...items].sort((a, b) => Number(b.id === pin) - Number(a.id === pin) ||
            (order === "popular" ? b.likes_count - a.likes_count : 0) || (order === "first" ? a.id - b.id : b.id - a.id));
    }
    const controls = (more) => h("div", { class: "video-comment-tools" },
        h("select", { "aria-label": "\u0421\u043E\u0440\u0442\u0438\u0440\u043E\u0432\u043A\u0430 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0435\u0432", value: order, onChange: e => setOrder(e.currentTarget.value) },
            h("option", { value: "first" }, "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0440\u0430\u043D\u043D\u0438\u0435"),
            h("option", { value: "last" }, "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u043D\u043E\u0432\u044B\u0435"),
            h("option", { value: "popular" }, "\u041F\u043E \u043F\u043E\u043F\u0443\u043B\u044F\u0440\u043D\u043E\u0441\u0442\u0438")),
        more && h("small", { class: "muted" }, "\u0421\u043E\u0440\u0442\u0438\u0440\u0443\u044E\u0442\u0441\u044F \u0437\u0430\u0433\u0440\u0443\u0436\u0435\u043D\u043D\u044B\u0435 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0438"),
        temporary && h("small", { role: "status" }, "\u0417\u0430\u043A\u0440\u0435\u043F\u043B\u0435\u043D\u0438\u0435 \u0434\u0435\u0439\u0441\u0442\u0432\u0443\u0435\u0442 \u0434\u043E \u043E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u044F \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B"));
    return { toggle, pin, load, sorted, controls };
}

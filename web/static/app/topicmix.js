import { h } from "../vendor/preact/index.js";
import { useMemo } from "../vendor/preact/hooks.js";
// Reuse public cards from this response. Never issue a search or expand visibility.
export function mixByTag(items) {
    const tags = new Map();
    const seen = new Set();
    for (const p of items) {
        if (p.audience !== "everyone" || p.studio?.trial || seen.has(p.id))
            continue;
        seen.add(p.id);
        const format = p.videos.length ? "Видео" : p.tracks.length ? "Музыка" : p.photos.length ? "Фото" : "Запись";
        const words = (p.text.toLowerCase().match(/(?:^|\s)#[\p{L}\p{N}_]{3,40}(?![\p{L}\p{N}_])/gu) ?? []).slice(0, 6);
        for (const word of words) {
            const tag = word.trim(), group = tags.get(tag) ?? new Map();
            if (!group.has(format))
                group.set(format, p.id);
            tags.set(tag, group);
            if (group.size >= 3)
                return { tag, group };
        }
    }
    return null;
}
export function TopicMix({ items }) {
    const mix = useMemo(() => mixByTag(items), [items]);
    if (!mix)
        return null;
    return h("aside", { class: "topic-mix feed-top-card", "aria-label": "\u0422\u0435\u043C\u0430 \u0432 \u0442\u0440\u0451\u0445 \u0444\u043E\u0440\u043C\u0430\u0442\u0430\u0445" },
        h("div", null,
            h("strong", null, mix.tag),
            h("small", null, "\u041E\u0434\u043D\u0430 \u0442\u0435\u043C\u0430 \u0432 \u0442\u0440\u0451\u0445 \u0444\u043E\u0440\u043C\u0430\u0442\u0430\u0445 \u0438\u0437 \u0432\u0430\u0448\u0435\u0439 \u043B\u0435\u043D\u0442\u044B")),
        h("nav", { "aria-label": "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044E \u043F\u043E \u0442\u0435\u043C\u0435" }, Array.from(mix.group, ([name, id]) => h("a", { key: id, href: "/p/" + id }, name))));
}

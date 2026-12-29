import { SearchHistorySettings } from "./searchhistory.js";
import { tr, translate, useLocale } from "./i18n.js";
// /search?q= — общий поиск: походы, маршруты каталога, статьи, люди,
// сообщества, музыка. «Всё» — по несколько из каждого раздела.
import { SearchLens } from "./searchlens.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { fullName, get } from "./api.js";
import { query } from "./router.js";
import { Avatar, Empty, ErrorLine, Loading, useLoad } from "./ui.js";
const tabs = [["all", "Всё"], ["posts", "Публикации"], ["videos", "Видео"], ["clips", "Клипы"], ["hikes", "Походы"], ["routes", "Маршруты"], ["articles", "Статьи"],
    ["users", "Люди"], ["communities", "Сообщества"], ["tracks", "Музыка"]];
const sections = ["users", "communities", "posts", "clips", "videos", "tracks", "articles", "hikes", "routes"];
const km = (m) => `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} ${tr("км")}`;
function Item({ kind, x }) {
    const locale = useLocale(), dateFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", weekday: "short" });
    switch (kind) {
        case "posts":
        case "clips": return h("li", null,
            h("a", { href: `/p/${x.id}` }, String(x.text || tr("Публикация с видео")).slice(0, 180)),
            h("span", { class: "muted" },
                " \u00B7 ",
                fullName(x.author)));
        case "videos": return h("li", null,
            h("a", { href: `/videos?video=${x.id}` },
                x.poster_url && h("img", { class: "search-video-cover", src: String(x.poster_url), alt: "", loading: "lazy" }),
                String(x.title)));
        case "hikes": return h("li", null,
            h("a", { href: `/events/${x.id}` }, x.title),
            " ",
            h("span", { class: "muted" },
                dateFmt.format(new Date(x.starts_at)),
                " \u00B7 ",
                translate(x.capacity ? "search.attendanceCapacity" : "search.attendance", { count: x.going_count, capacity: x.capacity })));
        case "routes": return h("li", null,
            h("a", { href: x.url, target: "_blank", rel: "noopener" }, x.title),
            " ",
            h("span", { class: "muted" },
                km(x.distance_m),
                ", ",
                translate("search.elevation", { count: x.gain_m }),
                " \u00B7 ",
                fullName(x.author)));
        case "articles": return h("li", null,
            h("a", { href: `/articles/${x.id}` }, x.title),
            " ",
            h("span", { class: "muted" }, fullName(x.author)));
        case "users": return h("li", null,
            h(Avatar, { user: x, size: 32 }),
            " ",
            h("a", { href: `/u/${x.username}` }, fullName(x)),
            " ",
            h("span", { class: "muted" },
                locale === "en" ? "Profile" : "Профиль",
                " \u00B7 @",
                x.username));
        case "communities": return h("li", null,
            h("a", { href: `/c/${x.slug}` }, x.name),
            " ",
            h("span", { class: "muted" },
                locale === "en" ? "Community" : "Сообщество",
                " \u00B7 /c/",
                x.slug,
                " \u00B7 ",
                x.members_count,
                " ",
                tr("уч.")));
        default: return h("li", null,
            h("a", { href: `/music?track=${x.id}` },
                x.artist,
                " \u2014 ",
                x.title));
    }
}
export function SearchPage() {
    useLocale();
    const [revision, refresh] = useState(0);
    useEffect(() => {
        const update = () => { if (document.visibilityState === "visible")
            refresh(n => n + 1); };
        window.addEventListener("focus", update);
        document.addEventListener("visibilitychange", update);
        return () => { window.removeEventListener("focus", update); document.removeEventListener("visibilitychange", update); };
    }, []);
    const q = query("q") ?? "";
    const [type, setType] = useState(() => tabs.some(([k]) => k === query("type")) ? query("type") : "all");
    const res = useLoad(() => (q.trim().length < 2 ? Promise.resolve(null) :
        get(`/search?q=${encodeURIComponent(q)}&type=${type}`)), [q, type, revision]);
    const data = res.data;
    // Keep the full posts list for older clients. In “All”, show each post only once.
    const clipIds = new Set(data?.clips?.map(x => x.id));
    const d = data && type === "all" && clipIds.size ?
        { ...data, posts: data.posts.filter(x => !clipIds.has(x.id)) } : data;
    return (h("section", { class: "search-page" },
        h("h1", null,
            tr("Поиск"),
            q && `: ${q}`),
        h("a", { class: "geo-entry", href: "/search/geo" }, tr("⌖ Фото и записи на карте")),
        h(SearchHistorySettings, null),
        h("div", { class: "tabs", role: "tablist" }, tabs.map(([k, label]) => h("button", { key: k, role: "tab", "aria-selected": type === k, class: type === k ? "tab on" : "tab", onClick: () => setType(k) }, tr(label)))),
        q.trim().length < 2 ? h(Fragment, null,
            h(SearchLens, null),
            h(Empty, null, tr("Введите хотя бы две буквы: имя, название, исполнителя или тему публикации."))) :
            res.error ? h(ErrorLine, { error: res.error }) : !d ? h(Loading, null) : type !== "all" ? (d.items.length === 0 ? h(Empty, null, tr("Ничего не нашлось. Попробуйте другое написание.")) :
                h("ul", { class: "plain-list" }, d.items.map((x) => h(Item, { key: x.id, kind: type, x: x })))) : sections.every((k) => !d[k]?.length) ? h(Empty, null, tr("Ничего не нашлось. Попробуйте другое написание.")) : (h(Fragment, null, sections.filter((k) => d[k]?.length).map((k) => (h("section", { key: k, class: "search-section", "data-kind": k },
                h("h2", null, tr(tabs.find(([t]) => t === k)[1])),
                h("ul", { class: "plain-list" }, d[k].map((x) => h(Item, { key: x.id, kind: k, x: x }))),
                d[k].length >= 5 && h("button", { class: "link", onClick: () => setType(k) }, tr("Показать все")))))))));
}

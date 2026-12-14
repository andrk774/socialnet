import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, saveFile } from "./api.js";
import { useMe } from "./session.js";
import { ErrorLine, useLoad } from "./ui.js";
import { Composer } from "./posts.js";
import { ScheduledPage } from "./library.js";
import { VideosPage } from "./uploads.js";
import { VideoHistory } from "./videohistory.js";
export function AuthorStudio() {
    const me = useMe();
    const [community, setCommunity] = useState(0);
    const [tab, setTab] = useState("posts");
    const [error, setError] = useState(null);
    const path = `/author-studio${community ? `?community_id=${community}` : ""}`;
    const data = useLoad(() => get(path), [path]);
    const groups = useLoad(() => get("/communities?limit=100"), []);
    return h("section", null,
        h("h1", null, "\u041A\u0430\u0431\u0438\u043D\u0435\u0442 \u0430\u0432\u0442\u043E\u0440\u0430"),
        h("nav", { class: "row" },
            h("a", { href: "/studio/insights" }, "\u0410\u0443\u0434\u0438\u0442\u043E\u0440\u0438\u044F, \u0441\u043E\u0430\u0432\u0442\u043E\u0440\u044B \u0438 \u0442\u043E\u0432\u0430\u0440\u044B"),
            h("a", { href: "/collections" }, "\u041A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u0438"),
            h("a", { href: "/live" }, "\u042D\u0444\u0438\u0440\u044B"),
            h("a", { href: "/photos" }, "\u0424\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u0438")),
        h("label", null,
            "\u041F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438",
            h("select", { value: community, onChange: e => setCommunity(+e.currentTarget.value) },
                h("option", { value: 0 }, "\u041B\u0438\u0447\u043D\u0430\u044F \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0430"),
                groups.data?.items.filter(c => ["owner", "admin", "moderator", "editor"].includes(c.my_role)).map(c => h("option", { value: c.id }, c.name)))),
        h(ErrorLine, { error: error ?? data.error }),
        h("p", null,
            "\u041F\u043E\u0434\u043F\u0438\u0441\u0447\u0438\u043A\u043E\u0432 / \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432: ",
            data.data?.followers ?? "…"),
        h("div", { class: "row" }, [["posts", "Публикации"], ["calendar", "Календарь"], ["media", "Медиатека"], ["history", "История просмотра"], ["analytics", "Видеоаналитика"]].map(([key, title]) => h("button", { class: tab === key ? "chip active" : "chip", onClick: () => setTab(key) }, title))),
        tab === "history" && h(VideoHistory, null),
        tab === "posts" && h("div", null,
            h(Composer, { key: community, communityId: community || undefined, onPosted: () => data.reload() }),
            h("button", { onClick: () => saveFile(`${path}${community ? "&" : "?"}format=csv`, "author-posts.csv").catch(setError) }, "\u042D\u043A\u0441\u043F\u043E\u0440\u0442 CSV"),
            h("p", { class: "hint" }, "\u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 500 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0439. \u041F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u044B \u2014 \u0443\u043D\u0438\u043A\u0430\u043B\u044C\u043D\u044B\u0435 \u0437\u0430\u0440\u0435\u0433\u0438\u0441\u0442\u0440\u0438\u0440\u043E\u0432\u0430\u043D\u043D\u044B\u0435 \u0447\u0438\u0442\u0430\u0442\u0435\u043B\u0438 \u0441 \u043C\u043E\u043C\u0435\u043D\u0442\u0430 \u0432\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F \u0443\u0447\u0451\u0442\u0430; \u0441\u043E\u0431\u0441\u0442\u0432\u0435\u043D\u043D\u044B\u0435 \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u044B \u0438\u0441\u043A\u043B\u044E\u0447\u0435\u043D\u044B."),
            h("div", { style: { overflowX: "auto" } },
                h("table", null,
                    h("thead", null,
                        h("tr", null,
                            h("th", null, "\u0417\u0430\u043F\u0438\u0441\u044C"),
                            h("th", null, "\u041F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u044B"),
                            h("th", null, "\u0420\u0435\u0430\u043A\u0446\u0438\u0438"),
                            h("th", null, "\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0438"),
                            h("th", null, "\u0421\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u044F"))),
                    h("tbody", null, data.data?.posts.map(p => h("tr", null,
                        h("td", null,
                            h("a", { href: `/p/${p.id}` }, p.text.slice(0, 100) || `Запись ${p.id}`),
                            h("br", null),
                            new Date(p.created_at).toLocaleString()),
                        h("td", null, p.views),
                        h("td", null, p.reactions),
                        h("td", null, p.comments),
                        h("td", null, p.saves))))))),
        tab === "calendar" && h(ScheduledPage, { key: community, communityId: community || undefined }),
        tab === "media" && me && h(VideosPage, { userId: me.id }),
        tab === "analytics" && h("div", null,
            h("p", null, "\u0412\u0438\u0434\u0435\u043E \u043B\u0438\u0447\u043D\u043E\u0439 \u043C\u0435\u0434\u0438\u0430\u0442\u0435\u043A\u0438. \u0412\u0440\u0435\u043C\u044F \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u0430 \u043F\u0440\u0438\u0431\u043B\u0438\u0437\u0438\u0442\u0435\u043B\u044C\u043D\u043E\u0435. \u041F\u043E\u0440\u043E\u0433\u0438 \u043F\u043E\u043A\u0430\u0437\u044B\u0432\u0430\u044E\u0442 \u0434\u043E\u0441\u0442\u0438\u0436\u0435\u043D\u0438\u0435 \u043F\u043E\u0437\u0438\u0446\u0438\u0438, \u0432\u043A\u043B\u044E\u0447\u0430\u044F \u043F\u0435\u0440\u0435\u043C\u043E\u0442\u043A\u0443, \u0430 \u043D\u0435 \u043D\u0435\u043F\u0440\u0435\u0440\u044B\u0432\u043D\u044B\u0439 \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440."),
            h("div", { style: { overflowX: "auto" } },
                h("table", null,
                    h("thead", null,
                        h("tr", null,
                            h("th", null, "\u0412\u0438\u0434\u0435\u043E"),
                            h("th", null, "\u0421\u0442\u0430\u0442\u0443\u0441"),
                            h("th", null, "\u041F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u044B"),
                            h("th", null, "\u041C\u0438\u043D\u0443\u0442\u044B"),
                            h("th", null, "25%"),
                            h("th", null, "50%"),
                            h("th", null, "90%"))),
                    h("tbody", null, data.data?.videos.map(v => h("tr", null,
                        h("td", null, v.title),
                        h("td", null, v.status),
                        h("td", null, v.views),
                        h("td", null, Math.round(v.watched_seconds / 60)),
                        h("td", null, v.reached_25),
                        h("td", null, v.reached_50),
                        h("td", null, v.reached_90))))))));
}

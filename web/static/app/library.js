// Закладки, документы и отложенные записи.
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { del, get, patch } from "./api.js";
import { PostView, Video } from "./posts.js";
import { Empty, ErrorLine, Loading, duration, useLoad } from "./ui.js";
const kinds = [["post", "Записи"], ["video", "Видео"], ["track", "Музыка"]];
export function BookmarksPage() {
    const [kind, setKind] = useState("post");
    const list = useLoad(() => get(`/bookmarks?kind=${kind}&limit=50`), [kind]);
    const [error, setError] = useState(null);
    const unsave = (b, target) => del(`/bookmarks/${b.kind}/${target}`).then(list.reload, setError);
    return (h("section", null,
        h("h1", null, "\u0417\u0430\u043A\u043B\u0430\u0434\u043A\u0438"),
        h("p", null,
            h("a", { href: "/collections" }, "\u041A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u0438 \u0437\u0430\u043F\u0438\u0441\u0435\u0439, \u0444\u043E\u0442\u043E, \u0432\u0438\u0434\u0435\u043E \u0438 \u0441\u0441\u044B\u043B\u043E\u043A")),
        h("div", { class: "tabs", role: "tablist" }, kinds.map(([k, label]) => h("button", { key: k, role: "tab", "aria-selected": kind === k, class: kind === k ? "tab on" : "tab", onClick: () => setKind(k) }, label))),
        h(ErrorLine, { error: error ?? list.error }),
        !list.data ? h(Loading, null) : list.data.items.length === 0 ? h(Empty, null, "\u0417\u0434\u0435\u0441\u044C \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u0442\u043E, \u0447\u0442\u043E \u0432\u044B \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0435 \u043A\u043D\u043E\u043F\u043A\u043E\u0439 \u00AB\u0412 \u0437\u0430\u043A\u043B\u0430\u0434\u043A\u0438\u00BB.") :
            list.data.items.map((b) => b.post ? h(PostView, { key: b.id, initial: b.post }) :
                b.video ? (h("div", { class: "post", key: b.id },
                    h(Video, { src: b.video.hls_url ?? "", mp4: b.video.mp4_url, poster: b.video.poster_url ?? "", title: b.video.title }),
                    h("button", { class: "link", onClick: () => unsave(b, b.video.id) }, "\u0423\u0431\u0440\u0430\u0442\u044C \u0438\u0437 \u0437\u0430\u043A\u043B\u0430\u0434\u043E\u043A"))) : b.track ? (h("div", { class: "track", key: b.id },
                    h("span", null,
                        b.track.artist,
                        " \u2014 ",
                        b.track.title),
                    h("span", { class: "muted" }, duration(b.track.duration_sec)),
                    h("audio", { controls: true, preload: "none", src: b.track.url }),
                    h("button", { class: "link", onClick: () => unsave(b, b.track.id) }, "\u0423\u0431\u0440\u0430\u0442\u044C"))) : null)));
}
export { DocumentsPage } from "./documents.js";
const localInput = (iso) => { const d = new Date(iso); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
export function ScheduledPage({ communityId }) {
    const list = useLoad(() => get("/scheduled-posts" + (communityId ? `?community_id=${communityId}` : "")), [communityId]);
    const [error, setError] = useState(null);
    const [editing, setEditing] = useState(null);
    const [when, setWhen] = useState("");
    const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
    const [day, setDay] = useState("");
    const dayKey = (value) => { const d = new Date(value); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
    const offset = (month.getDay() + 6) % 7;
    const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    async function save(s) {
        setError(null);
        try {
            await patch(`/scheduled-posts/${s.id}`, { publish_at: new Date(when).toISOString() });
            setEditing(null);
            list.reload();
        }
        catch (e) {
            setError(e);
        }
    }
    async function cancel(s) {
        if (!confirm("Отменить публикацию?"))
            return;
        await del(`/scheduled-posts/${s.id}`).then(list.reload, setError);
    }
    const summary = (s) => {
        const parts = [];
        if (s.payload.text)
            parts.push(s.payload.text.length > 140 ? s.payload.text.slice(0, 140) + "…" : s.payload.text);
        if (s.payload.poll)
            parts.push(`Опрос: ${s.payload.poll.question}`);
        if (s.payload.photo_ids?.length)
            parts.push(`фото: ${s.payload.photo_ids.length}`);
        if (s.payload.document_ids?.length)
            parts.push(`документов: ${s.payload.document_ids.length}`);
        return parts.join(" · ") || "Запись";
    };
    return (h("section", null,
        !communityId && h("h1", null, "\u041E\u0442\u043B\u043E\u0436\u0435\u043D\u043D\u044B\u0435 \u0437\u0430\u043F\u0438\u0441\u0438"),
        h(ErrorLine, { error: error ?? list.error }),
        h("div", { class: "publication-calendar" },
            h("div", { class: "publication-calendar-toolbar" },
                h("div", null,
                    h("span", { class: "muted" }, "\u041F\u043B\u0430\u043D \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0439"),
                    h("h2", null, month.toLocaleDateString("ru", { month: "long", year: "numeric" }))),
                h("div", { class: "publication-calendar-actions" },
                    h("button", { "aria-label": "\u041F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0438\u0439 \u043C\u0435\u0441\u044F\u0446", onClick: () => { setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1)); setDay(""); } }, "\u2039"),
                    h("button", { onClick: () => { setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1)); setDay(dayKey(new Date())); } }, "\u0421\u0435\u0433\u043E\u0434\u043D\u044F"),
                    h("button", { "aria-label": "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0439 \u043C\u0435\u0441\u044F\u0446", onClick: () => { setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1)); setDay(""); } }, "\u203A"))),
            h("div", { class: "publication-calendar-grid", "aria-label": "\u041A\u0430\u043B\u0435\u043D\u0434\u0430\u0440\u044C \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0439" },
                ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"].map(x => h("span", { class: "calendar-weekday" }, x)),
                Array.from({ length: Math.ceil((offset + days) / 7) * 7 }, (_, i) => { const date = new Date(month.getFullYear(), month.getMonth(), i - offset + 1); const key = dayKey(date); const outside = date.getMonth() !== month.getMonth(); const count = list.data?.items.filter(s => dayKey(s.publish_at) === key).length ?? 0; return h("button", { class: `calendar-day ${outside ? "outside" : ""} ${key === dayKey(new Date()) ? "today" : ""} ${day === key ? "selected" : ""}`, "aria-label": `${date.toLocaleDateString("ru", { day: "numeric", month: "long" })}, записей: ${count}`, "aria-current": key === dayKey(new Date()) ? "date" : undefined, "aria-pressed": day === key, onClick: () => setDay(key) },
                    h("span", null, date.getDate()),
                    count > 0 && h("small", null,
                        count,
                        h("span", { class: "calendar-count-label" }, " \u0437\u0430\u043F\u043B."))); })),
            h("div", { class: "publication-calendar-footer" },
                h("span", { class: "muted" }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0434\u0435\u043D\u044C, \u0447\u0442\u043E\u0431\u044B \u0443\u0432\u0438\u0434\u0435\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u0438"),
                h("button", { class: "link", onClick: () => setDay("") }, "\u0412\u0441\u0435 \u0434\u0430\u0442\u044B"))),
        day && h("p", null,
            "\u041F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438 \u043D\u0430 ",
            day,
            !list.data?.items.some(s => dayKey(s.publish_at) === day) && ": нет запланированных записей"),
        !list.data ? h(Loading, null) : list.data.items.length === 0 ? h(Empty, null, "\u041D\u0435\u0442 \u0437\u0430\u043F\u043B\u0430\u043D\u0438\u0440\u043E\u0432\u0430\u043D\u043D\u044B\u0445 \u0437\u0430\u043F\u0438\u0441\u0435\u0439. \u0412 \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0435 \u0437\u0430\u043F\u0438\u0441\u0438 \u043D\u0430\u0436\u043C\u0438\u0442\u0435 \u00AB\u041E\u0442\u043B\u043E\u0436\u0438\u0442\u044C\u00BB.") : (h("ul", { class: "plain-list" }, list.data.items.filter(s => !day || dayKey(s.publish_at) === day).map((s) => (h("li", { key: s.id, class: "scheduled" },
            h("span", null,
                h("strong", null, new Date(s.publish_at).toLocaleString("ru", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })),
                s.status === "failed" && h("span", { class: "error" },
                    " \u00B7 \u043D\u0435 \u043E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u043D\u043E: ",
                    s.error),
                h("br", null),
                h("span", { class: "muted" }, summary(s))),
            editing === s.id ? (h("span", { class: "row tight" },
                h("label", { class: "sr-only", for: `when-${s.id}` }, "\u041D\u043E\u0432\u043E\u0435 \u0432\u0440\u0435\u043C\u044F"),
                h("input", { id: `when-${s.id}`, type: "datetime-local", value: when, onInput: (e) => setWhen(e.target.value) }),
                h("button", { class: "primary", onClick: () => save(s) }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C"),
                h("button", { class: "link", onClick: () => setEditing(null) }, "\u041E\u0442\u043C\u0435\u043D\u0430"))) : (h("span", { class: "row tight" },
                h("button", { class: "ghost", onClick: () => { setEditing(s.id); setWhen(localInput(s.publish_at)); } }, s.status === "failed" ? "Повторить" : "Перенести"),
                h("button", { class: "link", onClick: () => cancel(s) }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C"))))))))));
}

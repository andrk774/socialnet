import { GuestPosts } from "./readersafety.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { del, fetchBlob, fullName, get, put, saveFile } from "./api.js";
import { Avatar, ErrorLine, Loading, useLoad } from "./ui.js";
import { usePlayback, togglePlayback } from "./playback.js";
import { ProfileCover, ProfileMotion } from "./profilecover.js";
const themes = { default: "Стандартная", sea: "Море", plum: "Слива", sunset: "Закат", forest: "Лес" };
const blocks = { about: "О себе", badges: "Достижения", interests: "Общие интересы", media: "Мои материалы (только я)", reviews: "Отзывы" };
const badges = { portrait: "Есть аватар", first: "Первая открытая запись", author: "10 открытых записей", columnist: "100 открытых записей" };
const sectionNames = { profile: "Профиль", contacts: "Контакты", interests: "Интересы", education: "Образование", career: "Карьера", military: "Военная служба", beliefs: "Жизненная позиция", relatives: "Родственники" };
export function MusicStatus({ track }) {
    const playback = usePlayback(), playing = playback?.id === track.id && !playback.paused;
    return h("button", { class: "showcase-song", onClick: () => togglePlayback([track], 0), "aria-pressed": playing, title: playing ? "Пауза" : "Воспроизвести статус" },
        playing ? "Ⅱ" : "♫",
        " ",
        track.artist,
        " \u00B7 ",
        track.title);
}
export function ProfileBadges({ view }) {
    const n = view.years;
    const year = n % 10 === 1 && n % 100 !== 11 ? "год" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "года" : "лет";
    return h("section", { class: "showcase-badges", "aria-label": "\u0414\u043E\u0441\u0442\u0438\u0436\u0435\u043D\u0438\u044F" },
        h("strong", null, "\u0414\u043E\u0441\u0442\u0438\u0436\u0435\u043D\u0438\u044F"),
        h("span", null, n ? n + " " + year + " в SocialNet" : "Первый год в SocialNet"),
        view.badges?.map(key => h("span", { key: key }, badges[key])));
}
function Editor({ id, plus, view, onSave }) {
    const [draft, change] = useState(view.settings), [error, fail] = useState(null), [busy, wait] = useState(false);
    const library = useLoad(() => Promise.all([get(`/users/${id}/videos`), get("/music/catalog")]), [id]);
    const videos = library.data?.[0].items.filter(v => v.status === "ready" && v.mp4_url && v.duration_sec > 0 && v.duration_sec <= 60 && v.audience === "everyone") ?? [];
    const tracks = library.data?.[1].items ?? [];
    function move(i, direction) {
        const blocks = [...draft.blocks];
        blocks.splice(i + direction, 0, ...blocks.splice(i, 1));
        change({ ...draft, blocks });
    }
    async function save() {
        if (busy)
            return;
        wait(true);
        fail(null);
        try {
            await put("/users/me/showcase", draft);
            onSave();
        }
        catch (e) {
            fail(e);
        }
        finally {
            wait(false);
        }
    }
    return h("form", { onSubmit: e => { e.preventDefault(); void save(); } },
        h("fieldset", { disabled: busy },
            h("label", null,
                "\u0426\u0432\u0435\u0442 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B",
                h("select", { value: draft.theme, onChange: e => change({ ...draft, theme: e.currentTarget.value }) }, Object.entries(themes).map(([k, name]) => h("option", { value: k }, name)))),
            h("div", { class: "showcase-swatch", "data-showcase": draft.theme }),
            h("h3", null, "\u0411\u043B\u043E\u043A\u0438 \u0438 \u043F\u043E\u0440\u044F\u0434\u043E\u043A \u043D\u0430 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0435"),
            [...draft.blocks, ...Object.keys(blocks).filter(b => !draft.blocks.includes(b))].map((b, i) => {
                const active = draft.blocks.includes(b);
                return h("div", { key: b, class: "showcase-block" },
                    h("label", null,
                        h("input", { type: "checkbox", checked: active, onChange: () => change({ ...draft, blocks: active ? draft.blocks.filter(k => k !== b) : [...draft.blocks, b] }) }),
                        " ",
                        blocks[b]),
                    active && h(Fragment, null,
                        h("button", { type: "button", disabled: !i, "aria-label": "Выше · " + blocks[b], onClick: () => move(i, -1) }, "\u2191"),
                        h("button", { type: "button", disabled: i === draft.blocks.length - 1, "aria-label": "Ниже · " + blocks[b], onClick: () => move(i, 1) }, "\u2193")));
            }),
            h("p", { class: "muted" },
                "\u0421\u043A\u0440\u044B\u0442\u0438\u0435 \u0431\u043B\u043E\u043A\u043E\u0432 \u043C\u0435\u043D\u044F\u0435\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u043E\u0444\u043E\u0440\u043C\u043B\u0435\u043D\u0438\u0435. ",
                h("a", { href: "/edit?section=interests" }, "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0434\u043E\u0441\u0442\u0443\u043F \u043A \u0440\u0430\u0437\u0434\u0435\u043B\u0430\u043C")),
            h("h3", null, "\u041C\u0435\u0434\u0438\u0430 \u043F\u0440\u043E\u0444\u0438\u043B\u044F"),
            h("p", { class: "muted" },
                "\u041F\u043E\u0434\u043E\u0439\u0434\u0443\u0442 \u0432\u0430\u0448\u0438 \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0435 \u0440\u043E\u043B\u0438\u043A\u0438 \u0434\u043E \u043C\u0438\u043D\u0443\u0442\u044B \u0432\u043D\u0435 \u0438\u0441\u0442\u043E\u0440\u0438\u0439. \u0412\u044B\u0431\u043E\u0440 \u0438\u0437 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0445 50 \u0432\u0438\u0434\u0435\u043E. ",
                h("a", { href: "/videos?tab=mine" }, "\u0412\u0438\u0434\u0435\u043E\u0442\u0435\u043A\u0430")),
            ["cover_video", "avatar_video"].map(key => h("label", null,
                key === "cover_video" ? "Видеообложка" : "Анимированный аватар · Плюс",
                h("select", { value: draft[key], disabled: key === "avatar_video" && !plus, onChange: e => change({ ...draft, [key]: e.currentTarget.value }) },
                    h("option", { value: "" }, "\u041E\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u0444\u043E\u0442\u043E"),
                    draft[key] && !videos.some(x => x.id === draft[key]) && h("option", { value: draft[key] }, "\u0422\u0435\u043A\u0443\u0449\u0435\u0435 \u0432\u0438\u0434\u0435\u043E"),
                    videos.map(v => h("option", { value: v.id },
                        v.title,
                        " \u00B7 ",
                        v.duration_sec,
                        " \u0441"))))),
            h("label", null,
                "\u041C\u0443\u0437\u044B\u043A\u0430\u043B\u044C\u043D\u044B\u0439 \u0441\u0442\u0430\u0442\u0443\u0441",
                h("select", { value: draft.track, onChange: e => change({ ...draft, track: e.currentTarget.value }) },
                    h("option", { value: "" }, "\u0411\u0435\u0437 \u0442\u0440\u0435\u043A\u0430"),
                    view.music && !tracks.some(t => t.id === view.music?.id) && h("option", { value: view.music.id }, view.music.title),
                    tracks.map(t => h("option", { value: t.id },
                        t.artist,
                        " \u00B7 ",
                        t.title)))),
            h(ErrorLine, { error: library.error || error }),
            h("button", { class: "primary", disabled: busy }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043E\u0444\u043E\u0440\u043C\u043B\u0435\u043D\u0438\u0435")));
}
function PreviewCard({ id, mode }) {
    const info = useLoad(() => get(`/users/${id}/showcase?preview=${mode}`), [id, mode]);
    const view = info.data, u = view?.preview;
    if (info.error)
        return h(ErrorLine, { error: info.error });
    if (!view || !u)
        return h(Loading, null);
    return h("div", { "data-showcase": view.settings.theme, class: "showcase-preview" },
        !u.closed && h(ProfileCover, { self: false, id: id, video: view.cover_url }),
        h("div", { class: "showcase-face" },
            h(Avatar, { user: u, size: 96 }),
            view.avatar_url && h(ProfileMotion, { portrait: true, url: view.avatar_url })),
        h("h3", null, fullName(u)),
        h("span", null,
            "@",
            u.username,
            u.presence?.online ? " · в сети" : ""),
        u.closed ? h("p", null, "\u041F\u0440\u043E\u0444\u0438\u043B\u044C \u0437\u0430\u043A\u0440\u044B\u0442") : h(Fragment, null,
            u.status_text && h("p", null, u.status_text),
            u.city && h("p", null, u.city),
            view.music && h(MusicStatus, { track: view.music }),
            view.settings.blocks.map(k => k === "about" && u.about ? h("p", null, u.about) : k === "badges" ? h(ProfileBadges, { view: view }) : null),
            h("strong", null, "\u0414\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u0440\u0430\u0437\u0434\u0435\u043B\u044B"),
            h("p", null, view.sections?.map(k => sectionNames[k]).join(" · ") || "Нет открытых разделов")),
        h("p", null, u.relationship.can_write ? "Можно написать сообщение" : "Сообщения недоступны"),
        !u.closed && mode === "guest" && h(GuestPosts, { key: id, owner: id }),
        h("small", null, "\u041F\u0440\u0435\u0434\u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0448\u0430\u043F\u043A\u0438 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B. \u0414\u043B\u044F \u043A\u0430\u0436\u0434\u043E\u0439 \u0437\u0430\u043F\u0438\u0441\u0438 \u0434\u0435\u0439\u0441\u0442\u0432\u0443\u044E\u0442 \u0435\u0451 \u0441\u043E\u0431\u0441\u0442\u0432\u0435\u043D\u043D\u044B\u0435 \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0432\u0438\u0434\u0438\u043C\u043E\u0441\u0442\u0438."));
}
function ProfileQR() {
    const qr = useLoad(() => fetchBlob("/api/v1/users/me/profile-qr.svg").then(b => b.text()), []);
    const [error, fail] = useState(null);
    return h("div", { class: "showcase-qr" },
        qr.data && h(Fragment, null,
            h("img", { width: "220", height: "220", src: "data:image/svg+xml;charset=utf-8," + encodeURIComponent(qr.data), alt: "QR-\u043A\u043E\u0434 \u043C\u043E\u0435\u0439 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u044B" }),
            h("button", { onClick: () => saveFile("/api/v1/users/me/profile-qr.svg", "socialnet-profile.svg").catch(fail) }, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C SVG")),
        h("p", null, "\u041A\u043E\u0434 \u0432\u0435\u0434\u0451\u0442 \u043D\u0430 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0443 \u043F\u0440\u043E\u0444\u0438\u043B\u044F. \u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u043F\u0440\u0438\u0432\u0430\u0442\u043D\u043E\u0441\u0442\u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u044E\u0442\u0441\u044F."),
        h(ErrorLine, { error: error || qr.error }));
}
function Archive({ kind, day }) {
    const [before, setBefore] = useState([]), [error, fail] = useState(null);
    const cursor = before.at(-1);
    const page = useLoad(async () => ({ cursor, result: await get(`/users/me/memories?kind=${kind}&limit=8&day=${day}${cursor ? "&before=" + cursor : ""}`) }), [cursor, day, kind]);
    const data = { data: page.data?.cursor === cursor ? page.data?.result : undefined, error: page.error, reload: page.reload };
    if (!data.data && !data.error)
        return h(Loading, null);
    const next = data.data?.next_cursor;
    return h("div", null,
        h(ErrorLine, { error: error || data.error }),
        data.data?.items.length === 0 && h("p", { class: "empty" }, "\u0417\u0430 \u044D\u0442\u043E\u0442 \u043F\u0435\u0440\u0438\u043E\u0434 \u043D\u0435\u0442 \u0432\u043E\u0441\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0439."),
        data.data?.items.map(m => h("article", { key: m.id, class: "showcase-memory" },
            h("time", null, new Date(m.created_at).toLocaleDateString("ru", { dateStyle: "long", timeZone: "UTC" })),
            m.photo && h("img", { loading: "lazy", alt: "\u0424\u043E\u0442\u043E \u0438\u0437 \u0430\u0440\u0445\u0438\u0432\u0430", src: m.photo }),
            m.video && h("video", { controls: true, preload: "none", playsInline: true, src: m.video, poster: m.poster }),
            m.text && h("p", null, m.text),
            kind === "posts" ? h("a", { href: "/p/" + m.id }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C") : h("button", { class: "ghost", onClick: () => { if (confirm("Удалить историю из архива навсегда?"))
                    void del("/stories/" + m.id).then(data.reload, fail); } }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0438\u0441\u0442\u043E\u0440\u0438\u044E"))),
        h("div", { class: "row" },
            !!cursor && h("button", { onClick: () => setBefore(before.slice(0, -1)) }, "\u041D\u043E\u0432\u0435\u0435"),
            next && h("button", { onClick: () => setBefore([...before, next]) }, "\u0421\u0442\u0430\u0440\u0448\u0435")));
}
function Memories() {
    const [kind, choose] = useState("posts"), [day, date] = useState(new Date().toISOString().slice(0, 10));
    return h("div", null,
        h("p", null, "\u041B\u0438\u0447\u043D\u044B\u0439 \u0430\u0440\u0445\u0438\u0432. \u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0434\u0435\u043D\u044C, \u0447\u0442\u043E\u0431\u044B \u0443\u0432\u0438\u0434\u0435\u0442\u044C \u0441\u043E\u0431\u044B\u0442\u0438\u044F \u0432 \u044D\u0442\u043E\u0442 \u0434\u0435\u043D\u044C \u0437\u0430 \u043F\u0440\u043E\u0448\u043B\u044B\u0435 \u0433\u043E\u0434\u044B \u043F\u043E UTC."),
        h("div", { class: "row" },
            h("select", { "aria-label": "\u0412\u0438\u0434 \u0432\u043E\u0441\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0439", value: kind, onChange: e => { choose(e.currentTarget.value); date(""); } },
                h("option", { value: "posts" }, "\u041C\u043E\u0438 \u0437\u0430\u043F\u0438\u0441\u0438"),
                h("option", { value: "stories" }, "\u0410\u0440\u0445\u0438\u0432 \u0438\u0441\u0442\u043E\u0440\u0438\u0439")),
            h("input", { "aria-label": "\u0414\u0435\u043D\u044C \u0432\u043E\u0441\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u0439", type: "date", value: day, onChange: e => date(e.currentTarget.value) }),
            h("button", { onClick: () => date("") }, "\u0412\u0441\u0435 \u0434\u0430\u0442\u044B")),
        h(Archive, { key: day + kind, kind: kind, day: day.slice(5) }));
}
const panels = { design: "Оформление", preview: "Как видят другие", memories: "Машина времени", qr: "QR-код" };
export function ShowcaseActions({ id, plus, view, reload }) {
    const [panel, set] = useState(""), [mode, choose] = useState("guest");
    const dialog = useRef(null);
    useEffect(() => { if (panel)
        dialog.current?.showModal(); }, [panel]);
    return h("div", { class: "showcase-actions" },
        Object.entries(panels).map(([key, title]) => h("button", { class: "ghost", onClick: () => set(key) }, title)),
        panel && h("dialog", { class: "showcase-dialog", "aria-label": panels[panel], ref: dialog, onClose: () => set("") },
            h("header", null,
                h("h2", null, panels[panel]),
                h("button", { "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C", onClick: () => dialog.current?.close() }, "\u00D7")),
            panel === "design" ? h(Editor, { id: id, plus: plus, view: view, onSave: () => { reload(); dialog.current?.close(); } }) : panel === "memories" ? h(Memories, null) : panel === "qr" ? h(ProfileQR, null) : h(Fragment, null,
                h("label", null,
                    "\u041F\u043E\u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u043A\u0430\u043A",
                    h("select", { value: mode, onChange: e => choose(e.currentTarget.value) },
                        h("option", { value: "guest" }, "\u041F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044C \u0432\u043D\u0435 \u0434\u0440\u0443\u0437\u0435\u0439"),
                        h("option", { value: "friend" }, "\u0414\u0440\u0443\u0433"))),
                h(PreviewCard, { key: mode, id: id, mode: mode }))));
}

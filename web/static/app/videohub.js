import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post, put, del } from "./api.js";
import { Avatar, Empty, ErrorLine, Loading, duration } from "./ui.js";
import { Video } from "./posts.js";
import { VideosPage } from "./uploads.js";
import { VideoHistory } from "./videohistory.js";
import { Icon } from "./shellparts.js";
import { navigate, usePath } from "./router.js";
export function VideoHub({ userId }) {
    const path = usePath(), params = new URLSearchParams(path.split("?")[1] ?? ""), requested = params.get("tab") ?? "all";
    const tab = ["all", "subscriptions", "saved", "history", "mine"].includes(requested) ? requested : "all";
    const [q, setQ] = useState(""), [search, setSearch] = useState(""), [topic, setTopic] = useState("");
    const [selected, setSelected] = useState(null), [error, setError] = useState(null), [saved, setSaved] = useState({}), [saving, setSaving] = useState(false), [revision, setRevision] = useState(0);
    const dialog = useRef(null);
    const direct = params.get("video");
    useEffect(() => {
        let alive = true;
        setSelected(null);
        setError(null);
        if (!direct) {
            dialog.current?.close();
            return;
        }
        if (!/^[0-9a-f-]{36}$/i.test(direct)) {
            setError(new Error("Некорректная ссылка на видео"));
            return;
        }
        void get(`/videos/${direct}`).then(v => { if (!alive)
            return; if (v.status && v.status !== "ready") {
            setError(new Error("Видео ещё не готово к просмотру"));
            return;
        } setSelected(v); }, e => { if (alive)
            setError(e); });
        return () => { alive = false; };
    }, [direct]);
    function open(v) { const next = new URLSearchParams(params); next.set("video", v.id); navigate(`/videos?${next}`); }
    function closed() { setSelected(null); if (direct) {
        const next = new URLSearchParams(params);
        next.delete("video");
        navigate(`/videos${next.size ? "?" + next : ""}`);
    } }
    useEffect(() => { if (!selected)
        return; let alive = true; dialog.current?.showModal(); void get(`/videos/${selected.id}/saved`).then(data => { if (alive)
        setSaved(old => ({ ...old, [selected.id]: data.saved })); }, e => { if (alive)
        setError(e); }); return () => { alive = false; }; }, [selected]);
    async function save(v) { if (saving)
        return; setSaving(true); setError(null); try {
        const remove = saved[v.id];
        if (remove === undefined)
            return;
        if (remove)
            await del(`/videos/${v.id}/saved`);
        else
            await put(`/videos/${v.id}/saved`, {});
        setSaved(old => ({ ...old, [v.id]: !remove }));
        setRevision(old => old + 1);
    }
    catch (e) {
        setError(e);
    }
    finally {
        setSaving(false);
    } }
    return h("section", { class: "video-hub" },
        h("header", { class: "hub-heading" },
            h("div", null,
                h("span", { class: "eyebrow" }, "\u0421\u041C\u041E\u0422\u0420\u0418\u0422\u0415 \u0418 \u041E\u0422\u041A\u0420\u042B\u0412\u0410\u0419\u0422\u0415"),
                h("h1", null, "\u0412\u0438\u0434\u0435\u043E"),
                h("p", { class: "muted" }, "\u041F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438 \u0430\u0432\u0442\u043E\u0440\u043E\u0432, \u0432\u0430\u0448\u0438 \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438 \u0438 \u043B\u044E\u0431\u0438\u043C\u044B\u0435 \u0432\u0438\u0434\u0435\u043E")),
            h("a", { class: "primary", href: "/videos?tab=mine" },
                h(Icon, { name: "upload" }),
                "\u041C\u043E\u0438 \u0432\u0438\u0434\u0435\u043E")),
        h("nav", { class: "hub-tabs", "aria-label": "\u0420\u0430\u0437\u0434\u0435\u043B\u044B \u0432\u0438\u0434\u0435\u043E" }, [["all", "Главная"], ["subscriptions", "Подписки"], ["saved", "Смотреть позже"], ["history", "История"], ["mine", "Мои видео"]].map(([id, label]) => h("button", { class: tab === id ? "active" : "", "aria-pressed": tab === id, onClick: () => navigate(`/videos?tab=${id}`) }, label))),
        h(ErrorLine, { error: error }),
        tab === "mine" ? h(VideosPage, { userId: userId }) : tab === "history" ? h(VideoHistory, null) : h(Fragment, null,
            h("form", { class: "hub-search", onSubmit: e => { e.preventDefault(); setSearch(q.trim()); } },
                h(Icon, { name: "search" }),
                h("input", { "aria-label": "\u041F\u043E\u0438\u0441\u043A \u0432\u0438\u0434\u0435\u043E", maxLength: 64, placeholder: "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0432\u0438\u0434\u0435\u043E \u0438\u043B\u0438 \u0442\u0435\u043A\u0441\u0442 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438", value: q, onInput: e => setQ(e.currentTarget.value) }),
                h("button", { class: "ghost" }, "\u041D\u0430\u0439\u0442\u0438")),
            h("nav", { class: "hub-topics", "aria-label": "\u0422\u0435\u043C\u044B \u0432\u0438\u0434\u0435\u043E" }, ["", "музыка", "путешествия", "технологии", "спорт", "игры"].map(t => h("button", { "aria-pressed": topic === t, onClick: () => setTopic(t) }, t || "Все темы"))),
            h(VideoFeed, { key: `${revision}:${tab}:${search}:${topic}:${params.get("author") ?? ""}`, mode: tab, search: search, topic: topic, author: params.get("author") ?? "", open: open })),
        h("dialog", { class: "video-viewer hub-viewer", ref: dialog, "aria-label": "\u041F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0432\u0438\u0434\u0435\u043E", onClose: closed, onClick: e => { if (e.target === e.currentTarget)
                dialog.current?.close(); } },
            h("button", { class: "music-dialog-close", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0432\u0438\u0434\u0435\u043E", onClick: () => dialog.current?.close() }, "\u00D7"),
            selected && h(Fragment, null,
                h(Video, { key: selected.id, src: selected.hls_url, mp4: selected.mp4_url, poster: selected.poster_url, title: selected.title, onPlay: () => { void post(`/videos/${selected.id}/view`).catch(setError); } }),
                h("div", { class: "hub-viewer-actions" },
                    h("h2", null, selected.title),
                    h("button", { class: "ghost", disabled: saving || saved[selected.id] === undefined, onClick: () => void save(selected) }, (saved[selected.id] ?? tab === "saved") ? "Убрать из сохранённого" : "Смотреть позже")),
                h(ErrorLine, { error: error }))));
}
function VideoFeed({ mode, search, topic, author, open }) {
    const [items, setItems] = useState([]), [next, setNext] = useState(null), [loading, setLoading] = useState(true), [error, setError] = useState(null);
    const alive = useRef(true), pending = useRef(false);
    async function load(before) { if (pending.current)
        return; pending.current = true; setLoading(true); setError(null); try {
        const data = await get(`/video-feed?mode=${mode}&q=${encodeURIComponent(search)}&topic=${encodeURIComponent(topic)}${author ? `&author=${encodeURIComponent(author)}` : ""}${before ? `&before=${before}` : ""}&limit=24`);
        if (alive.current) {
            setItems(old => before ? [...old, ...data.items] : data.items);
            setNext(data.next_cursor);
        }
    }
    catch (e) {
        if (alive.current)
            setError(e);
    }
    finally {
        pending.current = false;
        if (alive.current)
            setLoading(false);
    } }
    useEffect(() => { void load(); return () => { alive.current = false; }; }, []);
    const seen = new Set();
    return h(Fragment, null,
        h(ErrorLine, { error: error }),
        h("div", { class: "video-grid hub-video-grid" }, items.flatMap(p => p.videos.filter(v => { if (seen.has(v.id))
            return false; seen.add(v.id); return true; }).map(v => h("article", { class: "video-card", key: v.id },
            h("button", { class: "video-thumbnail", onClick: () => open(v), "aria-label": `Смотреть: ${v.title}` },
                h("img", { src: v.poster_url, loading: "lazy", alt: "" }),
                h("span", { class: "video-play", "aria-hidden": "true" }, "\u25B6"),
                h("span", { class: "video-duration" }, duration(v.duration_sec))),
            h("div", { class: "hub-video-caption" },
                h("a", { href: `/videos?author=${p.author.id}`, "aria-label": "\u0412\u0438\u0434\u0435\u043E \u0430\u0432\u0442\u043E\u0440\u0430" },
                    h(Avatar, { user: p.author, size: 36 })),
                h("div", null,
                    h("button", { class: "link hub-video-title", onClick: () => open(v) }, v.title),
                    h("a", { class: "muted", href: p.community ? `/c/${p.community.slug}` : `/u/${p.author.username}` }, p.community?.name ?? `${p.author.first_name} ${p.author.last_name}`),
                    h("a", { class: "muted", href: `/p/${p.id}` }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044E"))))))),
        loading && h(Loading, null),
        !loading && !error && !items.length && h(Empty, null, mode === "saved" ? "Сохраните видео кнопкой «Смотреть позже» в плеере." : mode === "subscriptions" ? "У ваших подписок пока нет видео. Откройте главную или найдите сообщество по интересам." : "По этим условиям пока нет опубликованных видео. Попробуйте другую тему или поиск."),
        !loading && (next !== null || error) && h("button", { class: "ghost", onClick: () => void load(next ?? undefined) }, error ? "Повторить" : "Показать ещё"));
}

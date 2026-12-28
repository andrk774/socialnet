import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post, put, del } from "./api.js";
import { Avatar, Empty, ErrorLine, Loading, duration } from "./ui.js";
import { JourneyPlayer } from "./videojourney.js";
import { ClipEditor } from "./clipeditor.js";
import { VideoDetails } from "./videodetails.js";
import { VideosPage } from "./uploads.js";
import { FeedPreferences, reasonText } from "./feedprefs.js";
import { VideoHistory } from "./videohistory.js";
import { Icon } from "./shellparts.js";
import { navigate, usePath } from "./router.js";
import { useLocale } from "./i18n.js";
import { Cinema } from "./cinema.js";
export function VideoHub({ userId }) {
    const path = usePath(), params = new URLSearchParams(path.split("?")[1] ?? ""), requested = params.get("tab") ?? "all";
    const english = useLocale() === "en";
    const tab = params.get("cinema") === "1" ? "cinema" : ["all", "recommended", "subscriptions", "saved", "history", "mine"].includes(requested) ? requested : "all";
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
    function open(v) { const next = new URLSearchParams(params); next.delete("t"); next.set("video", v.id); navigate(`/videos?${next}`); }
    function closed() { setSelected(null); if (direct) {
        const next = new URLSearchParams(params);
        next.delete("video");
        next.delete("t");
        navigate(`/videos${next.size ? "?" + next : ""}`);
    } }
    useEffect(() => { if (!selected)
        return; let alive = true; dialog.current?.showModal(); dialog.current?.scrollTo(0, 0); void get(`/videos/${selected.id}/saved`).then(data => { if (alive)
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
        h("nav", { class: "hub-tabs", "aria-label": "\u0420\u0430\u0437\u0434\u0435\u043B\u044B \u0432\u0438\u0434\u0435\u043E" }, [["all", "Главная"], ["recommended", "Для вас"], ["cinema", english ? "Cinema" : "Кино"], ["subscriptions", "Подписки"], ["saved", "Смотреть позже"], ["history", "История"], ["mine", "Мои видео"]].map(([id, label]) => h("button", { class: tab === id ? "active" : "", "aria-pressed": tab === id, onClick: () => navigate(id === "cinema" ? "/videos?cinema=1" : `/videos?tab=${id}`) }, label))),
        h(ErrorLine, { error: error }),
        tab === "cinema" ? h(Cinema, { country: params.get("country"), english: english }) : tab === "mine" ? h(Fragment, null,
            h(ClipEditor, { userId: userId }),
            h(VideosPage, { userId: userId })) : tab === "history" ? h(VideoHistory, null) : h(Fragment, null,
            h("form", { class: "hub-search", onSubmit: e => { e.preventDefault(); setSearch(q.trim()); } },
                h(Icon, { name: "search" }),
                h("input", { "aria-label": "\u041F\u043E\u0438\u0441\u043A \u0432\u0438\u0434\u0435\u043E", maxLength: 64, placeholder: "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0432\u0438\u0434\u0435\u043E \u0438\u043B\u0438 \u0442\u0435\u043A\u0441\u0442 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438", value: q, onInput: e => setQ(e.currentTarget.value) }),
                h("button", { class: "ghost" }, "\u041D\u0430\u0439\u0442\u0438")),
            h("nav", { class: "hub-topics", "aria-label": "\u0422\u0435\u043C\u044B \u0432\u0438\u0434\u0435\u043E" }, ["", "музыка", "путешествия", "технологии", "спорт", "игры"].map(t => h("button", { "aria-pressed": topic === t, onClick: () => setTopic(t) }, t || "Все темы"))),
            tab === "recommended" && h("details", { class: "video-recommendation-settings" },
                h("summary", null, "\u041A\u0430\u043A \u043F\u043E\u0434\u043E\u0431\u0440\u0430\u043D\u044B \u0432\u0438\u0434\u0435\u043E \u0438 \u043A\u0430\u043A \u0438\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0438"),
                h("p", null, "\u0423\u0447\u0438\u0442\u044B\u0432\u0430\u0435\u043C \u0432\u0430\u0448\u0438 \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u044B, \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438, \u0438\u0441\u0442\u043E\u0440\u0438\u044E \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u0430 \u0438 \u00AB\u0421\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u043F\u043E\u0437\u0436\u0435\u00BB. \u0412 \u043A\u0430\u0436\u0434\u043E\u0439 \u0433\u0440\u0443\u043F\u043F\u0435 \u0441\u0432\u0435\u0436\u0438\u0445 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0439 \u0447\u0435\u0440\u0435\u0434\u0443\u0435\u043C \u0430\u0432\u0442\u043E\u0440\u043E\u0432. \u0422\u0435\u043C\u044B \u0438 \u0441\u043A\u0440\u044B\u0442\u044B\u0435 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438 \u043E\u0431\u0449\u0438\u0435 \u0441 \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u044F\u043C\u0438 \u0432 \u043B\u0435\u043D\u0442\u0435."),
                h(FeedPreferences, { onSaved: () => setRevision(n => n + 1) })),
            h(VideoFeed, { key: `${revision}:${tab}:${search}:${topic}:${params.get("author") ?? ""}`, mode: tab, search: search, topic: topic, author: params.get("author") ?? "", open: open })),
        h("dialog", { class: "video-viewer hub-viewer", ref: dialog, "aria-label": "\u041F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0432\u0438\u0434\u0435\u043E", onClose: closed, onClick: e => { if (e.target === e.currentTarget)
                dialog.current?.close(); } },
            h("button", { class: "music-dialog-close", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0432\u0438\u0434\u0435\u043E", onClick: () => dialog.current?.close() }, "\u00D7"),
            selected && h(Fragment, null,
                h(JourneyPlayer, { key: selected.id, selected: selected, start: Number(params.get("t")), open: open, onView: () => { void post(`/videos/${selected.id}/view`).catch(setError); } }),
                h(VideoDetails, { key: selected.id, player: () => dialog.current?.querySelector(".video-journey .video-stage video") ?? null, length: selected.duration_sec, id: selected.id, saved: saved[selected.id], saving: saving, onSave: () => void save(selected) }),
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
    const [hidden, setHidden] = useState([]);
    const [updating, setUpdating] = useState(false), [feedbackError, setFeedbackError] = useState(null);
    async function hide(id, exclude) {
        if (updating)
            return;
        setFeedbackError(null);
        setUpdating(true);
        try {
            const url = `/posts/${id}/recommendation-hide`;
            if (exclude)
                await put(url, {});
            else
                await del(url);
            if (alive.current)
                setHidden(ids => exclude ? [...ids, id] : ids.filter(x => x !== id));
        }
        catch (e) {
            if (alive.current)
                setFeedbackError(e);
        }
        finally {
            if (alive.current)
                setUpdating(false);
        }
    }
    const [filter, setFilter] = useState("");
    const source = (p) => p.community ? "c" + p.community.id : "u" + p.author.id;
    const authors = new Map(items.map(p => [source(p), p.community?.name ?? [p.author.first_name, p.author.last_name].join(" ")]));
    const seen = new Set();
    return h(Fragment, null,
        h(ErrorLine, { page: !items.length && error ? "video" : undefined, error: error || feedbackError }),
        mode === "subscriptions" && authors.size > 0 && h("nav", { "aria-label": "\u0412\u0438\u0434\u0435\u043E \u043F\u043E \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0430\u043C", class: "video-creators" },
            h("button", { class: "chip", "aria-pressed": !filter, onClick: () => setFilter("") }, "\u0412\u0441\u0435 \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438"),
            Array.from(authors, ([id, name]) => h("button", { key: id, class: "chip", "aria-pressed": filter === id, onClick: () => setFilter(id) }, name))),
        h("div", { class: "video-grid hub-video-grid" }, items.filter(p => !filter || source(p) === filter).flatMap(p => hidden.includes(p.id) ?
            [h("article", { key: p.id, class: "video-card video-recommendation-undo", role: "status" },
                    h("p", null, "\u041F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044F \u0441\u043A\u0440\u044B\u0442\u0430 \u0438\u0437 \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0439 \u043B\u0435\u043D\u0442\u044B \u0438 \u0432\u0438\u0434\u0435\u043E."),
                    h("button", { class: "link", disabled: updating, onClick: () => void hide(p.id, false) }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C"))] : p.videos.filter(v => { if (seen.has(v.id))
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
                    h("a", { class: "muted", href: `/p/${p.id}` }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044E"),
                    mode === "recommended" && h(Fragment, null,
                        p.recommendation_reason && h("small", null, reasonText(p.recommendation_reason)),
                        h("button", { class: "link", disabled: updating, onClick: () => void hide(p.id, true) }, "\u0421\u043A\u0440\u044B\u0442\u044C \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044E \u0438\u0437 \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0439")))))))),
        loading && h(Loading, null),
        !loading && !error && !items.length && h(Empty, null, mode === "saved" ? "Сохраните видео кнопкой «Смотреть позже» в плеере." : mode === "subscriptions" ? "У ваших подписок пока нет видео. Откройте главную или найдите сообщество по интересам." : "По этим условиям пока нет опубликованных видео. Попробуйте другую тему или поиск."),
        !loading && (next !== null || error) && h("button", { class: "ghost", onClick: () => void load(next ?? undefined) }, error ? "Повторить" : "Показать ещё"));
}

import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, post, put, del } from "./api.js";
import { Avatar, Empty, ErrorLine, Loading, duration, useLoad } from "./ui.js";
import { JourneyPlayer, VideoSwitcher } from "./videojourney.js";
import { ClipEditor } from "./clipeditor.js";
import { VideoDetails } from "./videodetails.js";
import { VideosPage } from "./uploads.js";
import { FeedPreferences, reasonText } from "./feedprefs.js";
import { VideoHistory } from "./videohistory.js";
import { Icon } from "./shellparts.js";
import { useLocale } from "./i18n.js";
import { navigate, usePath } from "./router.js";
const playable = (v) => (!v.status || v.status === "ready") && !!(v.mp4_url || v.hls_url);
const validId = (value) => /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
export function VideoHub({ userId }) {
    const path = usePath(), params = new URLSearchParams(path.split("?")[1] ?? ""), requested = params.get("tab") ?? "all";
    const tab = ["all", "recommended", "subscriptions", "saved", "history", "mine"].includes(requested) ? requested : "all";
    const [q, setQ] = useState(""), [search, setSearch] = useState(""), [topic, setTopic] = useState("");
    const [selected, setSelected] = useState(null), [error, setError] = useState(null), [saved, setSaved] = useState({}), [saving, setSaving] = useState(false), [revision, setRevision] = useState(0);
    const en = useLocale() === "en";
    const dialog = useRef(null);
    const direct = params.get("video")?.toLowerCase() || "";
    const [reload, retry] = useState(0), [loadError, setLoadError] = useState(null);
    const [queue, setQueue] = useState({ items: [], busy: true });
    const [savedError, setSavedError] = useState(null), [savedAttempt, retrySaved] = useState(0);
    const [first, setFirst] = useState(null);
    const current = selected?.id === direct ? selected : null;
    // Only fall back to recommendations for an unfiltered direct link. Never
    // mix the user's saved list, history or search results with another feed.
    const suggest = !!direct && tab === "all" && !search && !topic && !params.get("author") &&
        !queue.busy && !queue.more && !queue.retry && queue.items.length < 2 &&
        (!queue.items.length || queue.items[0].id === (first?.id ?? direct));
    const extra = useLoad(() => suggest ? get("/video-feed?mode=recommended&limit=12") : Promise.resolve(null), [suggest]);
    const combined = new Map();
    if (first && !queue.items.some(v => v.id === first.id))
        combined.set(first.id, first);
    queue.items.forEach(v => combined.set(v.id, v));
    if (suggest)
        extra.data?.items.forEach(p => p.videos.filter(playable).forEach(v => combined.set(v.id, v)));
    const items = Array.from(combined.values());
    useEffect(() => {
        let alive = true;
        setSelected(null);
        setError(null);
        setLoadError(null);
        if (!direct) {
            setFirst(null);
            dialog.current?.close();
            return;
        }
        if (!dialog.current?.open)
            dialog.current?.showModal();
        dialog.current?.scrollTo(0, 0);
        if (!validId(direct)) {
            setLoadError(new ApiError(422, "invalid_video_link", en ? "Invalid video link" : "Некорректная ссылка на видео"));
            return;
        }
        void get(`/videos/${direct}`).then(v => {
            if (!alive)
                return;
            if (v.id !== direct || !playable(v)) {
                setLoadError(new ApiError(409, "video_unavailable", en ? "Video is unavailable" : "Видео пока недоступно для просмотра"));
                return;
            }
            setFirst(old => old ?? v);
            setSelected(v);
        }, e => { if (alive)
            setLoadError(e); });
        return () => { alive = false; };
    }, [direct, reload]);
    function open(v, start = 0) {
        const next = new URLSearchParams(params);
        next.delete("t");
        if (start > 0)
            next.set("t", String(start));
        next.set("video", v.id);
        navigate(`/videos?${next}`);
    }
    function closed() {
        if (dialog.current?.open || !direct)
            return;
        const next = new URLSearchParams(params);
        next.delete("video");
        next.delete("t");
        navigate(`/videos${next.size ? "?" + next : ""}`);
    }
    useEffect(() => {
        setSavedError(null);
        if (!current)
            return;
        let alive = true;
        void get(`/videos/${current.id}/saved`).then(data => {
            if (alive)
                setSaved(old => ({ ...old, [current.id]: data.saved }));
        }, e => { if (alive)
            setSavedError(e); });
        return () => { alive = false; };
    }, [current, savedAttempt]);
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
        if (tab === "saved")
            setRevision(old => old + 1);
    }
    catch (e) {
        if (new URLSearchParams(location.search).get("video") === v.id)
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
        h("nav", { class: "hub-tabs", "aria-label": "\u0420\u0430\u0437\u0434\u0435\u043B\u044B \u0432\u0438\u0434\u0435\u043E" }, [["all", "Главная"], ["recommended", "Для вас"], ["subscriptions", "Подписки"], ["saved", "Смотреть позже"], ["history", "История"], ["mine", "Мои видео"]].map(([id, label]) => h("button", { class: tab === id ? "active" : "", "aria-pressed": tab === id, onClick: () => navigate(`/videos?tab=${id}`) }, label))),
        !direct && h(ErrorLine, { error: error }),
        tab === "mine" ? h(Fragment, null,
            h(ClipEditor, { userId: userId }),
            h(VideosPage, { userId: userId, open: open, onQueue: setQueue })) : tab === "history" ? h(VideoHistory, { open: open, onQueue: setQueue }) : h(Fragment, null,
            h("form", { class: "hub-search", onSubmit: e => { e.preventDefault(); setSearch(q.trim()); } },
                h(Icon, { name: "search" }),
                h("input", { "aria-label": "\u041F\u043E\u0438\u0441\u043A \u0432\u0438\u0434\u0435\u043E", maxLength: 64, placeholder: "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0432\u0438\u0434\u0435\u043E \u0438\u043B\u0438 \u0442\u0435\u043A\u0441\u0442 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438", value: q, onInput: e => setQ(e.currentTarget.value) }),
                h("button", { class: "ghost" }, "\u041D\u0430\u0439\u0442\u0438")),
            h("nav", { class: "hub-topics", "aria-label": "\u0422\u0435\u043C\u044B \u0432\u0438\u0434\u0435\u043E" }, ["", "музыка", "путешествия", "технологии", "спорт", "игры"].map(t => h("button", { "aria-pressed": topic === t, onClick: () => setTopic(t) }, t || "Все темы"))),
            tab === "recommended" && h("details", { class: "video-recommendation-settings" },
                h("summary", null, "\u041A\u0430\u043A \u043F\u043E\u0434\u043E\u0431\u0440\u0430\u043D\u044B \u0432\u0438\u0434\u0435\u043E \u0438 \u043A\u0430\u043A \u0438\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0438"),
                h("p", null, "\u0423\u0447\u0438\u0442\u044B\u0432\u0430\u0435\u043C \u0432\u0430\u0448\u0438 \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u044B, \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438, \u0438\u0441\u0442\u043E\u0440\u0438\u044E \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u0430 \u0438 \u00AB\u0421\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u043F\u043E\u0437\u0436\u0435\u00BB. \u0412 \u043A\u0430\u0436\u0434\u043E\u0439 \u0433\u0440\u0443\u043F\u043F\u0435 \u0441\u0432\u0435\u0436\u0438\u0445 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0439 \u0447\u0435\u0440\u0435\u0434\u0443\u0435\u043C \u0430\u0432\u0442\u043E\u0440\u043E\u0432. \u0422\u0435\u043C\u044B \u0438 \u0441\u043A\u0440\u044B\u0442\u044B\u0435 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438 \u043E\u0431\u0449\u0438\u0435 \u0441 \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u044F\u043C\u0438 \u0432 \u043B\u0435\u043D\u0442\u0435."),
                h(FeedPreferences, { onSaved: () => setRevision(n => n + 1) })),
            h(VideoFeed, { key: `${revision}:${tab}:${search}:${topic}:${params.get("author") ?? ""}`, mode: tab, search: search, topic: topic, author: params.get("author") ?? "", open: open, onQueue: setQueue })),
        h("dialog", { class: "video-viewer hub-viewer", ref: dialog, "aria-label": en ? "Watch video" : "Просмотр видео", onClose: closed, onClick: e => {
                if (e.target === e.currentTarget && e.target instanceof HTMLDialogElement) {
                    const box = e.target.getBoundingClientRect();
                    if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
                        e.target.close();
                }
            } },
            h("header", { class: "watch-header" },
                h("span", null, en ? "Video" : "Видео"),
                current && items.length > 1 && items.some(v => v.id === direct) && h("small", null,
                    items.findIndex(v => v.id === direct) + 1,
                    " / ",
                    items.length),
                h("button", { class: "music-dialog-close", "aria-label": en ? "Close video" : "Закрыть видео", onClick: () => dialog.current?.close() }, "\u00D7")),
            direct && h(Fragment, null,
                current ? h(JourneyPlayer, { key: direct, selected: current, start: Number(params.get("t")), onView: () => { void post(`/videos/${direct}/view`).catch(e => { if (new URLSearchParams(location.search).get("video") === direct)
                        setError(e); }); } }) :
                    h("div", { class: "watch-loading" }, loadError ? h("div", { role: "alert" },
                        h(ErrorLine, { error: loadError }),
                        validId(direct) && h("button", { class: "ghost", onClick: () => retry(n => n + 1) }, en ? "Try again" : "Повторить загрузку")) : h(Loading, null)),
                h(VideoSwitcher, { items: items, id: direct, open: open, more: queue.more, busy: queue.busy || (suggest && !extra.data && !extra.error), retry: suggest && extra.error ? extra.reload : queue.retry }),
                current && !!savedError && h("button", { class: "ghost", onClick: () => retrySaved(n => n + 1) }, en ? "Retry loading Watch later" : "Повторить загрузку «Смотреть позже»"),
                current && h(VideoDetails, { key: direct, player: () => dialog.current?.querySelector(".video-journey .video-stage video") ?? null, length: current.duration_sec, id: direct, saved: saved[direct], saving: saving, onSave: () => void save(current) }),
                h(ErrorLine, { error: error }))));
}
function VideoFeed({ mode, search, topic, author, open, onQueue }) {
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
    const seen = new Set(items.filter(p => hidden.includes(p.id)).flatMap(p => p.videos.map(v => v.id)));
    const visible = items.filter(p => !filter || source(p) === filter);
    const entries = visible.map(p => ({ p, videos: hidden.includes(p.id) ? [] : p.videos.filter(v => {
            if (!playable(v) || seen.has(v.id))
                return false;
            seen.add(v.id);
            return true;
        }) }));
    useEffect(() => {
        const more = next != null ? () => void load(next) : undefined;
        onQueue({ items: entries.flatMap(row => row.videos), busy: loading, more, retry: error ? () => void load(next ?? undefined) : undefined });
    }, [items, hidden, filter, next, loading, error]);
    return h(Fragment, null,
        h(ErrorLine, { page: !items.length && error ? "video" : undefined, error: error || feedbackError }),
        mode === "subscriptions" && authors.size > 0 && h("nav", { "aria-label": "\u0412\u0438\u0434\u0435\u043E \u043F\u043E \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0430\u043C", class: "video-creators" },
            h("button", { class: "chip", "aria-pressed": !filter, onClick: () => setFilter("") }, "\u0412\u0441\u0435 \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438"),
            Array.from(authors, ([id, name]) => h("button", { key: id, class: "chip", "aria-pressed": filter === id, onClick: () => setFilter(id) }, name))),
        h("div", { class: "video-grid hub-video-grid" }, entries.flatMap(({ p, videos }) => hidden.includes(p.id) ?
            [h("article", { key: p.id, class: "video-card video-recommendation-undo", role: "status" },
                    h("p", null, "\u041F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044F \u0441\u043A\u0440\u044B\u0442\u0430 \u0438\u0437 \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0439 \u043B\u0435\u043D\u0442\u044B \u0438 \u0432\u0438\u0434\u0435\u043E."),
                    h("button", { class: "link", disabled: updating, onClick: () => void hide(p.id, false) }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C"))] : videos.map(v => h("article", { class: "video-card", key: v.id },
            h("button", { class: "video-thumbnail", onClick: () => open(v), "aria-label": `Смотреть: ${v.title}` },
                v.poster_url && h("img", { src: v.poster_url, loading: "lazy", alt: "", onError: e => e.currentTarget.hidden = true }),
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
        !loading && !error && !seen.size && !hidden.length && h(Empty, null, mode === "saved" ? "Сохраните видео кнопкой «Смотреть позже» в плеере." : mode === "subscriptions" ? "У ваших подписок пока нет видео. Откройте главную или найдите сообщество по интересам." : "По этим условиям пока нет опубликованных видео. Попробуйте другую тему или поиск."),
        !loading && (next != null || error) && h("button", { class: "ghost", onClick: () => void load(next ?? undefined) }, error ? "Повторить" : "Показать ещё"));
}

import { transcript } from "./videopanel.js";
import { TvOutput } from "./tvoutput.js";
import { Credit } from "./studio.js";
import { similarClips } from "./clipranking.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useLayoutEffect, useRef, useState, useMemo } from "../vendor/preact/hooks.js";
import { del, fullName, get, post, put } from "./api.js";
import { Avatar, ErrorLine, RichText, Time, UserLink, duration } from "./ui.js";
import { Icon } from "./shellparts.js";
import { ActionMark, Comments } from "./posts.js";
import { FollowSource } from "./videojourney.js";
import { FeedPreferences, reasonText } from "./feedprefs.js";
import { navigate, usePath } from "./router.js";
const modes = [["all", "Для вас"], ["subscriptions", "Подписки"], ["friends", "Друзья"], ["mine", "Мои клипы"], ["search", "Поиск клипов"]];
const count = (n) => new Intl.NumberFormat("ru", { notation: "compact", maximumFractionDigits: 1 }).format(n);
export function ClipsPage() {
    const path = usePath(), params = new URLSearchParams(path.split("?")[1] ?? "");
    const requested = params.get("mode") ?? "all", mode = modes.some(([id]) => id === requested) ? requested : "all";
    const search = params.get("q") ?? "", [draft, setDraft] = useState(search);
    useEffect(() => setDraft(search), [search]);
    const [revision, refresh] = useState(0);
    const navigation = h("nav", { class: "clips-tabs", "aria-label": "\u0420\u0430\u0437\u0434\u0435\u043B\u044B \u043A\u043B\u0438\u043F\u043E\u0432" }, modes.map(([id, label]) => h("a", { href: `/clips?mode=${id}`, "aria-current": mode === id ? "page" : undefined }, label)));
    return h("section", { class: "clips-page", "aria-label": "\u041A\u043B\u0438\u043F\u044B" },
        h("header", { class: "clips-header" },
            h("a", { class: "clips-home", href: "/", "aria-label": "\u041D\u0430\u0437\u0430\u0434 \u0432 \u043B\u0435\u043D\u0442\u0443" },
                h(Icon, { name: "chevron" })),
            h("div", null,
                h("span", { class: "clips-eyebrow" }, "\u041A\u041E\u0420\u041E\u0422\u041A\u041E \u041E \u0413\u041B\u0410\u0412\u041D\u041E\u041C"),
                h("h1", null, "\u041A\u043B\u0438\u043F\u044B")),
            h("a", { class: "clips-publish", href: "/videos?tab=mine&create=clip", "aria-label": "\u041E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u0442\u044C \u043A\u043B\u0438\u043F" },
                h(Icon, { name: "plus" }),
                h("span", null, "\u041E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u0442\u044C"))),
        h("nav", { class: "clips-mobile-nav", "aria-label": "\u0420\u0430\u0437\u0434\u0435\u043B\u044B \u043A\u043B\u0438\u043F\u043E\u0432" }, modes.map(([id, label], i) => h("a", { key: id, href: `/clips?mode=${id}`, "aria-label": label, title: label, "aria-current": mode === id ? "page" : undefined }, i === 0 ? "Клипы" : i === 1 ? h(Fragment, null,
            h("span", null, "\u041F\u043E\u0434\u043F\u0438\u0441\u043A\u0438"),
            h(Icon, { name: "people" })) : h(Icon, { name: id === "friends" ? "heart" : id === "mine" ? "profile" : "search" })))),
        mode === "search" && h("form", { class: "clips-search", onSubmit: e => { e.preventDefault(); navigate(`/clips?mode=search&q=${encodeURIComponent(draft.trim())}`); } },
            h(Icon, { name: "search" }),
            h("input", { type: "search", "aria-label": "\u041F\u043E\u0438\u0441\u043A \u043A\u043B\u0438\u043F\u043E\u0432", placeholder: "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u043A\u043B\u0438\u043F\u0430 \u0438\u043B\u0438 \u0442\u0435\u043A\u0441\u0442 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438", maxLength: 64, value: draft, onInput: e => setDraft(e.currentTarget.value) }),
            h("button", { type: "submit" }, "\u041D\u0430\u0439\u0442\u0438")),
        h(ClipsFeed, { key: `${mode}:${search}:${revision}`, refresh: () => refresh(v => v + 1), mode: mode, search: search, navigation: navigation }));
}
// The server ranks only the visible short videos, preserving the chronological cursor.
async function clipPage(mode, search, cursor) {
    const before = cursor === undefined ? "" : `&before=${cursor}`;
    const rank = mode === "all" && !search ? "&rank=watch" : "";
    return get(`/clips?limit=10&mode=${mode === "search" ? "all" : mode}&q=${encodeURIComponent(search)}${rank}${before}`);
}
function useNextClipMetadata() {
    const net = navigator.connection;
    const eligible = () => !document.hidden && navigator.onLine && !net?.saveData && net?.type !== "cellular"
        && !["slow-2g", "2g", "3g"].includes(net?.effectiveType ?? "");
    const [enabled, setEnabled] = useState(eligible);
    useEffect(() => {
        const update = () => setEnabled(eligible());
        document.addEventListener("visibilitychange", update);
        net?.addEventListener("change", update);
        window.addEventListener("offline", update);
        window.addEventListener("online", update);
        return () => {
            document.removeEventListener("visibilitychange", update);
            net?.removeEventListener("change", update);
            window.removeEventListener("offline", update);
            window.removeEventListener("online", update);
        };
    }, [net]);
    return enabled;
}
function ClipsFeed({ mode, search, navigation, refresh }) {
    const [items, setItems] = useState([]), [cursor, setCursor] = useState(undefined);
    const [busy, setBusy] = useState(false), [error, setError] = useState(null), [muted, setMuted] = useState(true), [active, setActive] = useState("");
    const [report, setReport] = useState(null), [discussion, setDiscussion] = useState(false), [menu, setMenu] = useState(false);
    const [actionBusy, setActionBusy] = useState(false), [notice, setNotice] = useState(""), [skipped, setSkipped] = useState([]);
    const [narrow, setNarrow] = useState(() => matchMedia("(max-width:980px)").matches);
    const settings = useRef(null), drag = useRef(null);
    const [tuning, setTuning] = useState(false);
    useEffect(() => { if (tuning)
        settings.current?.showModal(); }, [tuning]);
    const root = useRef(null), loading = useRef(false), alive = useRef(true), commentsDialog = useRef(null), menuRef = useRef(null);
    const clips = useMemo(() => {
        const hidden = new Set(skipped);
        return items.filter(p => !hidden.has(p.id)).flatMap(p => p.videos.map(v => ({ p, v, key: p.id + ":" + v.id })));
    }, [items, skipped]);
    // Removing the final visible post can otherwise keep the end card snapped in place.
    const afterSkip = useRef(null);
    useLayoutEffect(() => {
        if (afterSkip.current === null)
            return;
        const pane = root.current;
        const next = pane?.querySelectorAll("[data-clip]")[Math.min(afterSkip.current, clips.length - 1)];
        if (pane && next)
            pane.scrollTop = next.offsetTop;
        afterSkip.current = null;
    }, [skipped]);
    const prefetch = useNextClipMetadata();
    const index = clips.findIndex(c => c.key === active), current = clips[index];
    const info = useClipInfo(current?.v.id);
    const [cc, setCC] = useState(false);
    const owned = !!current && !!info?.editable && !!current.v.mp4_url;
    const remix = current && remixURL(current.p, current.v, owned);
    const viewer = useRef(null);
    const [expanded, expand] = useState(false);
    const compact = narrow || expanded;
    useEffect(() => {
        if (!notice || skipped.length)
            return;
        const timer = setTimeout(() => setNotice(""), 2800);
        return () => clearTimeout(timer);
    }, [notice, skipped.length]);
    const ranked = useMemo(() => {
        if (!menu)
            return [];
        const entries = clips.map(({ p, v }) => ({
            key: p.id + ":" + v.id, author: p.author.id, description: v.title + " " + p.text
        }));
        const selected = entries.find(e => e.key === active) ?? entries[0];
        return selected ? similarClips(selected, entries) : [];
    }, [menu, active, clips]);
    useEffect(() => {
        const update = () => expand(!!viewer.current && document.fullscreenElement === viewer.current);
        document.addEventListener("fullscreenchange", update);
        return () => document.removeEventListener("fullscreenchange", update);
    }, []);
    async function fullscreen() {
        setMenu(false);
        try {
            if (document.fullscreenElement === viewer.current)
                await document.exitFullscreen();
            else
                await viewer.current?.requestFullscreen();
        }
        catch {
            setNotice("Полноэкранный режим недоступен в этом браузере");
        }
    }
    function jump(key) {
        const n = clips.findIndex(item => item.key === key);
        setMenu(false);
        root.current?.querySelectorAll("[data-clip]")[n]?.scrollIntoView({
            block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"
        });
    }
    async function more() {
        if (loading.current || cursor === null)
            return;
        loading.current = true;
        setBusy(true);
        setError(null);
        try {
            const page = await clipPage(mode, search, cursor);
            if (!alive.current)
                return;
            setItems(old => {
                const seen = new Set(old.map(p => p.id));
                return [...old, ...page.items.filter(p => { if (seen.has(p.id))
                        return false; seen.add(p.id); return true; })];
            });
            setCursor(page.next_cursor);
        }
        catch (e) {
            if (alive.current)
                setError(e);
        }
        finally {
            loading.current = false;
            if (alive.current)
                setBusy(false);
        }
    }
    useEffect(() => { alive.current = true; void more(); return () => { alive.current = false; }; }, []);
    useEffect(() => { const mq = matchMedia("(max-width:980px)"), change = () => setNarrow(mq.matches); mq.addEventListener("change", change); return () => mq.removeEventListener("change", change); }, []);
    useEffect(() => {
        const container = root.current;
        if (!container)
            return;
        const visible = new Map();
        const observer = new IntersectionObserver(entries => {
            for (const e of entries)
                visible.set(e.target.dataset.clip, e.isIntersecting ? e.intersectionRatio : 0);
            setActive([...visible].filter(([, ratio]) => ratio >= .6).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "");
        }, { root: container, threshold: [0, .6, 1] });
        container.querySelectorAll("[data-clip]").forEach(el => observer.observe(el));
        return () => observer.disconnect();
    }, [clips.map(c => c.key).join(",")]);
    useEffect(() => { if ((!clips.length || index >= clips.length - 2) && cursor !== null && !busy && !error)
        void more(); }, [active, cursor, busy, error, skipped.length]);
    useEffect(() => { setMenu(false); }, [active]);
    useEffect(() => { if (discussion && compact)
        commentsDialog.current?.showModal();
    else
        commentsDialog.current?.close(); }, [discussion, compact]);
    useEffect(() => {
        const close = (e) => { if (menuRef.current && !menuRef.current.contains(e.target))
            setMenu(false); };
        const escape = (e) => { if (e.key === "Escape")
            setMenu(false); };
        document.addEventListener("pointerdown", close);
        document.addEventListener("keydown", escape);
        return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", escape); };
    }, []);
    function step(n) { const nodes = root.current?.querySelectorAll("[data-clip]"); const target = nodes?.[Math.max(0, Math.min(clips.length - 1, Math.max(0, index) + n))]; if (target && root.current)
        root.current.scrollTo({ top: target.offsetTop, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }
    function update(id, patch) { setItems(old => old.map(x => x.id === id ? { ...x, ...patch } : x)); }
    async function like() {
        if (!current || actionBusy)
            return;
        const p = current.p;
        setActionBusy(true);
        setError(null);
        try {
            const removing = p.my_reaction === "like";
            const result = removing ? await del(`/posts/${p.id}/reactions`) : await post(`/posts/${p.id}/reactions`, { reaction: "like" });
            update(p.id, { likes_count: result.likes_count, my_reaction: removing ? null : "like" });
        }
        catch (e) {
            setError(e);
        }
        finally {
            setActionBusy(false);
        }
    }
    async function bookmark() {
        if (!current || actionBusy)
            return;
        const p = current.p;
        setActionBusy(true);
        setError(null);
        try {
            if (p.bookmarked)
                await del(`/bookmarks/post/${p.id}`);
            else
                await put(`/bookmarks/post/${p.id}`, {});
            update(p.id, { bookmarked: !p.bookmarked });
            setNotice(p.bookmarked ? "Убрано из закладок" : "Клип сохранён в закладки");
            setMenu(false);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setActionBusy(false);
        }
    }
    async function share() { if (!current)
        return; try {
        const url = `${location.origin}/p/${current.p.id}`;
        if (navigator.share)
            await navigator.share({ title: current.v.title || "Клип", url });
        else {
            await navigator.clipboard.writeText(url);
            setNotice("Ссылка скопирована");
        }
    }
    catch (e) {
        if (!(e instanceof DOMException && e.name === "AbortError"))
            setError(e);
    } }
    function seek(t) {
        const v = root.current?.querySelectorAll("[data-clip] video")[Math.max(0, index)];
        if (!v)
            return;
        v.currentTime = t;
        setDiscussion(false);
    }
    function showComments() {
        if (compact) {
            setDiscussion(true);
            return;
        }
        const input = document.querySelector(".clips-discussion .comment-form input");
        input?.focus({ preventScroll: true });
        input?.scrollIntoView({ block: "nearest" });
    }
    const discussionBody = current && h(Comments, { key: current.p.id, post: { ...current.p, discussion: { length: current.v.duration_sec, seek } }, onCount: n => update(current.p.id, { comments_count: n }), onReport: c => setReport({ type: "comment", id: c.id, text: c.text, author: c.author }) });
    return h(Fragment, null,
        h("div", { class: "clips-workspace", ref: viewer },
            h("div", { class: "clips-viewer" },
                h("div", { class: "clips-feed", ref: root, tabIndex: 0, "aria-label": "\u0412\u0435\u0440\u0442\u0438\u043A\u0430\u043B\u044C\u043D\u0430\u044F \u043B\u0435\u043D\u0442\u0430 \u043A\u043B\u0438\u043F\u043E\u0432", onKeyDown: e => { if (e.target !== e.currentTarget)
                        return; if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                        e.preventDefault();
                        step(e.key === "ArrowDown" ? 1 : -1);
                    } } },
                    clips.map(({ p, v, key }, n) => h(Clip, { key: key, warm: prefetch && index >= 0 && n === index + 1 && !report && !tuning && !(compact && discussion), clipKey: key, item: p, video: v, active: active === key && !report && !tuning && !(compact && discussion), muted: muted, preview: compact && active === key && !discussion && !report && !tuning, openComments: showComments, cues: active === key ? info?.cues : undefined, cc: cc, toggleCC: () => setCC(v => !v), onHeart: () => { if (p.my_reaction !== "like")
                            void like(); } })),
                    h("div", { key: clips.length ? "end" : "empty", class: "clips-end", role: "status" },
                        h(Icon, { name: "clips" }),
                        h("strong", null, busy ? "Загружаем клипы…" : !clips.length ? mode === "friends" ? "Здесь появятся доступные вам клипы взаимных подписок" : mode === "mine" ? "Ваши клипы будут здесь" : mode === "subscriptions" ? "Пока нет клипов от подписок" : search ? "Клипы не найдены" : "Пока нет клипов" : "Вы посмотрели доступные клипы"),
                        !busy && !clips.length && h("p", null, mode === "mine" ? "Загрузите видео до 3 минут и опубликуйте его в записи." : "Откройте «Для вас» или подпишитесь на авторов и сообщества."),
                        !busy && !clips.length && mode === "subscriptions" && h("a", { href: "/clips?mode=all" }, "\u0421\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0438"),
                        h(ErrorLine, { error: error }),
                        !busy && cursor !== null && h("button", { onClick: () => void more() }, error ? "Повторить" : "Загрузить ещё"))),
                current && h("aside", { class: "clip-actions", "aria-label": "\u0414\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u0441 \u043A\u043B\u0438\u043F\u043E\u043C" },
                    h("button", { class: "clip-sound", title: muted ? "Включить звук" : "Выключить звук", "aria-label": muted ? "Включить звук" : "Выключить звук", onClick: () => setMuted(v => !v) },
                        h(Icon, { name: muted ? "muted" : "volume" })),
                    h("div", { class: "clip-social-actions" },
                        h("button", { title: "\u041D\u0440\u0430\u0432\u0438\u0442\u0441\u044F", "aria-label": "\u041D\u0440\u0430\u0432\u0438\u0442\u0441\u044F", "aria-pressed": current.p.my_reaction === "like", disabled: actionBusy, onClick: () => void like() },
                            h("span", null,
                                h(ActionMark, { kind: "heart", item: current.p.id, active: current.p.my_reaction === "like" })),
                            h("small", null, count(current.p.likes_count))),
                        h("button", { title: "\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0438", "aria-label": "\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0438 \u043A \u043A\u043B\u0438\u043F\u0443", onClick: showComments },
                            h("span", null,
                                h(Icon, { name: "message" })),
                            h("small", null, count(current.p.comments_count))),
                        h("button", { class: "clip-save", "aria-pressed": !!current.p.bookmarked, disabled: actionBusy, "aria-label": current.p.bookmarked ? "Убрать из закладок" : "Сохранить в закладки", onClick: () => void bookmark() },
                            h("span", null,
                                h(ActionMark, { kind: "bookmark", item: current.p.id, active: !!current.p.bookmarked })),
                            h("small", null, current.p.bookmarked ? "Сохранено" : "Сохранить")),
                        h("button", { title: "\u041F\u043E\u0434\u0435\u043B\u0438\u0442\u044C\u0441\u044F", "aria-label": "\u041F\u043E\u0434\u0435\u043B\u0438\u0442\u044C\u0441\u044F \u043A\u043B\u0438\u043F\u043E\u043C", onClick: () => void share() },
                            h("span", null,
                                h(Icon, { name: "share" })),
                            h("small", null, "\u041F\u043E\u0434\u0435\u043B\u0438\u0442\u044C\u0441\u044F")),
                        remix && h("a", { class: "clip-remix", href: remix, "aria-label": remix.includes("track=") ? "Использовать трек" : "Создать ремикс" },
                            h("svg", { viewBox: "0 0 24 24", width: "24", height: "24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
                                h("path", { d: "M3 10a9 9 0 0 1 15-4l2 2m0-5v5h-5m6 6a9 9 0 0 1-15 4l-2-2m0 5v-5h5" })),
                            h("small", null, remix.includes("track=") ? "Взять звук" : "Ремикс")),
                        h("button", { title: "\u041F\u0440\u043E\u043F\u0443\u0441\u0442\u0438\u0442\u044C \u0432 \u044D\u0442\u043E\u0439 \u043B\u0435\u043D\u0442\u0435", "aria-label": "\u041D\u0435 \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u043D\u043E", onClick: () => { afterSkip.current = clips.slice(0, index).filter(c => c.p.id !== current.p.id).length; setSkipped(old => [...old, current.p.id]); setNotice("Клип скрыт до обновления страницы"); } },
                            h("span", null,
                                h(Icon, { name: "dislike" }))),
                        current.v.poster_url && h("a", { class: "clip-source", href: `/p/${current.p.id}`, "aria-label": "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C \u043A\u043B\u0438\u043F\u0430" },
                            h("img", { src: current.v.poster_url, alt: "", width: "40", height: "40" })),
                        h("div", { class: "clip-menu", ref: menuRef },
                            h("button", { title: "\u0415\u0449\u0451", "aria-label": "\u0415\u0449\u0451 \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u0441 \u043A\u043B\u0438\u043F\u043E\u043C", "aria-expanded": menu, onClick: () => setMenu(v => !v) },
                                h("span", null,
                                    h(Icon, { name: "more" }))),
                            menu && h("div", { class: "clip-menu-panel" },
                                document.fullscreenEnabled && h("button", { onClick: () => void fullscreen() }, expanded ? "Свернуть экран" : "На весь экран"),
                                ranked.length > 0 && h("div", { class: "clips-related" },
                                    h("strong", null, "\u041F\u043E\u0445\u043E\u0436\u0435\u0435 \u0432 \u043B\u0435\u043D\u0442\u0435"),
                                    ranked.map(r => h("button", { key: r.key, onClick: () => jump(r.key) },
                                        h("span", null,
                                            r.description.trim().slice(0, 48),
                                            h("small", null,
                                                "\u041E\u0431\u0449\u0430\u044F \u0442\u0435\u043C\u0430 \u00B7 ",
                                                r.shared.slice(0, 2).join(", ")))))),
                                h(TvOutput, { key: current.key, element: () => root.current?.querySelectorAll("[data-clip] video")[Math.max(0, index)] }),
                                h("a", { href: `/p/${current.p.id}` },
                                    h(Icon, { name: "feed" }),
                                    "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044E"),
                                h("button", { onClick: () => navigate(`/videos?video=${current.v.id}`) },
                                    h(Icon, { name: "video" }),
                                    "\u0422\u0435\u043A\u0441\u0442 \u0438 \u0418\u0418-\u043F\u0435\u0440\u0435\u0441\u043A\u0430\u0437"),
                                mode === "all" && h("button", { onClick: () => { setTuning(true); setMenu(false); } },
                                    h(Icon, { name: "settings" }),
                                    "\u041D\u0430\u0441\u0442\u0440\u043E\u0438\u0442\u044C \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0438"),
                                h("button", { class: "danger", onClick: () => { setReport({ type: "post", id: current.p.id, text: current.p.text || current.v.title, author: current.p.author }); setMenu(false); } },
                                    h(Icon, { name: "shield" }),
                                    "\u041F\u043E\u0436\u0430\u043B\u043E\u0432\u0430\u0442\u044C\u0441\u044F")))),
                    h("nav", { class: "clips-navigation", "aria-label": "\u041B\u0438\u0441\u0442\u0430\u0442\u044C \u043A\u043B\u0438\u043F\u044B" },
                        h("button", { "aria-label": "\u041F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0438\u0439 \u043A\u043B\u0438\u043F", disabled: index <= 0, onClick: () => step(-1) },
                            h(Icon, { name: "arrowup" })),
                        h("button", { "aria-label": "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0439 \u043A\u043B\u0438\u043F", disabled: index >= clips.length - 1, onClick: () => step(1) },
                            h(Icon, { name: "arrowdown" }))))),
            h("aside", { class: "clips-side" },
                h("div", { class: "clips-side-nav" },
                    h("div", null,
                        h("strong", null, "\u0412\u0430\u0448 \u043C\u0438\u0440 \u0432 \u043A\u043B\u0438\u043F\u0430\u0445"),
                        h(Icon, { name: "clips" })),
                    navigation),
                current && h(Fragment, null,
                    h(ClipAuthor, { key: current.p.id, item: current.p, video: current.v }),
                    !compact && h("section", { class: "clips-discussion" },
                        h("header", null,
                            h("h2", null,
                                "\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0438 ",
                                h("span", null, count(current.p.comments_count)))),
                        discussionBody)))),
        notice && h("div", { class: "clips-notice", role: "status" },
            notice,
            skipped.length > 0 && h("button", { class: "link", onClick: () => { setSkipped([]); setNotice(""); } }, "\u0412\u0435\u0440\u043D\u0443\u0442\u044C \u0441\u043A\u0440\u044B\u0442\u044B\u0435"),
            h("button", { "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0435", onClick: () => setNotice("") },
                h(Icon, { name: "close" }))),
        !!clips.length && h(ErrorLine, { error: error }),
        h("dialog", { class: "clips-settings", ref: settings, "aria-label": "\u0420\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0438 \u043A\u043B\u0438\u043F\u043E\u0432", onClose: () => setTuning(false) },
            h("header", null,
                h("h2", null, "\u0420\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0438 \u043A\u043B\u0438\u043F\u043E\u0432"),
                h("button", { "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438", onClick: () => settings.current?.close() },
                    h(Icon, { name: "close" }))),
            h("p", { class: "muted" }, "\u0414\u043B\u044F \u043F\u043E\u0434\u0431\u043E\u0440\u0430 \u0432\u0438\u0434\u0435\u043E \u0443\u0447\u0438\u0442\u044B\u0432\u0430\u044E\u0442\u0441\u044F \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u044B, \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0438, \u0438\u0441\u0442\u043E\u0440\u0438\u044F \u0438 \u00AB\u0421\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u043F\u043E\u0437\u0436\u0435\u00BB. \u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u043E\u0431\u0449\u0438\u0435 \u0441 \u043B\u0435\u043D\u0442\u043E\u0439."),
            tuning && current && h(FeedPreferences, { source: current.p, onSaved: refresh })),
        h("dialog", { class: "clips-comments-dialog", ref: commentsDialog, "aria-label": "\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0438 \u043A \u043A\u043B\u0438\u043F\u0443", onClose: () => setDiscussion(false), onClick: e => { if (e.target === e.currentTarget)
                setDiscussion(false); } },
            h("header", { onPointerDown: e => { if (e.target.closest("button"))
                    return; drag.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }, onPointerMove: e => { if (drag.current !== null && commentsDialog.current)
                    commentsDialog.current.style.transform = `translateY(${Math.max(0, e.clientY - drag.current)}px)`; }, onPointerCancel: () => { drag.current = null; commentsDialog.current?.style.removeProperty("transform"); }, onPointerUp: e => { if (drag.current !== null && e.clientY - drag.current > 76)
                    setDiscussion(false); drag.current = null; commentsDialog.current?.style.removeProperty("transform"); } },
                h("h2", null,
                    "\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0438 \u00B7 ",
                    count(current?.p.comments_count ?? 0)),
                h("button", { "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0438", onClick: () => setDiscussion(false) },
                    h(Icon, { name: "close" }))),
            compact && discussion && discussionBody),
        report && h(ClipReport, { target: report, close: () => setReport(null) }));
}
function ClipAuthor({ item, video }) {
    const [expanded, setExpanded] = useState(false);
    return h("section", { class: "clip-author-panel" },
        h("div", { class: "clip-author-line" },
            h("a", { href: item.community ? `/c/${item.community.slug}` : `/u/${item.author.username}` },
                h(Avatar, { user: item.author, size: 40 })),
            h("div", null,
                item.community ? h("a", { href: `/c/${item.community.slug}` },
                    h("strong", null, item.community.name)) : h(UserLink, { user: item.author }),
                h("span", { class: "muted" },
                    "@",
                    item.community?.slug ?? item.author.username)),
            h(FollowSource, { item: item })),
        h("div", { class: `clip-description ${expanded ? "expanded" : ""}` },
            h(RichText, { text: item.text || video.title })),
        (item.text || video.title).length > 100 && h("button", { class: "link", onClick: () => setExpanded(v => !v) }, expanded ? "Свернуть" : "Ещё"),
        h("div", { class: "clip-meta" },
            h(Time, { iso: item.created_at }),
            h("span", null, duration(video.duration_sec)),
            h("span", null,
                count(video.views ?? 0),
                " \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u043E\u0432")),
        item.recommendation_reason && h("small", { class: "clip-reason" }, reasonText(item.recommendation_reason)));
}
function useClipInfo(id) {
    const [info, setInfo] = useState();
    useEffect(() => {
        if (!id)
            return;
        const ctl = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const data = await get(`/videos/${encodeURIComponent(id)}/experience`, ctl.signal);
                if (!ctl.signal.aborted && data.video?.id === id)
                    setInfo({ id, editable: data.can_edit === true, cues: transcript(data.captions || "") });
            }
            catch { /* Optional subtitles and editing links must not block playback. */ }
        }, 200);
        return () => { clearTimeout(timer); ctl.abort(); };
    }, [id]);
    return info?.id === id ? info : undefined;
}
function remixURL(item, video, owned) {
    if (owned)
        return `/videos?tab=mine&remix=${encodeURIComponent(video.id)}`;
    const track = item.tracks?.[0];
    return track ? `/videos?tab=mine&track=${encodeURIComponent(track.id)}` : null;
}
function CommentPreview({ id, open }) {
    const [comment, setComment] = useState();
    useEffect(() => {
        const controller = new AbortController();
        const timer = setTimeout(async () => {
            try {
                const page = await get(`/posts/${id}/comments?limit=1`, controller.signal);
                if (!controller.signal.aborted)
                    setComment(page.items.find(c => c.text?.trim()));
            }
            catch { /* The full discussion remains available even if the preview fails. */ }
        }, 350);
        return () => { clearTimeout(timer); controller.abort(); };
    }, [id]);
    return comment ? h("button", { class: "clip-peek", "aria-label": "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043E\u0431\u0441\u0443\u0436\u0434\u0435\u043D\u0438\u0435", onClick: open },
        h(Avatar, { user: comment.author, size: 30 }),
        h("span", null, comment.text)) : null;
}
function Clip({ item, video, active, muted, clipKey, warm, preview, openComments, onHeart, cues, cc, toggleCC }) {
    const ref = useRef(null), viewed = useRef(false), reported = useRef(0);
    const previousCount = useRef(0), manualPause = useRef(false);
    function measure(v, flush = false) {
        if ((!flush && (!active || document.hidden || v.paused)) || !Number.isFinite(v.duration) || v.duration <= 0)
            return;
        let elapsed = 0;
        const seconds = new Set();
        for (let i = 0; i < v.played.length; i++) {
            const start = v.played.start(i), end = v.played.end(i);
            elapsed += end - start;
            // A second is reached if its midpoint was actually played. Seeks don't count.
            for (let sec = Math.max(1, Math.ceil(start + .5)); sec <= Math.min(180, end + .5); sec++)
                seconds.add(sec);
        }
        const percent = [95, 75, 50, 25, 1].find(n => elapsed * 100 >= n * v.duration) ?? 0;
        if (!percent || (percent <= reported.current && seconds.size - previousCount.current < (flush ? 1 : 5)))
            return;
        reported.current = percent;
        previousCount.current = seconds.size;
        void post("/studio", { action: "progress", post_id: item.id, video_id: video.id, percent, played_seconds: [...seconds] }).catch(() => { });
    }
    const [paused, setPaused] = useState(true), [note, setNote] = useState(""), [progress, setProgress] = useState(0), [total, setTotal] = useState(video.duration_sec);
    useEffect(() => {
        const v = ref.current;
        if (!v)
            return;
        let valid = true;
        const play = () => { void v.play().then(() => { if (!valid || document.hidden)
            v.pause(); }, () => { }); };
        if (active && !document.hidden && !manualPause.current)
            play();
        else
            v.pause();
        let resume = false;
        const visibility = () => { if (document.hidden) {
            resume = !v.paused;
            v.pause();
        }
        else if (active && resume)
            play(); };
        document.addEventListener("visibilitychange", visibility);
        return () => { valid = false; if (active)
            measure(v, true); v.pause(); document.removeEventListener("visibilitychange", visibility); };
    }, [active]);
    const [useFile, setUseFile] = useState(false);
    const resumeAt = useRef(null);
    function recoverClip() {
        const v = ref.current;
        if (v && src === video.hls_url && video.mp4_url && video.mp4_url !== src) {
            resumeAt.current = v.currentTime;
            setNote("");
            setUseFile(true);
        }
        else
            setNote("Не удалось загрузить клип.");
    }
    const nativeHLS = !!document.createElement("video").canPlayType("application/vnd.apple.mpegurl");
    const src = nativeHLS && !useFile && video.hls_url ? video.hls_url : video.mp4_url;
    const subtitle = cc && cues?.find(cue => progress >= cue.from && progress < cue.to);
    const attached = item.tracks?.[0];
    const tap = useRef(null);
    const [heart, pulse] = useState(0), [showText, expandText] = useState(false);
    useEffect(() => () => {
        if (tap.current !== null)
            clearTimeout(tap.current);
        tap.current = null;
    }, [active]);
    function tapVideo(fromKeyboard) {
        if (!active)
            return;
        if (fromKeyboard) {
            toggle();
            return;
        }
        if (tap.current !== null) {
            clearTimeout(tap.current);
            tap.current = null;
            onHeart();
            pulse(n => n + 1);
            return;
        }
        tap.current = window.setTimeout(() => { tap.current = null; toggle(); }, 260);
    }
    function toggle() { const v = ref.current; if (!v || !active)
        return; manualPause.current = !v.paused; if (v.paused)
        void v.play().catch(() => setNote("Не удалось воспроизвести видео"));
    else
        v.pause(); }
    return h("article", { class: "clip-card", "data-clip": clipKey, "aria-label": video.title || "Клип" },
        h("video", { ref: ref, src: src, poster: video.poster_url, muted: muted, loop: true, playsInline: true, preload: active ? "auto" : warm ? "metadata" : "none", onPlay: () => { setPaused(false); if (!viewed.current) {
                viewed.current = true;
                void post(`/videos/${video.id}/view`).catch(() => { });
            } }, onPause: () => { setPaused(true); if (ref.current)
                measure(ref.current, true); }, onLoadedMetadata: () => {
                const v = ref.current;
                if (v && Number.isFinite(v.duration)) {
                    setTotal(v.duration);
                    v.classList.toggle("clip-portrait", v.videoHeight > v.videoWidth);
                }
                if (v && resumeAt.current !== null) {
                    v.currentTime = resumeAt.current;
                    resumeAt.current = null;
                    if (active && !document.hidden && !manualPause.current)
                        void v.play().catch(() => { });
                }
            }, onTimeUpdate: () => { if (ref.current) {
                setProgress(ref.current.currentTime);
                measure(ref.current);
            } }, onError: recoverClip }),
        h("button", { class: `clip-play ${paused ? "is-paused" : ""}`, "aria-label": paused ? "Воспроизвести клип" : "Приостановить клип", onClick: e => tapVideo(e.detail === 0) },
            h("span", null,
                h(Icon, { name: paused ? "play" : "pause" }))),
        !!cues?.length && h("button", { type: "button", class: "sn-clip-cc", "aria-label": "\u0421\u0443\u0431\u0442\u0438\u0442\u0440\u044B", "aria-pressed": cc, onClick: toggleCC }, "CC"),
        subtitle && h("div", { class: "sn-clip-lines" },
            h("span", null, subtitle.text)),
        heart > 0 && h("div", { class: "clip-pulse", key: heart, "aria-hidden": "true", onAnimationEnd: () => pulse(0) },
            h(Icon, { name: "heart" })),
        h("div", { class: "clip-caption" },
            preview && item.comments_count > 0 && h(CommentPreview, { key: item.comments_count, id: item.id, open: openComments }),
            h(Credit, { item: item, compact: true }),
            h("a", { class: "clip-mobile-author", href: item.community ? `/c/${item.community.slug}` : `/u/${item.author.username}` },
                h(Avatar, { user: item.author, size: 32 }),
                h("strong", null, item.community?.name || (item.author.username ? "@" + item.author.username : fullName(item.author)))),
            (item.text || video.title).length > 45 ? h("button", { class: "clip-text", "aria-expanded": showText, onClick: () => expandText(!showText) }, item.text || video.title) : h("p", null, item.text || video.title),
            h("div", { class: "clip-sound-label" },
                h(Icon, { name: "music" }),
                attached && h("a", { href: `/videos?tab=mine&track=${attached.id}`, title: "\u0418\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u044C \u0442\u0440\u0435\u043A \u0438\u0437 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438" },
                    attached.artist,
                    " \u00B7 ",
                    attached.title),
                !attached && h("span", null, "\u0417\u0432\u0443\u043A \u043A\u043B\u0438\u043F\u0430")),
            (note || !src) && h("p", { class: "clip-playback-note", role: "status" },
                note || "Видео ещё не готово для этого браузера",
                " ",
                src && h("button", { type: "button", onClick: () => {
                        setNote("");
                        const v = ref.current;
                        if (!v)
                            return;
                        v.load();
                        if (active)
                            void v.play().catch(() => setNote("Не удалось загрузить клип."));
                    } }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C"),
                " ",
                h("a", { href: `/p/${item.id}` }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044E"))),
        h("div", { class: "clip-timeline", style: { "--played": `${Math.min(100, 100 * progress / (total || 1))}%` } },
            h("input", { type: "range", min: "0", max: total || 1, step: "0.1", value: Math.min(progress, total || 1), "aria-label": "\u041F\u043E\u0437\u0438\u0446\u0438\u044F \u0432 \u043A\u043B\u0438\u043F\u0435", onInput: e => { const v = ref.current; if (v && Number.isFinite(v.duration)) {
                    v.currentTime = Number(e.currentTarget.value);
                    setProgress(v.currentTime);
                } } }),
            h("span", null,
                duration(Math.floor(progress)),
                " / ",
                duration(Math.floor(total)))));
}
export function ClipReport({ target, close }) {
    const dialog = useRef(null), [reason, setReason] = useState(""), [detail, setDetail] = useState(""), [busy, setBusy] = useState(false), [sent, setSent] = useState(false), [error, setError] = useState(null);
    useEffect(() => { dialog.current?.showModal(); }, []);
    async function send(e) { e.preventDefault(); if (!reason || busy)
        return; setBusy(true); setError(null); try {
        await post("/reports", { target_type: target.type, target_id: target.id, reason: reason + (detail.trim() ? `: ${detail.trim()}` : "") });
        setSent(true);
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    return h("dialog", { class: "clip-report-dialog", ref: dialog, "aria-label": "\u0416\u0430\u043B\u043E\u0431\u0430", onCancel: e => { e.preventDefault(); if (!busy)
            close(); }, onClose: close },
        h("header", null,
            h("h2", null, "\u0416\u0430\u043B\u043E\u0431\u0430"),
            h("button", { disabled: busy, "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0436\u0430\u043B\u043E\u0431\u0443", onClick: close },
                h(Icon, { name: "close" }))),
        sent ? h("div", { class: "clip-report-success", role: "status" },
            h(Icon, { name: "shield" }),
            h("h3", null, "\u0416\u0430\u043B\u043E\u0431\u0430 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0430"),
            h("p", null, "\u041C\u043E\u0434\u0435\u0440\u0430\u0442\u043E\u0440\u044B \u0440\u0430\u0441\u0441\u043C\u043E\u0442\u0440\u044F\u0442 \u0432\u0430\u0448\u0435 \u043E\u0431\u0440\u0430\u0449\u0435\u043D\u0438\u0435."),
            h("button", { class: "primary", onClick: close }, "\u041F\u043E\u043D\u044F\u0442\u043D\u043E")) : h("form", { onSubmit: send },
            h("blockquote", null,
                h("div", null,
                    h(Avatar, { user: target.author, size: 32 }),
                    h("strong", null, fullName(target.author))),
                h("p", null, target.text || "Клип")),
            h("fieldset", { disabled: busy },
                h("legend", null, "\u0427\u0442\u043E \u043A\u0430\u0436\u0435\u0442\u0441\u044F \u0432\u0430\u043C \u043D\u0435\u0434\u043E\u043F\u0443\u0441\u0442\u0438\u043C\u044B\u043C?"),
                ["Спам или реклама", "Мошенничество", "Насилие и вражда", "Откровенные изображения", "Нарушение личных данных", "Другое"].map(r => h("label", { class: "clip-report-reason" },
                    h("input", { type: "radio", name: "clip-report-reason", value: r, checked: reason === r, onChange: () => setReason(r) }),
                    h("span", null, r),
                    h(Icon, { name: "chevron" }))),
                h("label", { class: "clip-report-detail" },
                    "\u0414\u043E\u043F\u043E\u043B\u043D\u0435\u043D\u0438\u0435 ",
                    h("span", { class: "muted" }, "\u043D\u0435\u043E\u0431\u044F\u0437\u0430\u0442\u0435\u043B\u044C\u043D\u043E"),
                    h("textarea", { maxLength: 800, value: detail, onInput: e => setDetail(e.currentTarget.value), placeholder: "\u041F\u043E\u043C\u043E\u0433\u0438\u0442\u0435 \u043D\u0430\u043C \u0440\u0430\u0437\u043E\u0431\u0440\u0430\u0442\u044C\u0441\u044F" }))),
            h(ErrorLine, { error: error }),
            h("button", { class: "primary", disabled: busy || !reason }, busy ? "Отправляем…" : "Отправить жалобу")));
}

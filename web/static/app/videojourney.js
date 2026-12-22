import { celebrate } from "./socialmotion.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { me } from "./session.js";
import { Video } from "./posts.js";
import { duration, ErrorLine, useLoad } from "./ui.js";
import { useLocale } from "./i18n.js";
import { autoChapters } from "./discoverytools.js";
import { transcript } from "./videopanel.js";
import { chapters } from "./videodiscussion.js";
export function FollowSource({ item }) {
    const community = item.community, author = item.author;
    const own = !community && me()?.id === author.id;
    const relation = useLoad(() => own ? Promise.resolve(null) : get(community ? `/communities/${community.id}` : `/users/by-username/${encodeURIComponent(author.username)}`), [community?.id, author.id, own]);
    const [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const data = relation.data, status = data?.relationship?.status;
    if (!data || own || data.relationship?.i_blocked)
        return null;
    if (community ? data.my_role : status === "friends" || status === "request_sent")
        return h("span", { class: "video-followed" }, "\u0412 \u043F\u043E\u0434\u043F\u0438\u0441\u043A\u0430\u0445");
    if (community ? data.visibility !== "open" : status !== "none" && status !== "request_received")
        return null;
    async function follow() {
        if (busy)
            return;
        setBusy(true);
        setError(null);
        try {
            if (community) {
                await post(`/communities/${community.id}/join`);
                celebrate("subscriptions");
                relation.reload();
            }
            else {
                const result = await post(`/users/${author.id}/friend`);
                celebrate("friends");
                relation.set({ relationship: { status: result.status, i_blocked: false } });
            }
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("div", { class: "video-follow" },
        h("button", { type: "button", class: "chip", disabled: busy, onClick: () => void follow() }, community ? "Подписаться" : status === "request_received" ? "Принять заявку в друзья" : "Подписаться и добавить в друзья"),
        h(ErrorLine, { error: error }));
}
export function ChapterList({ text, video, player, captions = "" }) {
    const manual = chapters(text, video.length);
    const list = manual.length ? manual : autoChapters(transcript(captions), video.length);
    const [time, setTime] = useState(0);
    useEffect(() => {
        const el = player();
        if (!el || !list.length)
            return;
        const update = () => setTime(Math.floor(el.currentTime));
        update();
        el.addEventListener("timeupdate", update);
        return () => el.removeEventListener("timeupdate", update);
    }, [player, list.length]);
    if (!list.length)
        return null;
    return h("nav", { class: "video-chapters", "aria-label": "\u0413\u043B\u0430\u0432\u044B \u0432\u0438\u0434\u0435\u043E" },
        h("strong", null, manual.length ? "Главы" : "Главы по субтитрам"),
        h("div", null, list.map(([t, label], i) => h("button", { type: "button", key: t, "aria-current": time >= t && time < (list[i + 1]?.[0] ?? Infinity) ? "true" : undefined, onClick: () => video.seek(t) },
            h("time", null, duration(t)),
            h("span", null, label)))));
}
export function VideoSwitcher({ items, id, open, busy, retry, more }) {
    const en = useLocale() === "en";
    const index = items.findIndex(v => v.id === id);
    const previous = items.length > 1 && index >= 0 ? items[(index + items.length - 1) % items.length] : undefined;
    const next = items[index + 1] ?? (!more && items.length > 1 ? items[0] : undefined);
    const back = en ? "Previous video" : "Предыдущее видео", forward = en ? "Next video" : "Следующее видео";
    const skip = h("svg", { "aria-hidden": "true", width: "20", height: "20", viewBox: "0 0 24 24", fill: "currentColor" },
        h("path", { d: "M5 5a1 1 0 0 1 1.54-.84l10.4 7a1 1 0 0 1 0 1.68l-10.4 7A1 1 0 0 1 5 19zM19 4h2v16h-2z" }));
    return h("nav", { class: "watch-switcher", "aria-label": en ? "Video navigation" : "Переключение видео" },
        h("button", { type: "button", class: "watch-prev", disabled: !previous, "aria-label": back, title: previous?.title || back, onClick: () => previous && open(previous) }, skip),
        next ? h("button", { class: "video-up-next-item", type: "button", "aria-label": forward, title: next.title, onClick: () => open(next) },
            next.poster_url && h("img", { key: next.id, src: next.poster_url, onError: e => e.currentTarget.hidden = true, alt: "" }),
            h("span", null,
                h("small", null,
                    en ? "Up next" : "Далее",
                    next.duration_sec > 0 ? " · " + duration(next.duration_sec) : ""),
                h("strong", null, next.title || forward)),
            h("i", null, skip)) : h("div", { role: "status" }, busy ? (en ? "Finding videos…" : "Ищем видео…") : retry || more ?
            h("button", { class: "link", onClick: retry ?? more }, retry ? (en ? "Retry loading videos" : "Повторить загрузку видео") : (en ? "Load more" : "Показать ещё"))
            : (en ? "No other videos here" : "Других видео в подборке пока нет")));
}
export function JourneyPlayer({ selected, start, onView }) {
    const host = useRef(null), viewed = useRef(false);
    useEffect(() => {
        const root = host.current;
        if (!root)
            return;
        const el = root.querySelector("video");
        const position = () => { if (el)
            el.currentTime = start; };
        if (start > 0 && start < selected.duration_sec && el) {
            if (el.readyState > 0)
                position();
            else {
                el.addEventListener("loadedmetadata", position, { once: true });
                el.preload = "metadata";
                el.load();
            }
        }
        return () => { el?.pause(); el?.removeEventListener("loadedmetadata", position); };
    }, [selected.id, start]);
    return h("div", { class: "video-journey", ref: host },
        h(Video, { key: selected.id, src: selected.hls_url, mp4: selected.mp4_url, poster: selected.poster_url, title: selected.title, onPlay: () => {
                if (!viewed.current) {
                    viewed.current = true;
                    onView();
                }
            } }));
}

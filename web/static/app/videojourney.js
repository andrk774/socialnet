import { celebrate } from "./socialmotion.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post, fullName } from "./api.js";
import { me } from "./session.js";
import { Video } from "./posts.js";
import { duration, ErrorLine, useLoad } from "./ui.js";
import { reasonText } from "./feedprefs.js";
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
function NextVideo({ id, open, dismiss }) {
    const data = useLoad(() => get("/video-feed?mode=recommended&limit=12"), [id]);
    const candidate = data.data?.items.flatMap(p => p.videos.map(v => ({ p, v }))).find(x => x.v.id !== id && (x.v.mp4_url || x.v.hls_url));
    if (!candidate && !data.error)
        return null;
    return h("aside", { class: "video-up-next", "aria-label": "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0435\u0435 \u0432\u0438\u0434\u0435\u043E", role: "status" },
        h("div", null,
            h("strong", null, "\u0421\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u0434\u0430\u043B\u044C\u0448\u0435"),
            h("button", { class: "link", type: "button", onClick: dismiss }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C")),
        candidate && h("button", { class: "video-up-next-item", type: "button", onClick: () => open(candidate.v) },
            candidate.v.poster_url && h("img", { src: candidate.v.poster_url, alt: "" }),
            h("span", null,
                h("strong", null, candidate.v.title),
                h("small", null,
                    candidate.p.community?.name ?? fullName(candidate.p.author),
                    " \u00B7 ",
                    duration(candidate.v.duration_sec)),
                candidate.p.recommendation_reason && h("small", null, reasonText(candidate.p.recommendation_reason)))),
        h(ErrorLine, { error: data.error, retry: data.reload }));
}
export function JourneyPlayer({ selected, start, open, onView }) {
    const host = useRef(null), viewed = useRef(false);
    const [ended, setEnded] = useState(false);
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
        const finish = () => setEnded(true);
        root.addEventListener("ended", finish, true);
        return () => { root.removeEventListener("ended", finish, true); el?.removeEventListener("loadedmetadata", position); };
    }, [selected.id, start]);
    return h("div", { class: "video-journey", ref: host },
        ended && h(NextVideo, { id: selected.id, open: open, dismiss: () => setEnded(false) }),
        h(Video, { key: selected.id, src: selected.hls_url, mp4: selected.mp4_url, poster: selected.poster_url, title: selected.title, onPlay: () => {
                setEnded(false);
                if (!viewed.current) {
                    viewed.current = true;
                    onView();
                }
            } }));
}

import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post, del } from "./api.js";
import { ActionMark, Comments, ReactionUsers } from "./posts.js";
import { Avatar, ErrorLine, Time, UserLink, useLoad } from "./ui.js";
import { ReportButton } from "./report.js";
import { ChapterList, FollowSource } from "./videojourney.js";
import { VideoText } from "./videodiscussion.js";
import { Icon } from "./shellparts.js";
export function VideoDetails({ id, saved, saving, onSave, player, length }) {
    const data = useLoad(() => get(`/videos/${id}/experience`), [id]);
    const [expanded, setExpanded] = useState(false), [menu, setMenu] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(null), [note, setNote] = useState("");
    const root = useRef(null);
    useEffect(() => { const close = (e) => { if (!root.current?.contains(e.target))
        setMenu(false); }; document.addEventListener("pointerdown", close); return () => document.removeEventListener("pointerdown", close); }, []);
    if (!data.data)
        return h(ErrorLine, { page: "video", error: data.error, retry: data.reload });
    const { video, publication: p } = data.data;
    const discussion = player && length ? { length, seek: (time) => {
            const el = player();
            if (!el)
                return;
            el.currentTime = time;
            el.scrollIntoView({ block: "nearest" });
            void el.play().catch(() => setNote("Нажмите воспроизведение для просмотра с выбранной позиции."));
        } } : undefined;
    const description = video.description || p?.text || "";
    async function like() { if (!p || busy)
        return; setBusy(true); setError(null); try {
        const result = p.my_reaction ? await del(`/posts/${p.id}/reactions`) : await post(`/posts/${p.id}/reactions`, { reaction: "like" });
        data.set({ ...data.data, publication: { ...p, likes_count: result.likes_count, my_reaction: p.my_reaction ? null : "like" } });
    }
    catch (e) {
        setError(e);
    }
    finally {
        setBusy(false);
    } }
    async function share(at) { const url = new URL(`/videos?video=${id}${at === undefined ? "" : "&t=" + Math.floor(at)}`, location.origin).href; try {
        await navigator.clipboard.writeText(url);
        setNote("Ссылка скопирована");
        setMenu(false);
    }
    catch {
        setNote("Не удалось скопировать ссылку. Её можно скопировать из адресной строки.");
    } }
    return h("section", { class: "video-watch-details" },
        h("h2", null, video.title),
        h("p", { class: "muted video-watch-meta" },
            (video.views ?? 0).toLocaleString("ru"),
            " \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u043E\u0432 \u00B7 ",
            h(Time, { iso: video.created_at })),
        h("div", { class: "video-watch-author-actions" },
            p && h("div", { class: "video-watch-author" },
                h(Avatar, { user: p.author, size: 48 }),
                h("div", null,
                    p.community ? h("a", { href: `/c/${p.community.slug}` },
                        h("strong", null, p.community.name)) : h(UserLink, { user: p.author }),
                    h("a", { class: "muted", href: p.community ? `/c/${p.community.slug}` : `/u/${p.author.username}` }, "\u0421\u0442\u0440\u0430\u043D\u0438\u0446\u0430 \u0430\u0432\u0442\u043E\u0440\u0430")),
                h(FollowSource, { key: p.id, item: p })),
            h("div", { class: "video-watch-actions" },
                p && h(Fragment, null,
                    h("button", { "aria-label": "\u041D\u0440\u0430\u0432\u0438\u0442\u0441\u044F \u0432\u0438\u0434\u0435\u043E", "aria-pressed": !!p.my_reaction, disabled: busy, onClick: () => void like() },
                        h(ActionMark, { kind: "heart", item: p.id, active: !!p.my_reaction })),
                    h(ReactionUsers, { postId: p.id, count: p.likes_count })),
                h("button", { onClick: () => void share() },
                    h(Icon, { name: "share" }),
                    "\u041F\u043E\u0434\u0435\u043B\u0438\u0442\u044C\u0441\u044F"),
                h("button", { disabled: saving || saved === undefined, "aria-pressed": saved, onClick: onSave },
                    h(ActionMark, { kind: "bookmark", item: id, active: !!saved }),
                    saved ? "Добавлено" : "Добавить"),
                h("div", { class: "video-watch-more", ref: root, onKeyDown: e => { if (e.key === "Escape") {
                        setMenu(false);
                        e.stopPropagation();
                    } } },
                    h("button", { "aria-expanded": menu, onClick: () => setMenu(!menu) }, "\u2022\u2022\u2022 \u0415\u0449\u0451"),
                    menu && h("div", { class: "video-watch-popover" },
                        h("button", { disabled: saving || saved === undefined, onClick: () => { onSave(); setMenu(false); } }, saved ? "Убрать из «Смотреть позже»" : "Смотреть позже"),
                        h("button", { onClick: () => void share() }, "\u0421\u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u0441\u0441\u044B\u043B\u043A\u0443"),
                        player && h("button", { onClick: () => void share(player()?.currentTime) }, "\u0421\u0441\u044B\u043B\u043A\u0430 \u0441 \u0442\u0435\u043A\u0443\u0449\u0435\u0433\u043E \u043C\u043E\u043C\u0435\u043D\u0442\u0430"),
                        p && h(ReportButton, { target: { type: "post", id: p.id } }))))),
        discussion && player && h(ChapterList, { captions: data.data.captions, text: description + "\n" + (p?.text ?? ""), video: discussion, player: player }),
        (video.description || p?.text) && h("div", { class: "video-watch-description" },
            h("div", { class: expanded ? "" : "video-description-collapsed" },
                h(VideoText, { text: description, video: discussion })),
            h("button", { class: "link", "aria-expanded": expanded, onClick: () => setExpanded(!expanded) }, expanded ? "Свернуть" : "Развернуть")),
        h(ErrorLine, { error: error }),
        h("p", { role: "status" }, note),
        p && h("div", { class: "video-watch-comments" },
            h("h3", null,
                p.comments_count,
                " \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0435\u0432"),
            h(Comments, { post: { ...p, discussion }, onCount: n => data.set({ ...data.data, publication: { ...p, comments_count: n } }) })));
}

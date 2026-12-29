import { CommentNotice, PostStatistics, useHiddenCounts } from "./readersafety.js";
import { AudienceHint, ShareNotice } from "./postprivacy.js";
import { useCommentMotion } from "./socialmotion.js";
import { GalleryImage } from "./gallerymotion.js";
import { ActionMark } from "./actionmarks.js";
export { ActionMark };
import { fileDrop } from "./file-drop.js";
import { attachmentAccept, isPhotoFile, uploadAttachment } from "./attachment-files.js";
import { VideoFailure } from "./mango-ui.js";
import { useLayoutEffect } from "../vendor/preact/hooks.js";
import { StudioPreview } from "./studiovideo.js";
import { usePostDraft } from "./postdraft.js";
import { useCloudBox, CloudBoxPicker } from "./cloudbox.js";
import { ChatDialog } from "./chatdialog.js";
import { AIText } from "./ai.js";
import { Credit } from "./studio.js";
import { TopicMix } from "./topicmix.js";
import { FeedPreferences, reasonText } from "./feedprefs.js";
import { translate as wallText, useLocale as useWallLocale } from "./i18n.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { LocationPicker, LocationLink } from "./geopicker.js";
import { VideoSheet, transcript } from "./videopanel.js";
import { VideoControls, Glyph } from "./videocontrols.js";
import { VideoSummary, VideoTranscript } from "./videosummary.js";
import { useEffect, useMemo, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, api, del, fileSize, fullName, get, patch, post, put, saveFile, upload } from "./api.js";
import { me } from "./session.js";
import { RouteCard, km } from "./routes.js";
import { Avatar, Empty, ErrorLine, showActionError, Loading, RichText, Time, UserLink, duration, useLoad } from "./ui.js";
import { ReportButton } from "./report.js";
import { Icon } from "./shellparts.js";
import { VideoText, useDiscussionOrder } from "./videodiscussion.js";
import { CommentExtras, CommentMedia, emptyDraft } from "./commenttools.js";
import { LivePostCard, LivePostPicker, livePostId } from "./livepost.js";
const reactions = [
    ["like", "❤️", "Нравится"], ["love", "😍", "Люблю"], ["haha", "😂", "Смешно"],
    ["wow", "😮", "Ого"], ["sad", "😢", "Грустно"], ["angry", "😠", "Возмутительно"],
];
const emojiCache = new Map();
export function communityEmoji(id, fresh = false) {
    if (fresh || !emojiCache.has(id)) {
        emojiCache.set(id, get(`/communities/${id}/emoji`).then((r) => r.items).catch(() => { emojiCache.delete(id); return []; }));
    }
    return emojiCache.get(id);
}
function ReactionIcon({ r, custom }) {
    if (r === "like")
        return h(ActionMark, { item: "summary", kind: "heart", active: true });
    const std = reactions.find(([k]) => k === r);
    if (std)
        return h(Fragment, null, std[1]);
    const e = custom.find((x) => x.reaction === r);
    return e ? h("img", { class: "emoji", src: e.url, alt: `:${e.shortcode}:`, title: `:${e.shortcode}:`, width: 20, height: 20 }) : h(Fragment, null, "\uD83D\uDC4D");
}
function ActionIcon({ kind }) {
    const path = kind === "comment" ? "M3 6.7C3 4.4 4.6 3 7 3H17C19.4 3 21 4.6 21 7V14C21 16.4 19.4 18 17 18H8.6L4.5 21.4C3.9 21.9 3 21.5 3 20.7Z" : "M12 3.5C12 2.5 13 2.1 13.8 2.8L22 10.4Q23 11.4 22 12.4L13.8 21.1C13 21.9 12 21.4 12 20.5V16.2C7.6 15.8 5.1 16.3 2.5 18.7C2 19.1 1.4 18.9 1.5 18.2C2.4 12.1 6 8.8 12 8Z";
    return h("svg", { width: "22", height: "22", viewBox: "0 0 24 24", "aria-hidden": "true", fill: "none", stroke: "currentColor", "stroke-width": "2.15", "stroke-linejoin": "round", "stroke-linecap": "round" },
        h("path", { d: path }));
}
function postCounter(n) {
    if (n >= 1e9)
        return Math.floor(n / 1e9) + "B";
    if (n >= 1e6)
        return Math.floor(n / 1e6) + "M";
    return n >= 10000 ? Math.floor(n / 1000) + "K" : String(n);
}
function PostDate({ post }) {
    const locale = useWallLocale();
    const date = new Date(post.created_at);
    if (isNaN(date.getTime()))
        return null;
    const stamp = date.toLocaleDateString(locale, { day: "numeric", month: "short" }).replace(/\.$/, "");
    return h("a", { class: "post-footer-time", href: `/p/${post.id}`, title: date.toLocaleString(locale) },
        h("time", { dateTime: post.created_at }, stamp));
}
const audienceLabel = { everyone: "Все", friends: "Друзья", only_me: "Только я", list: "Выбранные друзья" };
// localInput: значение для <input type="datetime-local"> в часовом поясе браузера.
const localInput = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
export function Composer(props) {
    return h(PostEditor, { key: `${me()?.id}:${props.communityId ?? "personal"}`, ...props });
}
function PostEditor({ communityId, onPosted, compact = false, studio = false }) {
    const [studioDraft, setStudioDraft] = useState(false);
    const useStudio = studio || studioDraft;
    const cloudBox = useCloudBox();
    const [showCloudBox, setShowCloudBox] = useState(false);
    const [editorVersion, setEditorVersion] = useState(0);
    const [place, setPlace] = useState(null);
    const [placePicker, setPlacePicker] = useState(false);
    const [advanced, setAdvanced] = useState(!compact);
    const [videos, setVideos] = useState([]);
    const [videoPicker, setVideoPicker] = useState(false);
    const [livePicker, setLivePicker] = useState(false);
    const [text, setText] = useState("");
    const [photos, setPhotos] = useState([]);
    const pending = useRef([]);
    const [previews, setPreviews] = useState([]);
    const sendingPhotos = useRef(false);
    useLayoutEffect(() => () => {
        for (const p of pending.current) {
            p.controller.abort();
            URL.revokeObjectURL(p.url);
        }
        pending.current = [];
    }, []);
    function removePreview(p) {
        if (!pending.current.includes(p))
            return;
        p.controller.abort();
        URL.revokeObjectURL(p.url);
        pending.current = pending.current.filter(x => x !== p);
        setPreviews(pending.current);
    }
    const [docs, setDocs] = useState([]);
    const [uploadingDocs, setUploadingDocs] = useState(false);
    const [routes, setRoutes] = useState([]);
    const [hideEnds, setHideEnds] = useState("200");
    const [poll, setPoll] = useState(null);
    const [audience, setAudience] = useState("everyone");
    const [picked, setPicked] = useState([]);
    const [trial, setTrial] = useState(false);
    const [when, setWhen] = useState(null);
    const [series, setSeries] = useState(0);
    useEffect(() => setSeries(0), [communityId, when === null, !!poll]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [note, setNote] = useState("");
    const draftPath = `/post-drafts/${communityId ? `community-${communityId}` : "personal"}`;
    const fields = { text, photos, docs, videos, routes, poll, audience, picked, when, place, trial, hideEnds, studio_video_guard: useStudio && videos.length > 0 };
    const encode = (v) => v.text || v.photos.length || v.docs.length || v.videos.length || v.routes.length ||
        v.poll || v.place || v.when || v.audience !== "everyone" || v.picked.length || v.trial ? JSON.stringify(v) : "{}";
    const draft = usePostDraft(draftPath, encode(fields), data => {
        const value = {
            text: data.text ?? "", photos: data.photos ?? [], docs: data.docs ?? [], videos: data.videos ?? [], routes: data.routes ?? [],
            poll: data.poll ?? null, audience: data.audience ?? "everyone", picked: data.picked ?? [], when: data.when ?? null,
            place: data.place ?? null, trial: data.trial ?? false, hideEnds: data.hideEnds ?? "200",
            studio_video_guard: data.studio_video_guard === true || (studio && !!data.videos?.length),
        };
        setText(value.text);
        setPhotos(value.photos);
        setDocs(value.docs);
        setVideos(value.videos);
        setRoutes(value.routes);
        setPoll(value.poll);
        setAudience(value.audience);
        setPicked(value.picked);
        setWhen(value.when);
        setPlace(value.place);
        setTrial(value.trial);
        setHideEnds(value.hideEnds);
        setStudioDraft(value.studio_video_guard);
        if (value.when || value.poll || value.audience !== "everyone")
            setAdvanced(true);
        return encode(value);
    });
    const file = useRef(null);
    const docFile = useRef(null);
    const gpxFile = useRef(null);
    const friends = useLoad(() => (audience === "list" ? get(`/users/${me().id}/friends?limit=50`) : Promise.resolve(null)), [audience]);
    async function addPhotos(files) {
        if (!files || busy)
            return;
        const room = Math.max(0, 10 - photos.length - pending.current.length);
        const next = Array.from(files).slice(0, room).map(file => ({
            file, url: URL.createObjectURL(file), controller: new AbortController()
        }));
        if (file.current)
            file.current.value = "";
        if (!next.length)
            return;
        setError(null);
        pending.current = [...pending.current, ...next];
        setPreviews(pending.current);
        if (sendingPhotos.current)
            return;
        sendingPhotos.current = true;
        try {
            while (pending.current.length) {
                const item = pending.current[0];
                const signal = item.controller.signal;
                try {
                    const saved = await uploadAttachment("photo", item.file, { signal });
                    if (!signal.aborted)
                        setPhotos(xs => [...xs, saved]);
                }
                catch (e) {
                    if (!signal.aborted)
                        showActionError(e, setError, "Не удалось загрузить фото");
                }
                finally {
                    removePreview(item);
                }
            }
        }
        finally {
            sendingPhotos.current = false;
        }
    }
    async function addFiles(files) {
        if (!files.length || busy || uploadingDocs)
            return;
        setError(null);
        const images = files.filter(isPhotoFile);
        const documents = files.filter(f => !isPhotoFile(f));
        const photoRoom = Math.max(0, 10 - photos.length - pending.current.length);
        const docRoom = Math.max(0, 10 - docs.length);
        if (images.length)
            void addPhotos(images);
        if (images.length > photoRoom || documents.length > docRoom)
            showActionError(new ApiError(400, "attachment_limit", wallText("upload.limit")), setError);
        if (!documents.length || !docRoom)
            return;
        setUploadingDocs(true);
        try {
            for (const f of documents.slice(0, docRoom)) {
                try {
                    const d = await uploadAttachment("document", f);
                    setDocs(xs => [...xs, d]);
                }
                catch (e) {
                    showActionError(e, setError, "Не удалось загрузить файл");
                }
            }
        }
        finally {
            setUploadingDocs(false);
        }
    }
    async function addRoute(files) {
        const f = files?.[0];
        if (!f)
            return;
        setError(null);
        try {
            setRoutes([...routes, await upload("/routes", f, { hidden_ends_m: hideEnds })]);
        }
        catch (e) {
            setError(e);
        }
        if (gpxFile.current)
            gpxFile.current.value = "";
    }
    async function submit(e) {
        e.preventDefault();
        if (busy || uploadingDocs || pending.current.length)
            return;
        setBusy(true);
        setError(null);
        setNote("");
        const body = { text, location: place, photo_ids: photos.map((x) => x.id), video_ids: videos.map((x) => x.id), document_ids: docs.map((x) => x.id), route_ids: routes.map((x) => x.id) };
        if (trial && videos.length === 1 && !when && !communityId && audience === "everyone")
            body.trial = true;
        if (fields.studio_video_guard)
            body.studio_video_guard = true;
        if (communityId)
            body.community_id = communityId;
        else {
            body.audience = audience;
            if (audience === "list")
                body.audience_ids = picked;
        }
        if (poll)
            body.poll = { ...poll, options: poll.options.filter((o) => o.trim()) };
        if (when)
            body.publish_at = new Date(when).toISOString();
        if (when && communityId && !poll && series)
            body.repeat_days = series;
        try {
            if (!await draft.pause())
                return;
            const r = await post("/posts", body);
            setEditorVersion(v => v + 1);
            setStudioDraft(false);
            setPlace(null);
            setText("");
            setPhotos([]);
            setDocs([]);
            setVideos([]);
            setTrial(false);
            setRoutes([]);
            setPoll(null);
            setWhen(null);
            setAudience("everyone");
            setPicked([]);
            setHideEnds("200");
            await draft.clear();
            if (body.repeat_days)
                setNote("Запланировано 4 публикации. Любую можно изменить или отменить в разделе «Отложенные».");
            else if (when)
                setNote(`Запись выйдет ${new Date(r.publish_at).toLocaleString("ru", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}. Её можно перенести в разделе «Отложенные».`);
            else
                onPosted(r);
        }
        catch (err) {
            showActionError(err, setError);
        }
        finally {
            draft.resume();
            setBusy(false);
        }
    }
    const setOpt = (i, v) => setPoll(poll && { ...poll, options: poll.options.map((o, j) => (j === i ? v : o)) });
    const empty = !text.trim() && photos.length === 0 && docs.length === 0 && videos.length === 0 && routes.length === 0 && !poll;
    const liveId = livePostId(text, location.origin);
    const idle = compact && empty && !advanced && !busy && !uploadingDocs && !previews.length &&
        !place && !placePicker && !videoPicker && !livePicker && !showCloudBox && !when && !error && !note &&
        !draft.needsLoad && audience === "everyone";
    return (h("form", { ...fileDrop(addFiles, busy || uploadingDocs), class: `composer${compact ? " composer-compact" : ""}${advanced ? " composer-expanded" : ""}${idle ? " composer-idle" : ""}`, onSubmit: submit },
        h("div", { class: "composer-input-row" },
            compact && me() && h(Avatar, { user: me(), size: 40 }),
            h("label", { class: "sr-only", for: "composer-text" }, "\u0422\u0435\u043A\u0441\u0442 \u0437\u0430\u043F\u0438\u0441\u0438"),
            h("textarea", { id: "composer-text", disabled: busy, placeholder: compact && me()?.first_name ? `Что нового, ${me().first_name}?` : "Что у вас нового?", value: text, maxLength: 10000, onInput: (e) => setText(e.target.value), rows: text.split("\n").length > 2 ? 5 : compact && !text ? 1 : 2 }),
            compact && h("button", { type: "button", class: "composer-more icon-btn", "aria-expanded": advanced, title: advanced ? "Свернуть инструменты" : "Вложения и настройки записи", "aria-label": "\u0415\u0449\u0451 \u0438\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442\u044B \u0437\u0430\u043F\u0438\u0441\u0438", onClick: () => setAdvanced(!advanced) },
                h(Icon, { name: "plus" }))),
        h(AIText, { key: editorVersion, text: text, apply: setText, publication: true, disabled: busy }),
        videos.length > 0 && h("ul", { class: "doc-list" }, videos.map(v => h("li", { key: v.id, class: "doc" },
            h(Icon, { name: "video" }),
            h("span", { class: "doc-name" }, v.title),
            h("button", { type: "button", class: "icon-btn", "aria-label": `Убрать видео ${v.title}`, onClick: () => setVideos(videos.filter(x => x.id !== v.id)) }, "\u00D7")))),
        videos.length === 1 && !when && !communityId && audience === "everyone" && h("label", null,
            h("input", { type: "checkbox", checked: trial, onChange: e => setTrial(e.currentTarget.checked) }),
            " \u041F\u0440\u043E\u0431\u043D\u044B\u0439 \u043F\u043E\u043A\u0430\u0437 \u043D\u0430 24 \u0447\u0430\u0441\u0430. \u0412 \u043B\u0435\u043D\u0442\u0435 \u043A\u043B\u0438\u043F \u0443\u0432\u0438\u0434\u0438\u0442 \u043D\u043E\u0432\u0430\u044F \u0430\u0443\u0434\u0438\u0442\u043E\u0440\u0438\u044F. \u041F\u043E \u043F\u0440\u044F\u043C\u043E\u0439 \u0441\u0441\u044B\u043B\u043A\u0435 \u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D \u0432\u0441\u0435\u043C. \u0417\u0430\u0442\u0435\u043C \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u0443 \u043F\u043E\u0434\u043F\u0438\u0441\u0447\u0438\u043A\u043E\u0432. \u041D\u0443\u0436\u0435\u043D \u0441\u0432\u043E\u0439 \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0439 \u043A\u043B\u0438\u043F \u0434\u043E 3 \u043C\u0438\u043D\u0443\u0442."),
        videoPicker && h(PostVideoPicker, { selected: videos, close: () => setVideoPicker(false), choose: v => { setVideos([...videos, v]); setVideoPicker(false); } }),
        (photos.length > 0 || previews.length > 0) && (h("ul", { class: "composer-photos" },
            photos.map((p) => (h("li", { key: p.id },
                h("img", { src: p.thumb_url, alt: "" }),
                h("button", { type: "button", class: "icon-btn", "aria-label": "\u0423\u0431\u0440\u0430\u0442\u044C \u0444\u043E\u0442\u043E", onClick: () => setPhotos(xs => xs.filter(x => x !== p)) }, "\u00D7")))),
            previews.map(p => h("li", { key: p.url, class: "sn-photo-pending" },
                h("img", { src: p.url, alt: p.file.name }),
                h("span", { role: "status" }, "\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430\u2026"),
                h("button", { type: "button", class: "icon-btn", "aria-label": "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0443 \u0444\u043E\u0442\u043E", onClick: () => removePreview(p) }, "\u00D7"))))),
        docs.length > 0 && (h("ul", { class: "doc-list" }, docs.map((d) => (h("li", { key: d.id, class: "doc" },
            h("span", { class: "doc-ext", "aria-hidden": "true" }, d.ext),
            h("span", { class: "doc-name" },
                d.title,
                h("span", { class: "muted" },
                    " \u00B7 ",
                    fileSize(d.size))),
            h("button", { type: "button", class: "icon-btn", "aria-label": `Убрать документ ${d.title}`, onClick: () => setDocs(docs.filter((x) => x !== d)) }, "\u00D7")))))),
        routes.length > 0 && (h("ul", { class: "doc-list" }, routes.map((r) => (h("li", { key: r.id, class: "doc" },
            h("span", { class: "doc-ext", "aria-hidden": "true" }, "gpx"),
            h("span", { class: "doc-name" },
                r.title,
                h("span", { class: "muted" },
                    " \u00B7 ",
                    km(r.distance_m),
                    r.max_ele !== null ? ` · ↑ ${r.gain_m} м` : "")),
            h("button", { type: "button", class: "icon-btn", "aria-label": `Убрать трек ${r.title}`, onClick: () => setRoutes(routes.filter((x) => x !== r)) }, "\u00D7")))))),
        poll && (h("fieldset", { class: "poll-edit" },
            h("legend", null, "\u041E\u043F\u0440\u043E\u0441"),
            h("label", { class: "sr-only", for: "poll-q" }, "\u0412\u043E\u043F\u0440\u043E\u0441"),
            h("input", { id: "poll-q", placeholder: "\u0412\u043E\u043F\u0440\u043E\u0441", maxLength: 255, value: poll.question, onInput: (e) => setPoll({ ...poll, question: e.target.value }) }),
            poll.options.map((o, i) => (h("div", { class: "row tight", key: i },
                h("label", { class: "sr-only", for: `poll-o${i}` },
                    "\u0412\u0430\u0440\u0438\u0430\u043D\u0442 ",
                    i + 1),
                h("input", { id: `poll-o${i}`, placeholder: `Вариант ${i + 1}`, maxLength: 100, value: o, onInput: (e) => setOpt(i, e.target.value) }),
                poll.options.length > 2 && h("button", { type: "button", class: "icon-btn", "aria-label": `Убрать вариант ${i + 1}`, onClick: () => setPoll({ ...poll, options: poll.options.filter((_, j) => j !== i) }) }, "\u00D7")))),
            h("div", { class: "row tight" },
                poll.options.length < 10 && h("button", { type: "button", class: "link", onClick: () => setPoll({ ...poll, options: [...poll.options, ""] }) }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0432\u0430\u0440\u0438\u0430\u043D\u0442"),
                h("label", null,
                    h("input", { type: "checkbox", checked: poll.multiple, onChange: (e) => setPoll({ ...poll, multiple: e.target.checked }) }),
                    " \u041D\u0435\u0441\u043A\u043E\u043B\u044C\u043A\u043E \u043E\u0442\u0432\u0435\u0442\u043E\u0432"),
                h("label", null,
                    h("input", { type: "checkbox", checked: poll.anonymous, onChange: (e) => setPoll({ ...poll, anonymous: e.target.checked }) }),
                    " \u0410\u043D\u043E\u043D\u0438\u043C\u043D\u044B\u0439"),
                h("button", { type: "button", class: "link", onClick: () => setPoll(null) }, "\u0423\u0431\u0440\u0430\u0442\u044C \u043E\u043F\u0440\u043E\u0441")))),
        audience === "list" && !communityId && (h("fieldset", { class: "audience-pick" },
            h("legend", null, "\u041A\u043E\u043C\u0443 \u043F\u043E\u043A\u0430\u0437\u0430\u0442\u044C"),
            !friends.data ? h(Loading, null) : friends.data.items.length === 0 ? h("p", { class: "muted" }, "\u0414\u0440\u0443\u0437\u0435\u0439 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442.") :
                friends.data.items.map((f) => (h("label", { key: f.id },
                    h("input", { type: "checkbox", checked: picked.includes(f.id), onChange: (e) => setPicked(e.target.checked ? [...picked, f.id] : picked.filter((x) => x !== f.id)) }),
                    " ",
                    fullName(f)))))),
        when !== null && (h("div", { class: "row tight" },
            h("label", { for: "publish-at" }, "\u041E\u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u0442\u044C"),
            h("input", { id: "publish-at", type: "datetime-local", value: when, min: localInput(new Date()), onInput: (e) => setWhen(e.target.value) }),
            communityId && !poll && h("label", null,
                "\u041F\u043E\u0432\u0442\u043E\u0440 ",
                h("select", { value: series, onChange: e => setSeries(+e.currentTarget.value) },
                    h("option", { value: 0 }, "\u041E\u0434\u0438\u043D \u0440\u0430\u0437"),
                    h("option", { value: 1 }, "4 \u0434\u043D\u044F \u043F\u043E\u0434\u0440\u044F\u0434"),
                    h("option", { value: 7 }, "4 \u043D\u0435\u0434\u0435\u043B\u0438 \u043F\u043E\u0434\u0440\u044F\u0434"))),
            h("button", { type: "button", class: "link", onClick: () => setWhen(null) }, "\u0421\u0435\u0439\u0447\u0430\u0441"))),
        h(ErrorLine, { error: error }),
        note && h("p", { class: "note", role: "status" }, note),
        draft.status && h("p", { class: "post-draft-hint", role: "status" },
            draft.status,
            draft.needsLoad && h("button", { type: "button", class: "link", disabled: busy || uploadingDocs || previews.length > 0, onClick: draft.reload }, "\u0417\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0432\u0435\u0440\u0441\u0438\u044E \u0438\u0437 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430")),
        livePicker && h(LivePostPicker, { close: () => setLivePicker(false), choose: id => { setText(value => `${value.trim()}${value.trim() ? "\n" : ""}${location.origin}/live/${id}`); setLivePicker(false); } }),
        liveId !== null && h(LivePostCard, { key: liveId, id: liveId, poster: photos[0]?.url }),
        useStudio && !empty && h(StudioPreview, { audience: communityId ? "По правилам сообщества" : audienceLabel[audience] + (audience === "list" ? " · " + picked.length : ""), text: text, photos: photos, docs: docs, routes: routes, videos: videos, poll: poll, when: when }),
        h("div", { class: "row composer-advanced", hidden: !advanced },
            h("button", { type: "button", class: "ghost", disabled: busy || uploadingDocs || previews.length > 0 || draft.needsLoad, onClick: draft.save }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0447\u0435\u0440\u043D\u043E\u0432\u0438\u043A"),
            h("button", { type: "button", class: "ghost", disabled: busy || uploadingDocs || previews.length > 0, onClick: draft.reload }, "\u0417\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0447\u0435\u0440\u043D\u043E\u0432\u0438\u043A")),
        place && h("div", { class: "geo-attached" },
            h(LocationLink, { place: place }),
            h("button", { type: "button", class: "link", onClick: () => setPlace(null) }, "\u0423\u0431\u0440\u0430\u0442\u044C \u043C\u0435\u0441\u0442\u043E")),
        placePicker && h(LocationPicker, { initial: place, hint: "\u041C\u0435\u0441\u0442\u043E \u0443\u0432\u0438\u0434\u044F\u0442 \u0442\u0435 \u0436\u0435 \u043B\u044E\u0434\u0438, \u043A\u043E\u0442\u043E\u0440\u044B\u043C \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430 \u0437\u0430\u043F\u0438\u0441\u044C.", onClose: () => setPlacePicker(false), onSave: async (value) => { setPlace(value); setPlacePicker(false); } }),
        showCloudBox && cloudBox && h(ChatDialog, { title: "CloudBox", close: () => setShowCloudBox(false) },
            h(CloudBoxPicker, { onPhoto: image => {
                    if (busy || photos.length + pending.current.length >= 10)
                        return false;
                    void addPhotos([image]);
                    setShowCloudBox(false);
                    return true;
                }, base: cloudBox, draft: text, limit: 10000, disabled: busy, apply: value => { setText(value); setShowCloudBox(false); } })),
        (!empty || advanced) && h(AudienceHint, { audience: audience, community: !!communityId }),
        h("div", { class: "composer-bar" },
            h("div", { class: "composer-tools" },
                h("button", { type: "button", class: "ghost composer-attachment composer-live", title: "\u041F\u0440\u0438\u043A\u0440\u0435\u043F\u0438\u0442\u044C \u0442\u0440\u0430\u043D\u0441\u043B\u044F\u0446\u0438\u044E", "aria-label": "\u041F\u0440\u0438\u043A\u0440\u0435\u043F\u0438\u0442\u044C \u0442\u0440\u0430\u043D\u0441\u043B\u044F\u0446\u0438\u044E", "aria-expanded": livePicker, disabled: liveId !== null, onClick: () => setLivePicker(!livePicker) },
                    h(Icon, { name: "video" }),
                    h("span", null, "\u042D\u0444\u0438\u0440")),
                h("button", { type: "button", class: "ghost composer-attachment", title: "\u0423\u043A\u0430\u0437\u0430\u0442\u044C \u043C\u0435\u0441\u0442\u043E", "aria-label": "\u0423\u043A\u0430\u0437\u0430\u0442\u044C \u043C\u0435\u0441\u0442\u043E", onClick: () => setPlacePicker(true) },
                    h(Icon, { name: "map" })),
                h("input", { ref: file, type: "file", accept: "image/jpeg,image/png,image/gif", multiple: true, hidden: true, onChange: (e) => addPhotos(e.target.files) }),
                h("input", { ref: docFile, type: "file", multiple: true, hidden: true, accept: attachmentAccept, onChange: e => { const files = Array.from(e.currentTarget.files || []); e.currentTarget.value = ""; void addFiles(files); } }),
                h("input", { ref: gpxFile, type: "file", accept: ".gpx,application/gpx+xml", hidden: true, "data-kind": "gpx", onChange: (e) => addRoute(e.target.files) }),
                h("button", { title: "\u0424\u043E\u0442\u043E", "aria-label": "\u0424\u043E\u0442\u043E", type: "button", class: "ghost composer-attachment", onClick: () => file.current?.click(), disabled: busy || photos.length + previews.length >= 10 },
                    h(Icon, { name: "photo" }),
                    compact && h("span", null, "\u0424\u043E\u0442\u043E")),
                (compact || useStudio) && h("button", { type: "button", class: "ghost composer-attachment", disabled: videos.length >= 5, onClick: () => setVideoPicker(true) },
                    h(Icon, { name: "video" }),
                    h("span", null, "\u0412\u0438\u0434\u0435\u043E")),
                h("button", { title: wallText("upload.hint"), "aria-label": "\u0414\u043E\u043A\u0443\u043C\u0435\u043D\u0442", type: "button", class: "ghost composer-attachment", onClick: () => docFile.current?.click(), disabled: busy || uploadingDocs || (docs.length >= 10 && photos.length + previews.length >= 10) },
                    h(Icon, { name: "file" }),
                    compact && h("span", null, "\u0424\u0430\u0439\u043B")),
                h("span", { class: "track-pick composer-advanced", hidden: !advanced },
                    h("button", { title: "\u0422\u0440\u0435\u043A GPX", "aria-label": "\u0422\u0440\u0435\u043A GPX", type: "button", class: "ghost", onClick: () => gpxFile.current?.click(), disabled: routes.length >= 3 },
                        h(Icon, { name: "map" })),
                    h("span", { class: "composer-select", title: "\u041F\u0440\u0438\u0432\u0430\u0442\u043D\u043E\u0441\u0442\u044C \u0442\u0440\u0435\u043A\u0430" },
                        h(Icon, { name: "shield" }),
                        h("select", { "aria-label": "\u0421\u043A\u0440\u044B\u0442\u044C \u043D\u0430\u0447\u0430\u043B\u043E \u0438 \u043A\u043E\u043D\u0435\u0446 \u0442\u0440\u0435\u043A\u0430", title: "\u0421\u043A\u0440\u044B\u0442\u044C \u043D\u0430\u0447\u0430\u043B\u043E \u0438 \u043A\u043E\u043D\u0435\u0446 \u0442\u0440\u0435\u043A\u0430, \u0447\u0442\u043E\u0431\u044B \u043F\u043E \u043D\u0435\u043C\u0443 \u043D\u0435\u043B\u044C\u0437\u044F \u0431\u044B\u043B\u043E \u043D\u0430\u0439\u0442\u0438 \u0432\u0430\u0448 \u0434\u043E\u043C", value: hideEnds, onChange: (e) => setHideEnds(e.target.value) },
                            h("option", { value: "0" }, "\u043A\u043E\u043D\u0446\u044B \u0432\u0438\u0434\u043D\u044B"),
                            h("option", { value: "200" }, "\u0441\u043A\u0440\u044B\u0442\u044C 200 \u043C"),
                            h("option", { value: "500" }, "\u0441\u043A\u0440\u044B\u0442\u044C 500 \u043C"),
                            h("option", { value: "1000" }, "\u0441\u043A\u0440\u044B\u0442\u044C 1 \u043A\u043C")))),
                advanced && cloudBox && h("button", { type: "button", class: "ghost composer-attachment", style: "width:auto", "aria-haspopup": "dialog", disabled: busy, onClick: () => setShowCloudBox(true) }, "CloudBox"),
                advanced && h("button", { title: "\u041E\u043F\u0440\u043E\u0441", "aria-label": "\u041E\u043F\u0440\u043E\u0441", type: "button", class: "ghost", "aria-pressed": !!poll, onClick: () => setPoll(poll ? null : { question: "", options: ["", ""], multiple: false, anonymous: false }) },
                    h(Icon, { name: "poll" })),
                advanced && h("button", { title: "\u041E\u0442\u043B\u043E\u0436\u0438\u0442\u044C", "aria-label": "\u041E\u0442\u043B\u043E\u0436\u0438\u0442\u044C", type: "button", class: "ghost", "aria-pressed": when !== null, onClick: () => setWhen(when === null ? localInput(new Date(Date.now() + 3600_000)) : null) },
                    h(Icon, { name: "calendar" })),
                !communityId && (h("span", { class: "composer-select composer-audience", title: audienceLabel[audience] },
                    h(Icon, { name: "people" }),
                    compact && h("span", { "aria-hidden": "true" }, audienceLabel[audience]),
                    h("select", { "aria-label": "\u041A\u0442\u043E \u0443\u0432\u0438\u0434\u0438\u0442 \u0437\u0430\u043F\u0438\u0441\u044C", value: audience, onChange: (e) => setAudience(e.target.value) }, Object.keys(audienceLabel).map((a) => h("option", { key: a, value: a }, audienceLabel[a])))))),
            h("button", { type: "submit", class: "primary", disabled: busy || uploadingDocs || previews.length > 0 || empty || (audience === "list" && picked.length === 0 && !communityId) }, busy ? "Публикуем…" : when ? "Запланировать" : "Опубликовать"))));
}
function PostVideoPicker({ selected, choose, close }) {
    const dialog = useRef(null);
    const list = useLoad(() => get(`/users/${me().id}/videos?limit=50`), []);
    useEffect(() => { const previous = document.activeElement; dialog.current?.showModal(); return () => previous?.focus(); }, []);
    return h("dialog", { ref: dialog, class: "post-video-picker", "aria-label": "\u0412\u0438\u0434\u0435\u043E \u043A \u0437\u0430\u043F\u0438\u0441\u0438", onCancel: e => { e.preventDefault(); close(); }, onClick: e => { if (e.target === e.currentTarget)
            close(); } },
        h("header", null,
            h("h2", null, "\u0412\u0438\u0434\u0435\u043E \u043A \u0437\u0430\u043F\u0438\u0441\u0438"),
            h("button", { type: "button", class: "icon-btn", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0432\u044B\u0431\u043E\u0440 \u0432\u0438\u0434\u0435\u043E", onClick: close }, "\u00D7")),
        h("p", { class: "muted" }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043E\u0431\u0440\u0430\u0431\u043E\u0442\u0430\u043D\u043D\u043E\u0435 \u0432\u0438\u0434\u0435\u043E \u0438\u0437 \u0441\u0432\u043E\u0435\u0439 \u0431\u0438\u0431\u043B\u0438\u043E\u0442\u0435\u043A\u0438."),
        h(ErrorLine, { error: list.error }),
        !list.data && !list.error && h(Loading, null),
        h("div", { class: "post-video-choices" }, list.data?.items.filter(v => !v.status || v.status === "ready").map(v => h("button", { type: "button", key: v.id, disabled: selected.some(x => x.id === v.id), onClick: () => choose(v) },
            v.poster_url && h("img", { src: v.poster_url, alt: "" }),
            h("span", null, v.title)))),
        list.data && !list.data.items.some(v => !v.status || v.status === "ready") && h("p", null, "\u0413\u043E\u0442\u043E\u0432\u044B\u0445 \u0432\u0438\u0434\u0435\u043E \u043F\u043E\u043A\u0430 \u043D\u0435\u0442."),
        h("div", { class: "row" },
            h("a", { href: "/videos", target: "_blank", rel: "noopener" }, "\u0417\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C \u0432\u0438\u0434\u0435\u043E \u0432 \u043D\u043E\u0432\u043E\u0439 \u0432\u043A\u043B\u0430\u0434\u043A\u0435"),
            h("button", { type: "button", class: "ghost", onClick: list.reload }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C")));
}
export function DocList({ docs }) {
    const [error, setError] = useState(null);
    return (h(Fragment, null,
        h("ul", { class: "doc-list" }, docs.map((d) => (h("li", { key: d.id, class: "doc" },
            h("span", { class: "doc-ext", "aria-hidden": "true" }, d.ext),
            h("button", { class: "link doc-name", onClick: () => saveFile(d.url, `${d.title}.${d.ext}`).catch(setError) },
                d.title,
                ".",
                d.ext),
            h("span", { class: "muted" }, fileSize(d.size)))))),
        h(ErrorLine, { error: error })));
}
function PollView({ postId, initial }) {
    const [poll, setPoll] = useState(initial);
    const [chosen, setChosen] = useState([]);
    const [error, setError] = useState(null);
    const voted = poll.my_votes.length > 0;
    const canVote = !poll.closed && !voted;
    async function vote(ids) {
        setError(null);
        try {
            setPoll(await post(`/posts/${postId}/poll/votes`, { option_ids: ids }));
            setChosen([]);
        }
        catch (e) {
            setError(e);
        }
    }
    async function retract() {
        setError(null);
        try {
            setPoll(await del(`/posts/${postId}/poll/votes`));
        }
        catch (e) {
            setError(e);
        }
    }
    const total = poll.voters_count;
    return (h("fieldset", { class: "poll" },
        h("legend", null, poll.question),
        h("p", { class: "muted" },
            poll.anonymous ? "Анонимный опрос" : "Публичный опрос",
            poll.multiple && " · несколько ответов",
            poll.closed ? " · завершён" : poll.closes_at ? ` · до ${new Date(poll.closes_at).toLocaleString("ru", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}` : ""),
        h("ul", { class: "poll-options" }, poll.options.map((o) => {
            const pct = o.votes !== null && total > 0 ? Math.round((o.votes / total) * 100) : 0;
            const mine = poll.my_votes.includes(o.id);
            return (h("li", { key: o.id }, canVote ? (poll.multiple ? (h("label", { class: "poll-choice" },
                h("input", { type: "checkbox", checked: chosen.includes(o.id), onChange: (e) => setChosen(e.target.checked ? [...chosen, o.id] : chosen.filter((x) => x !== o.id)) }),
                " ",
                o.text)) : h("button", { class: "poll-choice", onClick: () => vote([o.id]) }, o.text)) : (h("div", { class: mine ? "poll-result mine" : "poll-result" },
                h("span", { class: "poll-bar", style: { width: `${pct}%` }, "aria-hidden": "true" }),
                h("span", { class: "poll-text" },
                    o.text,
                    mine && h("span", { class: "sr-only" }, " (\u0432\u0430\u0448 \u0432\u044B\u0431\u043E\u0440)"),
                    mine && " ✓"),
                o.votes !== null && h("span", { class: "poll-pct" },
                    pct,
                    "%")))));
        })),
        h("div", { class: "row tight" },
            h("span", { class: "muted" }, total === 0 ? "Пока никто не голосовал" : `Проголосовали: ${total}`),
            canVote && poll.multiple && h("button", { class: "primary", disabled: chosen.length === 0, onClick: () => vote(chosen) }, "\u0413\u043E\u043B\u043E\u0441\u043E\u0432\u0430\u0442\u044C"),
            voted && !poll.closed && h("button", { class: "link", onClick: retract }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u0433\u043E\u043B\u043E\u0441")),
        h(ErrorLine, { error: error })));
}
export function PostView({ initial, onDelete, onHide, onTune, profileTools }) {
    const exposure = useRef(null);
    useEffect(() => { const el = exposure.current; if (!el || !window.IntersectionObserver)
        return; const observer = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) {
        observer.disconnect();
        void post(`/posts/${initial.id}/view`).catch(() => { });
    } }, { threshold: 0.25 }); observer.observe(el); return () => observer.disconnect(); }, [initial.id]);
    const [p, setP] = useState(initial);
    const [placePicker, setPlacePicker] = useState(false);
    const [open, setOpen] = useState(false);
    const en = useWallLocale() === "en";
    const [audienceChanged, changed] = useState(false);
    const [picking, setPicking] = useState(null);
    const [extras, setExtras] = useState(false);
    const [photoIndex, setPhotoIndex] = useState(null);
    const mine = me()?.id === p.author.id;
    const [error, setError] = useState(null);
    // Состояние записи меняется только после ответа сервера.
    const act = async (fn) => {
        setError(null);
        try {
            await fn();
        }
        catch (e) {
            showActionError(e, setError);
        }
    };
    const [custom, setCustom] = useState([]);
    useEffect(() => { if (p.community)
        communityEmoji(p.community.id).then(setCustom); }, [p.community?.id]);
    const react = (r) => act(async () => {
        setPicking(null);
        const removing = r === null || r === p.my_reaction;
        const res = removing
            ? await api("DELETE", `/posts/${p.id}/reactions`)
            : await post(`/posts/${p.id}/reactions`, { reaction: r });
        setP(prev => ({ ...prev, my_reaction: removing ? null : r, likes_count: res.likes_count }));
        const updated = await get(`/posts/${p.id}`).catch(() => null);
        if (updated)
            setP(prev => ({ ...prev, reactions: updated.reactions }));
    });
    const remove = () => act(async () => {
        if (!confirm("Удалить запись?"))
            return;
        await del(`/posts/${p.id}`);
        onDelete?.();
    });
    const bookmark = () => act(async () => {
        if (p.bookmarked)
            await del(`/bookmarks/post/${p.id}`);
        else
            await put(`/bookmarks/post/${p.id}`);
        setP(prev => ({ ...prev, bookmarked: !p.bookmarked }));
    });
    const changeAudience = (a, select) => act(async () => {
        select.value = p.audience; // пока сервер не подтвердил, показываем сохранённое значение
        if (a === "list") {
            setError(new ApiError(400, "audience_edit", "Выбрать отдельных друзей можно при создании записи."));
            return;
        }
        setP(await patch(`/posts/${p.id}`, { audience: a }));
        changed(true);
    });
    const top = Object.entries(p.reactions).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const mineR = reactions.find(([r]) => r === p.my_reaction);
    const mineCustom = custom.find((e) => e.reaction === p.my_reaction);
    const picker = h("div", { class: "react-picker", role: "menu" },
        reactions.map(([r, emoji, label]) => h("button", { role: "menuitem", key: r, title: label, "aria-label": label, onClick: () => react(r) }, emoji)),
        custom.map((e) => h("button", { role: "menuitem", key: e.id, title: `:${e.shortcode}:`, "aria-label": e.shortcode, onClick: () => react(e.reaction) },
            h("img", { class: "emoji", src: e.url, alt: "", width: 22, height: 22 }))),
        h("div", { class: "reaction-picker-footer" },
            top.length > 1 && h("span", { class: "react-top" }, top.map(([r]) => h(ReactionIcon, { key: r, r: r, custom: custom }))),
            h(ReactionUsers, { postId: p.id, count: p.likes_count, custom: custom, panel: true })));
    const liveId = livePostId(p.text, location.origin);
    return (h("article", { ref: exposure, class: "post", onKeyDown: e => { if (e.key === "Escape") {
            setExtras(false);
            setPicking(null);
        } }, "aria-labelledby": `post-${p.id}-author` },
        h("header", { class: "post-head" },
            h(Avatar, { user: p.author }),
            h("div", null,
                h("div", { id: `post-${p.id}-author` }, p.community ? h("a", { class: "user-link", href: `/c/${p.community.slug}` }, p.community.name) : h(UserLink, { user: p.author })),
                h("a", { class: "muted", href: `/p/${p.id}` },
                    h(Time, { iso: p.created_at })),
                !p.community && p.audience !== "everyone" && h("span", { class: "muted" },
                    " \u00B7 \u0432\u0438\u0434\u044F\u0442: ",
                    audienceLabel[p.audience].toLowerCase())),
            h("div", { class: "post-tools" },
                h("button", { class: "icon-btn", "aria-label": wallText("chat.react"), "aria-expanded": picking === "head", onClick: () => { setExtras(false); setPicking(picking === "head" ? null : "head"); } },
                    h(Icon, { name: "smile" })),
                h("button", { class: "icon-btn post-bookmark", "aria-label": wallText(p.bookmarked ? "post.unsave" : "post.save"), "aria-pressed": p.bookmarked, onClick: bookmark },
                    h(ActionMark, { kind: "bookmark", item: p.id, active: !!p.bookmarked })),
                h("button", { class: "icon-btn post-options-toggle", "aria-label": wallText("post.actions"), "aria-expanded": extras, onClick: () => { setPicking(null); setExtras(!extras); } },
                    h(Icon, { name: "more" })))),
        picking === "head" && h("div", { class: "post-palette" }, picker),
        extras && h("div", { class: "post-extras post-options" },
            profileTools,
            profileTools !== undefined && mine && !p.location && h("button", { type: "button", class: "chip", onClick: () => { setExtras(false); setPlacePicker(true); } }, "\u0423\u043A\u0430\u0437\u0430\u0442\u044C \u043C\u0435\u0441\u0442\u043E"),
            mine && !p.community && (h("select", { class: "chip-select", "aria-label": wallText("post.audience"), value: p.audience, onChange: (e) => changeAudience(e.currentTarget.value, e.currentTarget) }, Object.keys(audienceLabel).filter((a) => a !== "list" || p.audience === "list").map((a) => h("option", { key: a, value: a }, audienceLabel[a])))),
            mine ? h("button", { class: "chip", onClick: remove }, wallText("post.remove")) : h(ReportButton, { target: { type: "post", id: p.id }, cls: "chip" }),
            h(PostCollection, { p: p }),
            !mine && p.my_reaction && h("button", { type: "button", class: "chip", onClick: () => react(null) },
                wallText("post.unlike"),
                " \u00B7 ",
                en ? "also remove this signal from recommendations" : "также исключить её из рекомендаций"),
            h(PostStatistics, { key: p.id, post: p }),
            h("span", { class: "muted" },
                wallText("post.views"),
                " \u00B7 ",
                p.views ?? 0)),
        mine && !p.community && audienceChanged && h(AudienceHint, { audience: p.audience, community: false }),
        (p.location || (mine && profileTools === undefined)) && h("div", { class: "geo-attached" },
            p.location && h(LocationLink, { place: p.location }),
            " ",
            mine && h("button", { type: "button", class: "link", onClick: () => setPlacePicker(true) }, p.location ? "Изменить место" : "Указать место")),
        placePicker && h(LocationPicker, { initial: p.location, hint: "\u041C\u0435\u0441\u0442\u043E \u0443\u0432\u0438\u0434\u044F\u0442 \u0442\u0435 \u0436\u0435 \u043B\u044E\u0434\u0438, \u043A\u043E\u0442\u043E\u0440\u044B\u043C \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430 \u0437\u0430\u043F\u0438\u0441\u044C.", onClose: () => setPlacePicker(false), onSave: async (value) => { await put(`/posts/${p.id}/location`, { location: value }); setP({ ...p, location: value }); setPlacePicker(false); } }),
        (p.recommendation_reason || (onHide && !mine)) && h("p", { class: "muted post-text" },
            p.recommendation_reason && h("span", null, reasonText(p.recommendation_reason)),
            " ",
            onHide && !mine && h("button", { class: "link", onClick: () => act(() => onHide(p)) }, wallText("post.hide")),
            " ",
            onTune && h("button", { class: "link", onClick: () => onTune(p) }, wallText("feed.why"))),
        h(Credit, { item: p, key: p.id }),
        p.text && h("p", { class: "post-text" },
            h(RichText, { text: p.text })),
        liveId !== null && h(LivePostCard, { key: liveId, id: liveId, poster: p.photos[0]?.url }),
        p.photos.length > 0 && (h("div", { class: `post-photos n${Math.min(p.photos.length, 5)}` }, p.photos.slice(0, 5).map((ph, index) => (h("a", { key: ph.id, href: ph.url, "aria-haspopup": "dialog", "aria-label": `Открыть фотографию ${index + 1} из ${p.photos.length}`, onClick: (e) => {
                if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey)
                    return;
                e.preventDefault();
                setPhotoIndex(index);
            } },
            h("img", { src: p.photos.length > 1 && ph.thumb_url || ph.url, alt: "", loading: "lazy", decoding: "async" }),
            index === 4 && p.photos.length > 5 && h("span", { class: "photo-overflow", "aria-hidden": "true" },
                "+",
                p.photos.length - 5)))))),
        p.tracks.map((t) => (h("div", { class: "track", key: t.id },
            h("span", null,
                t.artist,
                " \u2014 ",
                t.title),
            h("span", { class: "muted" }, duration(t.duration_sec)),
            h("audio", { controls: true, preload: "none", src: t.url })))),
        p.videos.map((v) => h(Video, { key: v.id, src: v.hls_url, mp4: v.mp4_url, poster: v.poster_url, title: v.title })),
        p.routes?.map((r) => h(RouteCard, { key: r.id, route: r })),
        p.documents.length > 0 && h(DocList, { docs: p.documents }),
        p.poll && h(PollView, { postId: p.id, initial: p.poll }),
        h("footer", { class: "post-actions" },
            h("div", { class: "react-wrap" },
                h("button", { class: p.my_reaction ? "chip active" : "chip", "aria-pressed": !!p.my_reaction, title: wallText(p.my_reaction ? "post.unlike" : "post.like"), onClick: () => (p.my_reaction ? react(null) : react("like")), onContextMenu: (e) => { e.preventDefault(); setPicking(picking === "foot" ? null : "foot"); } },
                    p.my_reaction && p.my_reaction !== "like" ? h(ReactionIcon, { r: p.my_reaction, custom: custom })
                        : h(ActionMark, { kind: "heart", item: p.id, active: p.my_reaction === "like" }),
                    h("span", { class: "sr-only" }, mineR ? `Ваша реакция: ${mineR[2]}. Убрать` : mineCustom ? `Ваша реакция: ${mineCustom.shortcode}. Убрать` : wallText("post.like"))),
                picking === "foot" && picker,
                h(ReactionUsers, { postId: p.id, count: p.likes_count, custom: custom })),
            h("button", { class: "chip post-comment-action", "aria-label": wallText("post.comments") + " " + p.comments_count, "aria-expanded": open, onClick: () => setOpen(!open) },
                h(ActionIcon, { kind: "comment" }),
                h("span", null, postCounter(p.comments_count))),
            h(SharePost, { postId: p.id, count: p.shares_count ?? 0, onCount: count => setP(prev => ({ ...prev, shares_count: count })) }),
            h(PostDate, { post: p })),
        h(ErrorLine, { error: error }),
        open && photoIndex === null && h(Comments, { post: p, onCount: (n) => setP(prev => ({ ...prev, comments_count: n })) }),
        photoIndex !== null && h(PhotoViewer, { p: p, initialIndex: photoIndex, close: () => setPhotoIndex(null), react: () => react(p.my_reaction ? null : "like"), bookmark: bookmark, onCount: (n) => setP((current) => ({ ...current, comments_count: n })), error: error })));
}
function PostCollection({ p }) {
    const list = useLoad(() => get("/collections"), []);
    const [notice, setNotice] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    async function save(id) {
        if (!id || busy)
            return;
        setBusy(true);
        setError(null);
        setNotice("");
        try {
            await post(`/collections/${id}/items`, { kind: "post", target: String(p.id) });
            setNotice("Запись в коллекции «" + list.data?.items.find(c => c.id === id)?.title + "».");
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h(Fragment, null,
        list.data?.items.length ? h("select", { disabled: busy, "aria-label": "\u0412 \u043A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u044E", onChange: e => { void save(Number(e.currentTarget.value)); e.currentTarget.value = ""; } },
            h("option", { value: "" }, "\u0412 \u043A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u044E\u2026"),
            list.data.items.map(c => h("option", { key: c.id, value: c.id },
                c.title,
                " \u00B7 ",
                c.visibility === "private" ? "личная" : "публичная"))) : h("a", { href: "/collections" }, "\u041C\u043E\u0438 \u043A\u043E\u043B\u043B\u0435\u043A\u0446\u0438\u0438"),
        !!notice && h("p", { role: "status" }, notice),
        h(ErrorLine, { error: error ?? list.error }));
}
export function ReactionUsers({ postId, count, custom = [], panel = false, comment = false }) {
    const hidden = useHiddenCounts();
    const endpoint = `/${comment ? "comments" : "posts"}/${postId}/reactions`;
    const dialog = useRef(null);
    const [items, setItems] = useState([]);
    const [cursor, setCursor] = useState(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [preview, setPreview] = useState([]);
    const requested = useRef(false);
    useEffect(() => { requested.current = false; setPreview([]); }, [postId, count]);
    const previewUsers = () => { if (requested.current || !count)
        return; requested.current = true; get(`${endpoint}?limit=3`).then(r => setPreview(r.items.map(x => x.user)), () => { requested.current = false; }); };
    useEffect(() => { if (panel && !hidden)
        previewUsers(); }, [panel, postId, count, hidden]);
    const openList = () => { setItems([]); setCursor(null); dialog.current?.showModal(); void load(); };
    const load = async (after = 0) => {
        setBusy(true);
        setError(null);
        try {
            const result = await get(`${endpoint}?limit=50&after=${after}`);
            setItems((old) => after ? [...old, ...result.items] : result.items);
            setCursor(result.next_cursor);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    };
    return h(Fragment, null,
        hidden ? h("button", { type: "button", class: "chip", "aria-label": "\u041F\u043E\u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u0440\u0435\u0430\u043A\u0446\u0438\u0438", onClick: openList }, "\u2026") : h("span", { class: panel ? "reaction-summary reaction-summary-panel" : "reaction-summary", onMouseEnter: previewUsers, onFocus: previewUsers },
            !panel && h("button", { class: "chip reaction-count", title: "\u041F\u043E\u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u0440\u0435\u0430\u043A\u0446\u0438\u0438", "aria-label": wallText("post.likes", { count }), onClick: openList }, comment ? count : postCounter(count)),
            h("span", { class: "reaction-preview" },
                h("span", { class: "reaction-preview-avatars" }, preview.map(user => h(Avatar, { key: user.id, user: user, size: 30 }))),
                h("button", { class: "link", onClick: openList }, count === 0 ? "Пока нет реакций" : `Реакции: ${count}`))),
        h("dialog", { class: "reaction-dialog", ref: dialog, "aria-label": comment ? "Реакции на комментарий" : "Реакции на публикацию", onClick: (e) => { if (e.target === e.currentTarget)
                dialog.current?.close(); }, onKeyDown: (e) => e.stopPropagation() },
            h("header", null,
                h("h2", null, comment ? "Оценили комментарий" : "Оценили публикацию"),
                h("button", { class: "icon-btn", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0441\u043F\u0438\u0441\u043E\u043A", onClick: () => dialog.current?.close() }, "\u00D7")),
            h("ul", null, items.map((item) => h("li", { key: item.user.id },
                h(Avatar, { user: item.user }),
                h(UserLink, { user: item.user }),
                h(ReactionIcon, { r: item.reaction, custom: custom })))),
            !busy && !error && items.length === 0 && h("p", { class: "muted" }, "\u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u0440\u0435\u0430\u043A\u0446\u0438\u0439"),
            h(ErrorLine, { error: error }),
            busy ? h(Loading, null) : error ? h("button", { class: "chip", onClick: () => load(cursor ?? 0) }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C") : cursor !== null && h("button", { class: "chip", onClick: () => load(cursor) }, "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0435\u0449\u0451")));
}
function SharePost({ postId, count, onCount }) {
    const dialog = useRef(null);
    const input = useRef(null);
    const hidden = useHiddenCounts();
    const [copied, setCopied] = useState(false);
    const [manual, setManual] = useState(false);
    const url = new URL(`/p/${postId}`, location.origin).href;
    async function copy() {
        setManual(false);
        setCopied(false);
        try {
            await navigator.clipboard.writeText(url);
        }
        catch {
            input.current?.focus();
            input.current?.select();
            setManual(true);
            return;
        }
        setCopied(true);
        // A successful clipboard operation is independent of the optional counter.
        try {
            const result = await put(`/posts/${postId}/share`);
            onCount(result.shares_count);
        }
        catch { /* Keep the previous count until the next post refresh. */ }
    }
    return h(Fragment, null,
        h("button", { class: "chip post-share-action", title: hidden ? wallText("post.share") : wallText("post.shared", { count }), "aria-label": wallText("post.share"), onClick: () => { setCopied(false); setManual(false); dialog.current?.showModal(); } },
            h(ActionIcon, { kind: "share" }),
            !hidden && h("span", null, postCounter(count))),
        h("dialog", { class: "music-dialog share-post-dialog", ref: dialog, "aria-label": wallText("post.shareTitle") },
            h("h2", null, wallText("post.shareTitle")),
            h("p", null, wallText("post.shareHint")),
            h(ShareNotice, null),
            h("label", null,
                wallText("post.link"),
                h("input", { ref: input, readOnly: true, value: url, onFocus: e => e.currentTarget.select() })),
            h("p", { role: "status" }, copied ? wallText("post.copied") : manual ? wallText("post.manual") : ""),
            h("div", { class: "library-actions" },
                h("button", { class: "primary", onClick: copy }, wallText("post.copy")),
                h("button", { class: "ghost", onClick: () => dialog.current?.close() }, wallText("workflow.close")))));
}
function PhotoViewer({ p, initialIndex, close, react, bookmark, onCount, error }) {
    const dialog = useRef(null);
    const [index, setIndex] = useState(initialIndex);
    const [focusMode, setFocusMode] = useState(false);
    const move = (step) => setIndex((i) => (i + step + p.photos.length) % p.photos.length);
    useEffect(() => {
        const el = dialog.current;
        const previous = document.activeElement;
        const overflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        el.showModal();
        return () => { el.close(); document.body.style.overflow = overflow; previous?.focus(); };
    }, []);
    return h("dialog", { ref: dialog, class: focusMode ? "photo-viewer photo-focus" : "photo-viewer", "aria-label": "\u041F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0444\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u0439", onCancel: (e) => { e.preventDefault(); close(); }, onClick: (e) => { if (e.target === e.currentTarget)
            close(); }, onKeyDown: (e) => {
            if (p.photos.length < 2 || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey ||
                e.target.closest("input, textarea, select, [contenteditable], .photo-details"))
                return;
            if (e.key === "ArrowLeft") {
                e.preventDefault();
                move(-1);
            }
            if (e.key === "ArrowRight") {
                e.preventDefault();
                move(1);
            }
            if (e.key === "Home") {
                e.preventDefault();
                setIndex(0);
            }
            if (e.key === "End") {
                e.preventDefault();
                setIndex(p.photos.length - 1);
            }
        } },
        h("div", { class: "photo-viewer-layout" },
            h("button", { type: "button", class: "photo-close sn-view-close", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440", onClick: close, autoFocus: true },
                h("svg", { width: "22", height: "22", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "aria-hidden": "true" },
                    h("path", { d: "M5 5L19 19M5 19L19 5" }))),
            h("button", { type: "button", class: "photo-expand", "aria-label": "\u041D\u0430 \u0432\u0435\u0441\u044C \u044D\u043A\u0440\u0430\u043D", "aria-pressed": focusMode, title: focusMode ? "Показать описание и комментарии" : "На весь экран", onClick: () => setFocusMode(!focusMode) },
                h("svg", { viewBox: "0 0 24 24", width: "22", height: "22", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "aria-hidden": "true" },
                    h("path", { d: focusMode ? "M8 3v5H3m13-5v5h5M8 21v-5H3m13 5v-5h5" : "M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5" }))),
            h("div", { class: "photo-stage" },
                h("div", { class: "photo-image-wrap" },
                    h(GalleryImage, { step: step => { if ((window.visualViewport?.scale ?? 1) <= 1)
                            move(step); }, photos: p.photos, index: index, label: `Фотография ${index + 1} из ${p.photos.length}` }),
                    p.photos.length > 1 && h(Fragment, null,
                        h("button", { class: "photo-prev", "aria-label": "\u041F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0430\u044F \u0444\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u044F", onClick: () => move(-1) }, "\u2039"),
                        h("button", { class: "photo-next", "aria-label": "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0430\u044F \u0444\u043E\u0442\u043E\u0433\u0440\u0430\u0444\u0438\u044F", onClick: () => move(1) }, "\u203A"))),
                h("footer", { class: "photo-toolbar" },
                    h("span", { role: "status", "aria-atomic": "true" },
                        index + 1,
                        " / ",
                        p.photos.length),
                    h("a", { href: p.photos[index].url, target: "_blank", rel: "noopener", "data-external": true }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043E\u0440\u0438\u0433\u0438\u043D\u0430\u043B"),
                    h("a", { href: `/p/${p.id}` }, "\u041A \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438"))),
            h("aside", { class: "photo-details" },
                h("header", { class: "photo-author" },
                    h(Avatar, { user: p.author }),
                    h("div", null,
                        p.community ? h("a", { href: `/c/${p.community.slug}` }, p.community.name) : h(UserLink, { user: p.author }),
                        h("div", { class: "muted" },
                            h(Time, { iso: p.created_at })))),
                h("div", { class: "photo-description" },
                    h("div", { class: "photo-actions" },
                        h("button", { class: "chip", "aria-pressed": !!p.my_reaction, onClick: react, "aria-label": "\u041D\u0440\u0430\u0432\u0438\u0442\u0441\u044F" },
                            h(ActionMark, { kind: "heart", item: p.id, active: !!p.my_reaction })),
                        h(ReactionUsers, { postId: p.id, count: p.likes_count }),
                        h("button", { class: "chip", "aria-pressed": p.bookmarked, onClick: bookmark },
                            h(ActionMark, { kind: "bookmark", item: p.id, active: !!p.bookmarked }),
                            p.bookmarked ? "В закладках" : "В закладки")),
                    p.text && h("p", { class: "post-text" },
                        h(RichText, { text: p.text })),
                    h(ErrorLine, { error: error })),
                h(Comments, { post: p, onCount: onCount }))));
}
export function Video({ src, mp4, poster, title, onPlay }) {
    const ref = useRef(null);
    const switching = useRef(null);
    const id = (src || mp4 || poster)?.match(/\/video\/([0-9a-f-]{36})\//)?.[1];
    const [panel, setPanel] = useState(null);
    const [draft, setDraft] = useState(null);
    const [resumed, setResumed] = useState(false);
    const [experience, setExperience] = useState(null);
    const captions = draft ?? experience?.captions ?? "";
    const [captionURL, setCaptionURL] = useState("");
    const [quality, setQuality] = useState("");
    const [speed, setSpeed] = useState(1);
    const [clipStart, setClipStart] = useState("0");
    const [clipEnd, setClipEnd] = useState("10");
    const [editBusy, setEditBusy] = useState(false);
    const [editNote, setEditNote] = useState("");
    async function editMedia(action) { setEditBusy(true); setError(null); try {
        await post(`/videos/${id}/edit-media`, { action, start: action === "cover" ? (ref.current?.currentTime ?? 0) : Number(clipStart), end: Number(clipEnd) });
        setEditNote(action === "cover" ? "Обложка обновлена. Обновите страницу для просмотра." : "Фрагмент создан в видеотеке и обрабатывается.");
    }
    catch (e) {
        setError(e);
    }
    finally {
        setEditBusy(false);
    } }
    const [error, setError] = useState(null);
    const lastSave = useRef(0);
    const watched = useRef(0);
    const tick = useRef(0);
    useEffect(() => {
        let active = true;
        setExperience(null);
        setPanel(null);
        setDraft(null);
        setEditNote("");
        setResumed(false);
        setError(null);
        setQuality("");
        switching.current = null;
        lastSave.current = 0;
        watched.current = 0;
        tick.current = 0;
        if (id)
            void get(`/videos/${id}/experience`).then(d => { if (active) {
                setExperience(d);
            } }, e => { if (active)
                setError(e); });
        return () => { active = false; };
    }, [id]);
    useEffect(() => { if (!id || !["queued", "processing"].includes(experience?.caption_status ?? ""))
        return; let alive = true; let timer; const poll = () => { timer = window.setTimeout(async () => { try {
        const data = await get(`/videos/${id}/experience`);
        if (alive) {
            setExperience(data);
        }
    }
    catch { } if (alive)
        poll(); }, 5000); }; poll(); return () => { alive = false; clearTimeout(timer); }; }, [id, experience?.caption_status]);
    async function retryCaptions() { if (editBusy || !experience)
        return; setEditBusy(true); setError(null); try {
        await post(`/videos/${id}/captions/retry`, {});
        setExperience({ ...experience, caption_status: "queued", caption_retry: false });
    }
    catch (e) {
        setError(e);
    }
    finally {
        setEditBusy(false);
    } }
    useEffect(() => { if (!experience?.captions) {
        setCaptionURL("");
        return;
    } const url = URL.createObjectURL(new Blob([experience.captions.replace(/&#34;/g, '"').replace(/&#39;/g, "'")], { type: "text/vtt" })); setCaptionURL(url); return () => URL.revokeObjectURL(url); }, [experience?.captions]);
    const placed = useRef(new WeakSet());
    function placeCaptions() {
        const el = ref.current;
        if (!el || typeof VTTCue === "undefined")
            return;
        const height = el.clientHeight || 200;
        const line = Math.min(83, Math.max(42, 100 - 9000 / height));
        for (const track of Array.from(el.textTracks))
            if (track.kind === "subtitles") {
                for (const cue of Array.from(track.cues ?? [])) {
                    if (!(cue instanceof VTTCue) || (cue.line !== "auto" && !placed.current.has(cue)))
                        continue;
                    placed.current.add(cue);
                    cue.snapToLines = false;
                    cue.line = line;
                    if ("lineAlign" in cue)
                        cue.lineAlign = "end";
                }
            }
    }
    useEffect(() => {
        const el = ref.current;
        if (!el || !captionURL || typeof ResizeObserver === "undefined")
            return;
        const observer = new ResizeObserver(placeCaptions);
        observer.observe(el);
        return () => observer.disconnect();
    }, [captionURL]);
    const [mp4Only, setMp4Only] = useState(false);
    const attempted = useRef(new Set());
    const waiting = useRef(0);
    const stopWaiting = () => window.clearTimeout(waiting.current);
    useEffect(() => {
        attempted.current.clear();
        setMp4Only(false);
        setError(null);
        return stopWaiting;
    }, [id]);
    function watchBuffer() {
        const el = ref.current;
        if (!el || el.paused || el.ended)
            return;
        stopWaiting();
        const start = el.currentTime;
        waiting.current = window.setTimeout(() => {
            if (!el.paused && !el.ended && el.readyState < 3 && el.currentTime === start)
                recover();
        }, 12000);
    }
    // Source errors do not bubble. Let the browser try the next <source>
    // before taking over, and try each actual URL at most once.
    function recover() {
        const el = ref.current;
        if (!el)
            return;
        stopWaiting();
        const failed = el.currentSrc || el.querySelectorAll("source")[el.querySelectorAll("source").length - 1]?.src;
        if (!failed || attempted.current.has(failed))
            return;
        attempted.current.add(failed);
        const sources = experience?.video.mp4_sources ?? {};
        const choices = [quality, "360p", ...Object.keys(sources), ""];
        const alternative = choices.find(q => {
            const url = q ? sources[q] : mp4Default;
            return url && !attempted.current.has(new URL(url, location.href).href);
        });
        switching.current ??= { position: el.currentTime || 0, playing: !el.paused || el.error !== null };
        if (alternative !== undefined) {
            setMp4Only(true);
            setQuality(alternative);
            setError(null);
            return;
        }
        const resume = switching.current;
        switching.current = null;
        setError(new VideoFailure(() => {
            attempted.current.clear();
            setError(null);
            switching.current = resume;
            if (mp4Only || quality) {
                setMp4Only(false);
                setQuality("");
            }
            else {
                el.preload = "metadata";
                el.load();
            }
        }));
    }
    useEffect(() => { if (switching.current && ref.current) {
        ref.current.preload = "metadata";
        ref.current.load();
    } }, [quality, mp4Only]);
    function changeQuality(next) {
        const el = ref.current;
        if (next === quality || !el)
            return;
        switching.current ??= { position: Number.isFinite(el.currentTime) ? el.currentTime : 0, playing: !el.paused && !el.ended };
        stopWaiting();
        attempted.current.clear();
        setMp4Only(false);
        setError(null);
        setQuality(next);
    }
    function loaded() {
        const el = ref.current;
        if (!el)
            return;
        el.playbackRate = speed;
        const previous = switching.current;
        if (!previous)
            return;
        switching.current = null;
        el.currentTime = Math.min(previous.position, Number.isFinite(el.duration) ? Math.max(0, el.duration - 0.05) : previous.position);
        if (previous.playing)
            void el.play().catch(setError);
    }
    function progress(force = false) {
        const el = ref.current;
        if (!id || !el || !Number.isFinite(el.currentTime))
            return;
        const now = performance.now();
        if (!el.paused && tick.current)
            watched.current += Math.min((now - tick.current) / 1000, 2);
        tick.current = now;
        if (!force && now - lastSave.current < 15000)
            return;
        lastSave.current = now;
        const seconds = Math.min(watched.current, 30);
        watched.current = 0;
        void put(`/videos/${id}/progress`, { position: el.currentTime, watched: seconds }).catch(setError);
    }
    // Браузер берёт первый источник, который умеет играть: HLS (Safari, iOS,
    // Android — с подстройкой качества под сеть) или MP4 (остальные).
    const hls = !mp4Only && !!src && document.createElement("video").canPlayType("application/vnd.apple.mpegurl") !== "";
    const mp4Default = mp4 || experience?.video.mp4_url;
    const mp4Source = quality ? (experience?.video.mp4_sources?.[quality] || mp4Default) : mp4Default;
    const availableQualities = hls ? (experience?.video.qualities ?? []) : Object.keys(experience?.video.mp4_sources ?? {}).sort((a, b) => parseInt(a) - parseInt(b));
    const cues = useMemo(() => transcript(experience?.captions || ""), [experience?.captions]);
    const status = experience?.caption_status || "";
    const message = (status === "author" && !experience?.captions) ? "" : { queued: "Субтитры в очереди", processing: "Распознаём речь…", no_speech: "В этом видео не удалось распознать речь.", failed: "Не удалось распознать речь автоматически.", ready: "Субтитры созданы автоматически. Возможны ошибки.", author: "Субтитры добавлены автором." }[status] || "";
    function openPanel(next) {
        setPanel(next);
        setEditNote("");
        setError(null);
        if (next && next !== "summary")
            ref.current?.pause();
    }
    function seekTo(time) {
        const el = ref.current;
        if (!el)
            return;
        openPanel(null);
        el.currentTime = time;
        void el.play().catch(setError);
    }
    async function updateAudience(audience) {
        if (editBusy || !experience || audience === experience.video.audience)
            return;
        setError(null);
        setEditBusy(true);
        try {
            await put(`/videos/${id}/audience`, { audience });
            setExperience(old => old && ({ ...old, video: { ...old.video, audience } }));
            setEditNote("Доступ изменён");
        }
        catch (e) {
            setError(e);
        }
        finally {
            setEditBusy(false);
        }
    }
    async function saveCaptions() {
        if (!experience || editBusy || draft === null)
            return;
        if (captions && (!captions.startsWith("WEBVTT") || new Blob([captions]).size > 200000)) {
            setError(new Error("Добавьте заголовок WEBVTT и проверьте размер текста. Допустимо до 200 КБ."));
            return;
        }
        if (!captions && experience.captions && !confirm("Удалить все субтитры этого видео?"))
            return;
        setError(null);
        setEditBusy(true);
        try {
            await put(`/videos/${id}/captions`, { content: captions });
            setExperience(old => old && ({ ...old, captions, caption_status: captions ? "author" : "", caption_retry: false }));
            setDraft(null);
            setEditNote(captions ? "Субтитры сохранены" : "Субтитры удалены");
        }
        catch (e) {
            setError(e);
        }
        finally {
            setEditBusy(false);
        }
    }
    const manage = panel === "access" || panel === "captions" || panel === "edit";
    const empty = message || "У этого видео пока нет субтитров.";
    const canPlay = hls || !!mp4Source;
    return (h("figure", { class: "video" },
        h("div", { class: "video-stage" },
            hls || mp4Source ? (h("video", { ref: ref, onPlay: () => { setResumed(true); tick.current = performance.now(); onPlay?.(); }, onTimeUpdate: () => progress(), onPause: () => { if (!switching.current)
                    progress(true); }, onEnded: () => progress(true), onLoadedMetadata: loaded, onError: recover, onWaiting: watchBuffer, onPlaying: stopWaiting, preload: "none", poster: poster, playsInline: true },
                hls && h("source", { src: quality && id ? `/video/${id}/${quality}.m3u8` : src, type: "application/vnd.apple.mpegurl", onError: mp4Source ? undefined : recover }),
                mp4Source && h("source", { src: mp4Source, type: "video/mp4", onError: recover }),
                captionURL && h("track", { key: captionURL, kind: "subtitles", label: "\u0421\u0443\u0431\u0442\u0438\u0442\u0440\u044B", src: captionURL, onLoad: placeCaptions, default: true }))) : (h("div", { class: "video-fallback", style: { backgroundImage: `url("${poster}")` } },
                h("p", null, "\u0412\u0438\u0434\u0435\u043E \u0435\u0449\u0451 \u0433\u043E\u0442\u043E\u0432\u0438\u0442\u0441\u044F \u0434\u043B\u044F \u044D\u0442\u043E\u0433\u043E \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430. \u041E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u0435\u0433\u043E \u043D\u0430 \u0442\u0435\u043B\u0435\u0444\u043E\u043D\u0435 \u0438\u043B\u0438 \u0432 Safari."))),
            (hls || mp4Source) && h(VideoControls, { video: ref, qualities: availableQualities, quality: quality, onQuality: changeQuality, speed: speed, onSpeed: rate => { setSpeed(rate); if (ref.current)
                    ref.current.playbackRate = rate; }, hasCaptions: !!captionURL })),
        title && h("figcaption", null, title),
        experience && id && h(Fragment, null,
            h("div", { class: "sn-video-actions" },
                canPlay && !resumed && experience.position > 0 && h("button", { type: "button", class: "sn-resume", onClick: () => seekTo(experience.position) },
                    h(Glyph, { name: "play" }),
                    "\u041F\u0440\u043E\u0434\u043E\u043B\u0436\u0438\u0442\u044C \u0441 ",
                    duration(Math.floor(experience.position))),
                h("button", { type: "button", class: "sn-action", onClick: () => openPanel("text"), "aria-haspopup": "dialog" },
                    h(Glyph, { name: "text" }),
                    "\u0422\u0435\u043A\u0441\u0442"),
                h("button", { type: "button", class: "sn-action", onClick: () => openPanel("summary"), "aria-haspopup": "dialog" },
                    h(Glyph, { name: "spark" }),
                    "\u041F\u0435\u0440\u0435\u0441\u043A\u0430\u0437"),
                experience.can_edit && h("button", { type: "button", class: "sn-action", onClick: () => openPanel("access"), "aria-haspopup": "dialog" },
                    h(Glyph, { name: "edit" }),
                    "\u0423\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435")),
            message && h("p", { role: "status", class: "video-caption-status" + (cues.length ? " sr-only" : "") }, message),
            panel === "text" && h(VideoSheet, { title: "\u0422\u0435\u043A\u0441\u0442 \u0432\u0438\u0434\u0435\u043E", close: () => openPanel(null) },
                h("p", { class: "sn-caption-hint" }, cues.length ? (status === "ready" ? "Автоматическая расшифровка. Возможны ошибки." : "Субтитры автора.") : empty),
                cues.length > 0 && h(VideoTranscript, {
                    key: id, cues, duration,
                    seek: canPlay ? seekTo : undefined }),
                experience.can_edit && h("button", { type: "button", class: "sn-soft", onClick: () => openPanel("captions") },
                    h(Glyph, { name: "edit" }),
                    cues.length ? "Редактировать" : "Добавить субтитры")),
            h(VideoSummary, { key: id, id: id, captions: experience.captions, open: panel === "summary", close: () => openPanel(null), status: status, title: experience.video.title, description: experience.video.description, seek: canPlay ? seekTo : undefined }),
            manage && experience.can_edit && h(VideoSheet, { title: "\u0423\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u0432\u0438\u0434\u0435\u043E", close: () => openPanel(null) },
                h("div", { class: "sn-video-tabs", role: "group", "aria-label": "\u0420\u0430\u0437\u0434\u0435\u043B \u0443\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u044F" }, ["access", "captions", "edit"].map((tab, i) => h("button", { type: "button", class: "sn-tab", disabled: editBusy, "aria-pressed": panel === tab, onClick: () => openPanel(tab) }, ["Доступ", "Субтитры", "Монтаж"][i]))),
                panel === "access" && h("div", { class: "sn-permissions" },
                    h("h4", null, "\u041A\u043E\u043C\u0443 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u043E \u0432\u0438\u0434\u0435\u043E"),
                    Object.entries({ everyone: "Все", friends: "Друзья", only_me: "Только я" }).map(([value, label]) => h("label", null,
                        h("input", { type: "radio", checked: experience.video.audience === value, disabled: editBusy, onChange: () => void updateAudience(value) }),
                        label))),
                panel === "captions" && h(Fragment, null,
                    message && h("p", { class: "sn-caption-hint" }, message),
                    experience.caption_retry && h("button", { type: "button", class: "sn-soft", disabled: editBusy, onClick: () => void retryCaptions() }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u0440\u0430\u0441\u043F\u043E\u0437\u043D\u0430\u0432\u0430\u043D\u0438\u0435 \u0437\u0430 \u0441\u0447\u0451\u0442 \u043A\u0432\u043E\u0442\u044B \u0418\u0418"),
                    h("label", { class: "sn-editor" },
                        "\u0422\u0435\u043A\u0441\u0442 \u0438 \u0432\u0440\u0435\u043C\u044F \u043F\u043E\u043A\u0430\u0437\u0430 \u00B7 WebVTT",
                        h("textarea", { "aria-label": "\u0421\u0443\u0431\u0442\u0438\u0442\u0440\u044B WebVTT", rows: 7, disabled: editBusy, value: captions, placeholder: "WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nПервая фраза", onInput: e => { setDraft(e.currentTarget.value); setEditNote(""); } })),
                    h("button", { class: "sn-primary", type: "button", disabled: editBusy || draft === null || captions === experience.captions, onClick: () => void saveCaptions() }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0441\u0443\u0431\u0442\u0438\u0442\u0440\u044B"),
                    draft !== null && h("button", { type: "button", class: "sn-soft", disabled: editBusy, onClick: () => { setDraft(null); setError(null); } }, "\u0421\u0431\u0440\u043E\u0441\u0438\u0442\u044C \u043F\u0440\u0430\u0432\u043A\u0438")),
                panel === "edit" && h(Fragment, null,
                    h("h4", null, "\u041E\u0431\u0440\u0435\u0437\u043A\u0430 \u0438 \u043E\u0431\u043B\u043E\u0436\u043A\u0430"),
                    h("p", { class: "sn-caption-hint" }, "\u0424\u0440\u0430\u0433\u043C\u0435\u043D\u0442 \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F \u0432 \u0432\u0438\u0434\u0435\u043E\u0442\u0435\u043A\u0435 \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u044B\u043C \u0432\u0438\u0434\u0435\u043E. \u041E\u0440\u0438\u0433\u0438\u043D\u0430\u043B \u043E\u0441\u0442\u0430\u043D\u0435\u0442\u0441\u044F \u0431\u0435\u0437 \u0438\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u0439."),
                    h("div", { class: "sn-trim" },
                        h("label", null,
                            "\u041D\u0430\u0447\u0430\u043B\u043E, \u0441",
                            h("input", { type: "number", min: "0", step: "0.1", value: clipStart, onInput: e => setClipStart(e.currentTarget.value) })),
                        h("label", null,
                            "\u041A\u043E\u043D\u0435\u0446, \u0441",
                            h("input", { type: "number", min: "0", step: "0.1", value: clipEnd, onInput: e => setClipEnd(e.currentTarget.value) }))),
                    h("button", { class: "sn-primary", type: "button", disabled: editBusy || !clipStart || !clipEnd || +clipStart < 0 || +clipEnd <= +clipStart, onClick: () => editMedia("trim") }, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442"),
                    h("button", { class: "sn-soft", type: "button", disabled: editBusy || !canPlay, onClick: () => editMedia("cover") },
                        "\u0422\u0435\u043A\u0443\u0449\u0438\u0439 \u043A\u0430\u0434\u0440 \u043A\u0430\u043A \u043E\u0431\u043B\u043E\u0436\u043A\u0430 \u00B7 ",
                        duration(Math.floor(ref.current?.currentTime ?? 0)))),
                editNote && h("p", { role: "status" }, editNote),
                h(ErrorLine, { error: error }))),
        !manage && h(ErrorLine, { error: error })));
}
export function Comments({ post: p, onCount, onReport }) {
    const motion = useCommentMotion(p.id);
    const order = useDiscussionOrder(me()?.id, p.id, !!p.discussion);
    const roots = useLoad(order.load, [p.id]);
    const [replyTo, setReplyTo] = useState(null);
    const commentInput = useRef(null);
    const [pendingReview, setPendingReview] = useState(false);
    const [text, setText] = useState("");
    const [draft, setDraft] = useState(emptyDraft);
    const [attaching, setAttaching] = useState(false);
    async function attachComment(selected) {
        if (attaching || sending)
            return;
        const left = 10 - draft.photos.length - draft.documents.length - draft.videos.length - draft.tracks.length - Number(!!draft.personal);
        if (selected.length > left) {
            setError(new ApiError(400, "attachment_limit", wallText("upload.limit")));
            return;
        }
        setAttaching(true);
        setError(null);
        try {
            for (const f of selected) {
                if (isPhotoFile(f)) {
                    const photo = await uploadAttachment("photo", f);
                    setDraft(d => ({ ...d, photos: [...d.photos, photo] }));
                }
                else {
                    const doc = await uploadAttachment("document", f);
                    setDraft(d => ({ ...d, documents: [...d.documents, doc] }));
                }
            }
        }
        catch (e) {
            showActionError(e, setError, "Не удалось загрузить вложение");
        }
        finally {
            setAttaching(false);
        }
    }
    const [sending, setSending] = useState(false);
    const [error, setError] = useState(null);
    const [expanded, setExpanded] = useState({});
    async function loadReplies(c) {
        const r = await get(`/comments/${c.id}/replies?limit=50`);
        setExpanded((x) => ({ ...x, [c.id]: r.items }));
    }
    async function send(e) {
        e.preventDefault();
        if (sending || attaching)
            return;
        setSending(true);
        setError(null);
        try {
            const created = await post(`/posts/${p.id}/comments`, { text, photo_ids: [...draft.photos, ...(draft.personal ? [draft.personal] : [])].map(x => x.id), track_ids: draft.tracks.map(x => x.id), video_ids: draft.videos.map(x => x.id), document_ids: draft.documents.map(x => x.id), sticker: draft.sticker, ...(replyTo ? { reply_to_id: replyTo.id } : {}) });
            setText("");
            setDraft(emptyDraft());
            const root = replyTo ? (replyTo.parent_id ?? replyTo.id) : null;
            setReplyTo(null);
            setPendingReview(!!created.pending_review);
            if (created.pending_review)
                return;
            motion.sent(created.id);
            onCount(p.comments_count + 1);
            if (root) {
                const c = roots.data?.items.find((x) => x.id === root);
                if (c)
                    await loadReplies(c);
            }
            roots.reload();
        }
        catch (err) {
            setError(err);
        }
        finally {
            setSending(false);
        }
    }
    async function remove(c) {
        try {
            await del(`/comments/${c.id}`);
        }
        catch (e) {
            setError(e);
            return;
        }
        if (c.id === order.pin)
            order.toggle(c.id);
        onCount(Math.max(0, p.comments_count - 1));
        roots.reload();
        if (c.parent_id)
            setExpanded((x) => ({ ...x, [c.parent_id]: (x[c.parent_id] ?? []).filter((r) => r.id !== c.id) }));
    }
    const reactComment = async (c, r) => { try {
        if (r === c.my_reaction)
            await del(`/comments/${c.id}/reactions`);
        else
            await post(`/comments/${c.id}/reactions`, { reaction: r });
        roots.reload();
        if (c.parent_id) {
            const root = roots.data?.items.find(x => x.id === c.parent_id);
            if (root)
                await loadReplies(root);
        }
    }
    catch (e) {
        setError(e);
    } };
    const one = (c) => (h("li", { key: c.id, class: "comment", ref: el => motion.row(c.id, el), id: `comment-${c.id}` },
        h(Avatar, { user: c.author, size: 28 }),
        h("div", null,
            h(UserLink, { user: c.author }),
            c.author.id === p.author.id && !p.community && h("span", { class: "comment-author-label" }, "\u0410\u0432\u0442\u043E\u0440"),
            c.reply_to && h("span", { class: "muted" },
                " \u043E\u0442\u0432\u0435\u0442 ",
                c.reply_to.first_name),
            order.pin === c.id && h("small", { class: "video-pin-note" }, "\u0417\u0430\u043A\u0440\u0435\u043F\u043B\u0435\u043D\u043E \u0443 \u043C\u0435\u043D\u044F"),
            h("p", null,
                h(VideoText, { text: c.text, video: p.discussion })),
            h(CommentMedia, { c: c }),
            h("div", { class: "comment-meta" },
                h(Time, { iso: c.created_at }),
                p.discussion && !c.parent_id && h("button", { class: "link", "aria-pressed": order.pin === c.id, onClick: () => order.toggle(c.id) }, order.pin === c.id ? "Открепить" : "Закрепить у меня"),
                h("button", { class: "link", onClick: () => {
                        setReplyTo(c);
                        commentInput.current?.focus();
                    } }, "\u041E\u0442\u0432\u0435\u0442\u0438\u0442\u044C"),
                h("button", { class: "link", title: "\u0421\u043A\u043E\u043F\u0438\u0440\u043E\u0432\u0430\u0442\u044C \u0441\u0441\u044B\u043B\u043A\u0443 \u043D\u0430 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044E", onClick: () => navigator.clipboard.writeText(`${location.origin}/p/${p.id}`).catch(setError) }, "\u041F\u043E\u0434\u0435\u043B\u0438\u0442\u044C\u0441\u044F"),
                h("button", { class: "chip", "aria-label": "\u041D\u0440\u0430\u0432\u0438\u0442\u0441\u044F \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439", "aria-pressed": !!c.my_reaction, onClick: () => reactComment(c, c.my_reaction || "like") }, c.my_reaction && c.my_reaction !== "like" ? h(ReactionIcon, { r: c.my_reaction, custom: [] }) : h(ActionMark, { kind: "heart", item: c.id, active: c.my_reaction === "like" })),
                h("details", { class: "comment-reaction-menu" },
                    h("summary", { "aria-label": "\u0412\u044B\u0431\u0440\u0430\u0442\u044C \u0440\u0435\u0430\u043A\u0446\u0438\u044E \u043D\u0430 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439" }, "\u2026"),
                    h("div", null, reactions.map(([id, emoji, label]) => h("button", { title: label, "aria-label": label, onClick: e => { void reactComment(c, id); e.currentTarget.closest("details")?.removeAttribute("open"); } }, emoji)))),
                h(ReactionUsers, { postId: c.id, count: c.likes_count, comment: true }),
                me()?.id === c.author.id && h("button", { class: "link", onClick: () => remove(c) }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C")),
            me()?.id !== c.author.id && (onReport ? h("button", { class: "link clip-comment-report", "aria-label": "\u041F\u043E\u0436\u0430\u043B\u043E\u0432\u0430\u0442\u044C\u0441\u044F \u043D\u0430 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439", onClick: () => onReport(c) }, "\u041F\u043E\u0436\u0430\u043B\u043E\u0432\u0430\u0442\u044C\u0441\u044F") : h(ReportButton, { target: { type: "comment", id: c.id } })),
            !c.parent_id && c.replies_count > 0 && !expanded[c.id] && (h("button", { class: "link", onClick: () => loadReplies(c) },
                "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u043E\u0442\u0432\u0435\u0442\u044B: ",
                c.replies_count)),
            expanded[c.id] && h("ul", { class: "replies" }, expanded[c.id].map(one)))));
    return (h("section", { class: "comments", "aria-label": "\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0438" },
        p.discussion && !!roots.data?.items.length && order.controls(!!roots.data.next_cursor),
        p.discussion && roots.data && !roots.data.items.length && !roots.error && h("p", { class: "muted" }, "\u041F\u043E\u043A\u0430 \u043D\u0435\u0442 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0435\u0432. \u041D\u0430\u043F\u0438\u0448\u0438\u0442\u0435 \u043F\u0435\u0440\u0432\u044B\u043C."),
        roots.error ? h(ErrorLine, { error: roots.error }) : !roots.data ? h(Loading, null) : h("ul", { ref: motion.list }, order.sorted(roots.data.items).map(one)),
        roots.data?.next_cursor && h("button", { class: "link", onClick: async () => { try {
                const old = roots.data;
                const page = await get(`/posts/${p.id}/comments?limit=50&after=${old.next_cursor}`);
                roots.set({ ...page, items: [...old.items, ...page.items.filter(c => !old.items.some(x => x.id === c.id))] });
            }
            catch (e) {
                setError(e);
            } } }, "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0441\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0435 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0438"),
        h(CommentExtras, { value: draft, onChange: setDraft, disabled: sending || attaching }),
        attaching && h("small", { role: "status" }, "\u0417\u0430\u0433\u0440\u0443\u0436\u0430\u0435\u043C \u0432\u043B\u043E\u0436\u0435\u043D\u0438\u044F\u2026"),
        pendingReview && h("p", { role: "status" }, "\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D \u043D\u0430 \u043F\u0440\u043E\u0432\u0435\u0440\u043A\u0443 \u043C\u043E\u0434\u0435\u0440\u0430\u0442\u043E\u0440\u0443."),
        h(CommentNotice, { post: p }),
        h("form", { class: "comment-form", onSubmit: send, ...fileDrop(attachComment, sending || attaching) },
            replyTo && h("p", { class: "muted", role: "status" },
                "\u0412 \u043E\u0442\u0432\u0435\u0442 \u043D\u0430 \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F ",
                fullName(replyTo.author),
                " ",
                h("button", { type: "button", class: "link", onClick: () => setReplyTo(null) }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C")),
            h("label", { class: "sr-only", for: `c-${p.id}` }, "\u041A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439"),
            h("input", { ref: commentInput, id: `c-${p.id}`, value: text, maxLength: 2000, placeholder: "\u041D\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u043A\u043E\u043C\u043C\u0435\u043D\u0442\u0430\u0440\u0438\u0439", onInput: (e) => setText(e.target.value) }),
            h("button", { class: "primary", disabled: sending || attaching || (!text.trim() && !draft.sticker && !draft.personal && !draft.photos.length && !draft.tracks.length && !draft.videos.length && !draft.documents.length) }, sending ? "Отправляем…" : "Отправить")),
        h(ErrorLine, { error: error })));
}
// Лента с подгрузкой по курсору.
export function PostList({ path, empty, header, appendRef, profileWall, revision = 0 }) {
    useWallLocale();
    const [tuning, setTuning] = useState(null);
    const [pinned, setPinned] = useState(null);
    const [canPin, setCanPin] = useState(false);
    async function pinPost(id) {
        if (busy)
            return;
        const scope = generation.current;
        setBusy(true);
        setError(null);
        try {
            if (pinned?.id === id)
                await del(path + "/pin");
            else
                await put(path + "/pin", { post_id: id });
            if (scope === generation.current)
                await load();
        }
        catch (e) {
            if (scope === generation.current)
                setError(e);
        }
        finally {
            if (scope === generation.current && !request.current)
                setBusy(false);
        }
    }
    const [items, setItems] = useState(null);
    const [cursor, setCursor] = useState(null);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const request = useRef(null);
    const added = useRef([]);
    const [hidden, setHidden] = useState(null);
    const generation = useRef(0);
    const feedbackBusy = useRef(false);
    const recommendations = path.startsWith("/feed?") && new URLSearchParams(path.split("?")[1]).get("mode") === "recommendations";
    async function hide(p) {
        if (feedbackBusy.current)
            return;
        const scope = generation.current;
        feedbackBusy.current = true;
        try {
            await put(`/posts/${p.id}/recommendation-hide`);
            if (scope !== generation.current)
                return;
            setItems(xs => xs?.filter(x => x.id !== p.id) ?? []);
            setHidden(p);
        }
        finally {
            feedbackBusy.current = false;
        }
    }
    async function undoHide() {
        if (!hidden || feedbackBusy.current)
            return;
        const scope = generation.current;
        feedbackBusy.current = true;
        try {
            await del(`/posts/${hidden.id}/recommendation-hide`);
            if (scope !== generation.current)
                return;
            setItems(xs => [hidden, ...(xs ?? []).filter(x => x.id !== hidden.id)]);
            setHidden(null);
            setError(null);
        }
        catch (e) {
            if (scope === generation.current)
                setError(e);
        }
        finally {
            feedbackBusy.current = false;
        }
    }
    async function load(before) {
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        setBusy(true);
        setError(null);
        try {
            const sep = path.includes("?") ? "&" : "?";
            const r = await get(path + (before ? `${sep}before=${before}` : ""), controller.signal);
            if (controller.signal.aborted)
                return;
            if (!before) {
                setPinned(r.pinned_post ?? null);
                setCanPin(!!r.can_pin);
            }
            const fresh = added.current;
            added.current = [];
            setItems(xs => {
                const prefix = before && xs ? xs : fresh;
                const seen = new Set(prefix.map(p => p.id));
                return [...prefix, ...r.items.filter(p => !seen.has(p.id))];
            });
            setCursor(r.next_cursor);
        }
        catch (e) {
            if (!controller.signal.aborted)
                setError(e);
        }
        finally {
            if (!controller.signal.aborted) {
                request.current = null;
                setBusy(false);
            }
        }
    }
    useLayoutEffect(() => {
        setItems(null);
        setCursor(null);
        setPinned(null);
        setCanPin(false);
        setHidden(null);
        setTuning(null);
        added.current = [];
        void load();
        return () => { generation.current++; request.current?.abort(); };
    }, [path, revision]);
    const ordered = items && pinned ? [pinned, ...items.filter(x => x.id !== pinned.id)] : items;
    const pinControl = (p) => h("button", { disabled: busy, class: profileWall ? "chip" : "link", onClick: () => void pinPost(p.id) }, wallText(pinned?.id === p.id ? "wall.remove" : "wall.pin"));
    const renderPost = (p) => h(PostView, { key: p.id, initial: p, profileTools: profileWall ? (canPin ? pinControl(p) : null) : undefined, onTune: recommendations ? setTuning : undefined, onHide: recommendations ? hide : undefined, onDelete: () => {
            if (pinned?.id === p.id)
                setPinned(null);
            setItems(xs => xs?.filter(x => x.id !== p.id) ?? []);
        } });
    const add = (p) => {
        if (request.current)
            added.current.unshift(p);
        setItems(xs => [p, ...(xs ?? []).filter(x => x.id !== p.id)]);
    };
    useLayoutEffect(() => {
        if (!appendRef)
            return;
        appendRef.current = add;
        return () => { appendRef.current = undefined; };
    }, [appendRef]);
    return (h("div", { class: "post-list" },
        header?.(add, ordered?.length === 0 && !error),
        tuning && h(PreferenceDialog, { source: tuning, close: () => setTuning(null), saved: () => {
                setTuning(null);
                window.dispatchEvent(new Event("feed-preferences-updated"));
                void load();
            } }),
        recommendations && items && !error && h(TopicMix, { items: items }),
        hidden && h("div", { class: "feed-top-card", role: "status" },
            "\u0417\u0430\u043F\u0438\u0441\u044C \u0441\u043A\u0440\u044B\u0442\u0430 \u0438\u0437 \u0440\u0435\u043A\u043E\u043C\u0435\u043D\u0434\u0430\u0446\u0438\u0439. ",
            h("button", { class: "link", onClick: undoHide }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C")),
        h(ErrorLine, { error: error }),
        ordered === null ? (error ? h("button", { class: "ghost", onClick: () => void load() }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0443") : h(Loading, null)) : ordered.length === 0 ? h(Empty, null, empty) :
            ordered.map(p => canPin || pinned?.id === p.id ? h("section", { key: p.id },
                pinned?.id === p.id && h("strong", null,
                    "\uD83D\uDCCC ",
                    wallText("wall.pinned")),
                canPin && !profileWall && pinControl(p),
                renderPost(p)) : renderPost(p)),
        cursor && h("button", { class: "ghost more", disabled: busy, onClick: () => load(cursor) }, "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0435\u0449\u0451")));
}
function PreferenceDialog({ source, close, saved }) {
    const ref = useRef(null);
    useEffect(() => { const modal = ref.current; modal?.showModal(); return () => modal?.close(); }, []);
    return h("dialog", { class: "music-dialog", ref: ref, "aria-label": wallText("feed.why"), onCancel: close },
        h("button", { class: "ghost", onClick: close }, wallText("feed.close")),
        h(FeedPreferences, { source: source, onSaved: saved }));
}

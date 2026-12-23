import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { fullName, get, post, upload } from "./api.js";
import { Avatar, ErrorLine, ErrorNotice, useLoad } from "./ui.js";
import { useMe } from "./session.js";
import { StoryViewer } from "./storyviewer.js";
import { RecordingPreview, prepareRecording } from "./storyvideo.js";
import { StoryCamera } from "./story-camera.js";
import { StoryMaskEditor } from "./storymasks.js";
import { Icon } from "./shellparts.js";
function StoryDialog({ children, title, close, busy }) {
    const ref = useRef(null);
    useEffect(() => { ref.current?.showModal(); }, []);
    return h("dialog", { class: "story-dialog", ref: ref, "aria-label": title, onCancel: e => { if (busy)
            e.preventDefault(); }, onClose: close, onClick: (e) => { if (e.target === ref.current)
            close(); } },
        h("div", { class: "story-dialog-inner" },
            h("button", { class: "story-close", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0438\u0441\u0442\u043E\u0440\u0438\u044E", onClick: close }, "\u00D7"),
            children));
}
import { StorySoundPicker } from "./storyextras.js";
import { noActivity, StoryActivity, makeCaption, pollChoices, StoryInputError } from "./story-activity.js";
export function Stories(props = {}) {
    const me = useMe();
    // Dispose the draft, object URLs and camera whenever the account changes.
    return h(AccountStories, { key: me?.id ?? "guest", ...props, me: me });
}
function AccountStories({ composerOnly = false, onClose, me }) {
    const feed = useLoad(() => get("/stories/feed"), []);
    const [selected, setSelected] = useState(null);
    const [creating, setCreating] = useState(composerOnly);
    const [file, setFile] = useState(null);
    const video = file?.type.startsWith("video/") ?? false;
    const pending = useRef("");
    const request = useRef(null);
    useEffect(() => () => { request.current?.abort(); pending.current = ""; }, [me?.id]);
    const [preparedFile, setPreparedFile] = useState(null);
    const [fileVersion, setFileVersion] = useState(0);
    const [music, setMusic] = useState("");
    const [activity, setActivity] = useState(noActivity);
    const [caption, setCaption] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const story = selected?.group.stories[selected.index];
    useEffect(() => { if (story)
        post(`/stories/${story.id}/view`).catch(setError); }, [story?.id]);
    const close = () => { setSelected(null); feed.reload(); };
    async function create() {
        if (!preparedFile || busy || request.current)
            return;
        const controller = new AbortController();
        request.current = controller;
        setBusy(true);
        setError(null);
        try {
            const text = makeCaption(caption, activity);
            const options = pollChoices(activity);
            if (video) {
                const id = await prepareRecording(preparedFile, pending.current, value => pending.current = value, controller.signal);
                controller.signal.throwIfAborted();
                await post("/stories", { video_id: id, caption: text, options });
            }
            else {
                const photo = await upload("/media", preparedFile, {}, controller.signal);
                controller.signal.throwIfAborted();
                await post("/stories", { photo_id: photo.id, caption: text, options, music_id: music || undefined });
            }
            pending.current = "";
            setMusic("");
            setActivity(noActivity);
            setCreating(false);
            setFile(null);
            setPreparedFile(null);
            setCaption("");
            feed.reload();
            onClose?.();
        }
        catch (e) {
            setError(e);
        }
        finally {
            request.current = null;
            setBusy(false);
        }
    }
    return h("div", { class: "stories-block" },
        !composerOnly && h("div", { class: "stories-strip", "aria-label": "\u0418\u0441\u0442\u043E\u0440\u0438\u0438" },
            h("button", { class: "story-card story-create", onClick: () => { setError(null); setCreating(true); } },
                me && h(Avatar, { user: me, size: 48 }),
                h("span", { class: "story-plus" },
                    h(Icon, { name: "plus" })),
                h("strong", null, "\u041C\u043E\u044F \u0438\u0441\u0442\u043E\u0440\u0438\u044F")),
            feed.data?.items.filter((g) => g.stories.length > 0).map((g) => h("button", { key: g.author.id, class: `story-card ${g.all_seen ? "story-seen" : ""}`, "aria-label": `Истории: ${fullName(g.author)}`, onClick: () => { setError(null); setSelected({ group: g, index: 0 }); } },
                (g.stories[0].photo?.url || g.stories[0].video?.poster_url) && h("img", { class: "story-cover", src: g.stories[0].photo?.url ?? g.stories[0].video?.poster_url, alt: "" }),
                h("span", { class: "story-author" },
                    h(Avatar, { user: g.author, size: 36 }),
                    h("strong", null, fullName(g.author))))),
            feed.data && !feed.data.items.length && h("div", { class: "stories-empty" },
                h("strong", null, "\u041F\u043E\u0434\u0435\u043B\u0438\u0442\u0435\u0441\u044C \u043C\u043E\u043C\u0435\u043D\u0442\u043E\u043C"),
                h("span", null,
                    "\u0424\u043E\u0442\u043E \u0438 \u0432\u0438\u0434\u0435\u043E \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B 24 \u0447\u0430\u0441\u0430.",
                    h("br", null),
                    "\u0417\u0434\u0435\u0441\u044C \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u0438\u0441\u0442\u043E\u0440\u0438\u0438 \u0432\u0430\u0448\u0438\u0445 \u0434\u0440\u0443\u0437\u0435\u0439."))),
        feed.error && h(ErrorLine, { error: feed.error }),
        creating && h(StoryDialog, { busy: busy, title: "\u041D\u043E\u0432\u0430\u044F \u0438\u0441\u0442\u043E\u0440\u0438\u044F", close: () => { if (!busy) {
                pending.current = "";
                setError(null);
                setMusic("");
                setCaption("");
                setActivity(noActivity);
                setCreating(false);
                setFile(null);
                setPreparedFile(null);
                onClose?.();
            } } },
            h("h2", null, "\u041D\u043E\u0432\u0430\u044F \u0438\u0441\u0442\u043E\u0440\u0438\u044F"),
            h("p", { class: "muted" }, "\u0418\u0441\u0442\u043E\u0440\u0438\u044F \u0431\u0443\u0434\u0435\u0442 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430 24 \u0447\u0430\u0441\u0430."),
            h("form", { onSubmit: (e) => { e.preventDefault(); void create(); } },
                !busy && !file && h(StoryCamera, { onShot: shot => {
                        pending.current = "";
                        setError(null);
                        if (shot.type.startsWith("video/"))
                            setMusic("");
                        setPreparedFile(shot.type.startsWith("video/") ? shot : null);
                        setFile(shot);
                        setFileVersion(n => n + 1);
                    } }),
                !video && h("label", null,
                    "\u0424\u043E\u0442\u043E \u0434\u043B\u044F \u0438\u0441\u0442\u043E\u0440\u0438\u0438",
                    h("input", { type: "file", key: fileVersion, accept: "image/jpeg,image/png,image/gif", required: !file, disabled: busy, onChange: (e) => {
                            pending.current = "";
                            setError(null);
                            setPreparedFile(null);
                            setFile(e.target.files?.[0] ?? null);
                            setFileVersion(v => v + 1);
                        } })),
                file && h("fieldset", { class: "story-mask-fieldset", disabled: busy },
                    h("button", { type: "button", class: "ghost", onClick: () => { pending.current = ""; setError(null); setFile(null); setPreparedFile(null); setFileVersion(n => n + 1); } }, "\u0412\u044B\u0431\u0440\u0430\u0442\u044C \u0437\u0430\u043D\u043E\u0432\u043E"),
                    video ? h(RecordingPreview, { file: file }) : h(StoryMaskEditor, { key: fileVersion, file: file, onReady: setPreparedFile })),
                h("fieldset", { disabled: busy },
                    !video && h(StorySoundPicker, { value: music, change: setMusic }),
                    h(StoryActivity, { value: activity, change: setActivity })),
                h("label", null,
                    activity.kind === "Опрос" ? "Вопрос" : "Подпись",
                    h("input", { value: caption, maxLength: 200, disabled: busy, onInput: (e) => setCaption(e.target.value) })),
                error instanceof StoryInputError ? h(ErrorNotice, { message: error.message }) : h(ErrorLine, { error: error }),
                h("button", { class: "primary", disabled: !preparedFile || busy }, busy ? (video ? "Подготовка видео…" : "Публикуем…") : "Опубликовать историю"))),
        selected && story && h(StoryViewer, { groups: feed.data?.items.filter(g => g.stories.length > 0) ?? [], group: selected.group, index: selected.index, choose: (group, index) => setSelected({ group, index }), close: close }));
}

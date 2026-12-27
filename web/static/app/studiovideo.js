import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
const labels = { only_me: "Только я", friends: "Друзья", everyone: "Все" };
// Preview should not register a view or update the user's playback position.
export function StudioVideo({ id }) {
    const load = useLoad(() => get(`/videos/${encodeURIComponent(id)}/experience`), [id]);
    if (load.error)
        return h(ErrorLine, { error: load.error });
    if (!load.data)
        return h(Loading, null);
    if (!load.data.can_edit || load.data.video.id !== id)
        return h("p", null, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0432\u0438\u0434\u0435\u043E \u0438\u0437 \u0441\u0432\u043E\u0435\u0439 \u043C\u0435\u0434\u0438\u0430\u0442\u0435\u043A\u0438.");
    return h(TrackPreview, { key: id, data: load.data });
}
function TrackPreview({ data }) {
    const v = data.video;
    const [captions, setCaptions] = useState(data.captions);
    const [saved, setSaved] = useState(data.captions);
    const [revision, setRevision] = useState(data.captions_revision);
    const [src, setSrc] = useState("");
    const [busy, setBusy] = useState(false);
    const [note, setNote] = useState("");
    const [error, setError] = useState(null);
    const [audience, setAudience] = useState(v.audience);
    const [current, setCurrent] = useState(v.audience);
    useEffect(() => {
        if (!captions) {
            setSrc("");
            return;
        }
        const url = URL.createObjectURL(new Blob([captions], { type: "text/vtt" }));
        setSrc(url);
        return () => URL.revokeObjectURL(url);
    }, [captions]);
    const dirty = captions !== saved;
    const valid = !captions || (/^WEBVTT(?:[ \t].*)?(?:\r?\n|$)/.test(captions) && new Blob([captions]).size <= 200000);
    async function read(file) {
        if (!file)
            return;
        setError(null);
        setBusy(true);
        setNote("");
        try {
            if (file.size > 200000)
                throw new Error("Размер WebVTT ограничен 200 000 байтами.");
            const text = await file.text();
            if (!text.trim())
                throw new Error("Файл пуст. Выберите файл с субтитрами.");
            setCaptions(text);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    async function save(kind) {
        if (busy)
            return;
        if (kind === "captions" && !captions && !confirm("Удалить дорожку субтитров у этого видео?"))
            return;
        setError(null);
        setBusy(true);
        setNote("");
        try {
            if (kind === "captions") {
                const result = await put(`/videos/${v.id}/captions`, { content: captions, revision });
                setRevision(result.revision);
                setSaved(captions);
                setNote("Субтитры сохранены. Адрес видео остался прежним.");
            }
            else {
                await put(`/videos/${v.id}/audience`, { audience });
                setCurrent(audience);
                setNote("Настройки видео сохранены.");
            }
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    const hls = !!document.createElement("video").canPlayType("application/vnd.apple.mpegurl");
    return h("section", { class: "studio-media" },
        h("h3", null, v.title),
        v.mp4_url || (hls && v.hls_url) ? h("video", { controls: true, preload: "metadata", playsInline: true, poster: v.poster_url, src: v.mp4_url || v.hls_url }, valid && src && h("track", { key: src, kind: "subtitles", src: src, label: "\u0421\u0443\u0431\u0442\u0438\u0442\u0440\u044B", default: true })) : h("p", null, "\u0412 \u044D\u0442\u043E\u043C \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435 \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0431\u0443\u0434\u0435\u0442 \u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D \u043F\u043E\u0441\u043B\u0435 \u043F\u043E\u0434\u0433\u043E\u0442\u043E\u0432\u043A\u0438 MP4."),
        h("p", null,
            "\u0412\u0438\u0434\u0438\u043C\u043E\u0441\u0442\u044C \u0432 \u043C\u0435\u0434\u0438\u0430\u0442\u0435\u043A\u0435 \u00B7 ",
            labels[current],
            ". \u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u0432\u0438\u0434\u0435\u043E \u0441\u0440\u0430\u0437\u0443 \u043F\u0440\u0438\u043C\u0435\u043D\u044F\u044E\u0442\u0441\u044F \u043A\u043E \u0432\u0441\u0435\u043C \u0435\u0433\u043E \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044F\u043C."),
        h("div", { class: "row" },
            h("label", null,
                "\u041A\u043E\u043C\u0443 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u043E \u0432\u0438\u0434\u0435\u043E",
                h("select", { disabled: busy, value: audience, onChange: e => setAudience(e.currentTarget.value) }, Object.keys(labels).map(a => h("option", { key: a, value: a }, labels[a])))),
            h("button", { class: "ghost", type: "button", disabled: busy || current === audience, onClick: () => save("audience") }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0434\u043E\u0441\u0442\u0443\u043F")),
        h("details", null,
            h("summary", null,
                "\u0421\u0443\u0431\u0442\u0438\u0442\u0440\u044B \u00B7 ",
                saved ? "Заменить дорожку" : "Добавить дорожку"),
            h("label", null,
                "\u0424\u0430\u0439\u043B WebVTT \u0434\u043E 200 \u041A\u0411",
                h("input", { type: "file", accept: ".vtt,text/vtt", disabled: busy, onChange: e => {
                        const file = e.currentTarget.files?.[0];
                        e.currentTarget.value = "";
                        void read(file);
                    } })),
            h("label", null,
                "\u0421\u0443\u0431\u0442\u0438\u0442\u0440\u044B WebVTT",
                h("textarea", { rows: 5, disabled: busy, value: captions, onInput: e => { setCaptions(e.currentTarget.value); setNote(""); } })),
            !valid && h("p", { role: "alert" }, "\u041D\u0443\u0436\u043D\u0430 \u0441\u0442\u0440\u043E\u043A\u0430 WEBVTT \u0432 \u043D\u0430\u0447\u0430\u043B\u0435 \u0438 \u043D\u0435 \u0431\u043E\u043B\u0435\u0435 200 000 \u0431\u0430\u0439\u0442."),
            h("div", { class: "row" },
                h("button", { type: "button", class: "primary", disabled: busy || !valid || !dirty, onClick: () => save("captions") }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0441\u0443\u0431\u0442\u0438\u0442\u0440\u044B"),
                h("button", { type: "button", class: "ghost", disabled: busy || !dirty, onClick: () => { setCaptions(saved); setNote(""); setError(null); } }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u043F\u0440\u0430\u0432\u043A\u0438"))),
        dirty && h("p", { role: "status" }, "\u041D\u043E\u0432\u0430\u044F \u0434\u043E\u0440\u043E\u0436\u043A\u0430 \u043F\u043E\u043A\u0430 \u0432\u0438\u0434\u043D\u0430 \u0442\u043E\u043B\u044C\u043A\u043E \u0432 \u043F\u0440\u0435\u0434\u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u0435. \u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0435 \u0435\u0451 \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E \u043F\u0435\u0440\u0435\u0434 \u0437\u0430\u043A\u0440\u044B\u0442\u0438\u0435\u043C \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0430."),
        note && h("p", { role: "status" }, note),
        h(ErrorLine, { error: error }));
}
export function StudioPreview({ audience, text, photos, docs, routes, videos, when, poll }) {
    return h("details", { class: "studio-preview" },
        h("summary", null,
            "\u041F\u0440\u0435\u0434\u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0437\u0430\u043F\u0438\u0441\u0438 \u00B7 ",
            audience),
        when && h("time", { dateTime: when }, new Date(when).toLocaleString("ru-RU")),
        text && h("p", { class: "studio-copy" }, text),
        photos.map(p => h("img", { key: p.id, src: p.thumb_url, alt: "\u0424\u043E\u0442\u043E \u043A \u0437\u0430\u043F\u0438\u0441\u0438" })),
        docs.map(d => h("p", { key: d.id },
            "\u0424\u0430\u0439\u043B \u00B7 ",
            d.title)),
        routes.map(r => h("p", { key: r.id },
            "\u041C\u0430\u0440\u0448\u0440\u0443\u0442 \u00B7 ",
            r.title)),
        poll && h("div", null,
            h("strong", null, poll.question),
            h("ul", null, poll.options.filter(o => o.trim()).map(o => h("li", null, o)))),
        videos.length > 0 && h("p", null, "\u041F\u043E\u0441\u043B\u0435 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438 \u043F\u0440\u044F\u043C\u0430\u044F \u0441\u0441\u044B\u043B\u043A\u0430 \u043D\u0430 \u0432\u0438\u0434\u0435\u043E \u0443\u0447\u0438\u0442\u044B\u0432\u0430\u0435\u0442 \u043E\u0433\u0440\u0430\u043D\u0438\u0447\u0435\u043D\u0438\u044F \u043F\u0440\u043E\u0444\u0438\u043B\u044F, \u043C\u0435\u0434\u0438\u0430\u0442\u0435\u043A\u0438 \u0438 \u043A\u0430\u0436\u0434\u043E\u0439 \u0437\u0430\u043F\u0438\u0441\u0438 \u0441\u0442\u0443\u0434\u0438\u0438 \u0441 \u044D\u0442\u0438\u043C \u0432\u0438\u0434\u0435\u043E. \u0414\u043E \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0438 \u0434\u0435\u0439\u0441\u0442\u0432\u0443\u044E\u0442 \u043F\u0440\u0435\u0436\u043D\u0438\u0435 \u043E\u0433\u0440\u0430\u043D\u0438\u0447\u0435\u043D\u0438\u044F."),
        videos.map(v => h(StudioVideo, { key: v.id, id: v.id })));
}

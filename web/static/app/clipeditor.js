import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { useLoad, Loading, ErrorLine, duration } from "./ui.js";
const layouts = [["soundtrack", "Музыка из каталога"], ["duet", "Дуэт рядом"], ["reaction", "Видеореакция"]];
export function ClipEditor({ userId }) {
    const [open, show] = useState(false);
    return h("details", { class: "clip-workshop", onToggle: e => show(e.currentTarget.open) },
        h("summary", null, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u043A\u043B\u0438\u043F \u00B7 \u041C\u0443\u0437\u044B\u043A\u0430, \u0434\u0443\u044D\u0442 \u0438\u043B\u0438 \u0432\u0438\u0434\u0435\u043E\u0440\u0435\u0430\u043A\u0446\u0438\u044F"),
        open && h(MixForm, { userId: userId }));
}
function MixForm({ userId }) {
    const sources = useLoad(() => Promise.all([get(`/users/${userId}/videos`), get("/music/catalog")]), [userId]);
    const [layout, choose] = useState("soundtrack"), [base, select] = useState(""), [second, pair] = useState(""), [track, song] = useState("");
    const [start, begin] = useState(0), [end, until] = useState(10), [offset, seek] = useState(0);
    const [busy, wait] = useState(false), [error, fail] = useState(null), [saved, done] = useState("");
    const main = useRef(null), other = useRef(null), audio = useRef(null);
    const videos = sources.data?.[0].items.filter(v => v.status === "ready" && !!v.mp4_url && v.duration_sec > 0) ?? [];
    const tracks = sources.data?.[1].items ?? [];
    const a = videos.find(v => v.id === base), b = layout === "soundtrack" ? null : videos.find(v => v.id === second), music = tracks.find(t => t.id === track);
    const length = end - start, max = Math.min(180, (a?.duration_sec ?? 0) - start, b?.duration_sec ?? 180, (music?.duration_sec ?? 180) - offset);
    const ready = a && length > 0 && length <= max && (layout === "soundtrack" ? !!music : !!b);
    function stop() { main.current?.pause(); other.current?.pause(); audio.current?.pause(); }
    useEffect(() => { stop(); fail(null); done(""); }, [layout, base, second, track, start, end, offset]);
    async function preview() {
        const el = main.current;
        if (!el || !ready)
            return;
        stop();
        fail(null);
        try {
            el.currentTime = start;
            if (other.current)
                other.current.currentTime = 0;
            if (audio.current)
                audio.current.currentTime = offset;
            await Promise.all([el.play(), other.current?.play(), audio.current?.play()]);
        }
        catch (e) {
            stop();
            fail(e);
        }
    }
    async function create() {
        if (!ready || busy)
            return;
        stop();
        fail(null);
        wait(true);
        try {
            const result = await post(`/videos/${base}/edit-media`, { action: "compose", layout, start, end, second_video: b?.id ?? "", track, music_start: music ? offset : 0 });
            done(result.id);
        }
        catch (e) {
            fail(e);
        }
        finally {
            wait(false);
        }
    }
    if (sources.error)
        return h(ErrorLine, { error: sources.error });
    if (!sources.data)
        return h(Loading, null);
    return h("form", { onSubmit: e => { e.preventDefault(); void create(); } },
        h("p", null, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0433\u043E\u0442\u043E\u0432\u044B\u0435 \u0440\u043E\u043B\u0438\u043A\u0438 \u0438\u0437 \u0441\u0432\u043E\u0435\u0439 \u0432\u0438\u0434\u0435\u043E\u0442\u0435\u043A\u0438. \u0412\u0442\u043E\u0440\u0430\u044F \u0437\u0430\u043F\u0438\u0441\u044C \u043D\u0430\u0447\u043D\u0451\u0442\u0441\u044F \u0441 \u043D\u0443\u043B\u044F. \u0422\u0440\u0435\u043A \u0438\u0437 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0430 \u0437\u0430\u043C\u0435\u043D\u0438\u0442 \u0438\u0441\u0445\u043E\u0434\u043D\u044B\u0439 \u0437\u0432\u0443\u043A."),
        h("button", { type: "button", class: "ghost", disabled: busy, onClick: sources.reload }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u0441\u043F\u0438\u0441\u043E\u043A"),
        !videos.length ? h("p", null, "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u0435 \u0432\u0438\u0434\u0435\u043E \u043D\u0438\u0436\u0435 \u0438 \u0434\u043E\u0436\u0434\u0438\u0442\u0435\u0441\u044C \u043E\u0431\u0440\u0430\u0431\u043E\u0442\u043A\u0438.") : h("fieldset", { disabled: busy },
            h("label", null,
                "\u041C\u043E\u043D\u0442\u0430\u0436",
                h("select", { value: layout, onChange: e => choose(e.currentTarget.value) }, layouts.map(([id, label]) => h("option", { value: id }, label)))),
            h("label", null,
                "\u041E\u0441\u043D\u043E\u0432\u043D\u043E\u0435 \u0432\u0438\u0434\u0435\u043E",
                h("select", { required: true, value: base, onChange: e => { const id = e.currentTarget.value; select(id); pair(""); begin(0); until(Math.min(10, videos.find(v => v.id === id)?.duration_sec ?? 10)); } },
                    h("option", { value: "" }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0440\u043E\u043B\u0438\u043A"),
                    videos.map(v => h("option", { value: v.id },
                        v.title,
                        " \u00B7 ",
                        duration(v.duration_sec))))),
            layout !== "soundtrack" && h("label", null,
                "\u0412\u0442\u043E\u0440\u043E\u0435 \u0432\u0438\u0434\u0435\u043E",
                h("select", { required: true, value: second, onChange: e => pair(e.currentTarget.value) },
                    h("option", { value: "" }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0432\u0442\u043E\u0440\u043E\u0439 \u0440\u043E\u043B\u0438\u043A"),
                    videos.filter(v => v.id !== base).map(v => h("option", { value: v.id },
                        v.title,
                        " \u00B7 ",
                        duration(v.duration_sec))))),
            h("label", null,
                "\u041C\u0443\u0437\u044B\u043A\u0430",
                h("select", { required: layout === "soundtrack", value: track, onChange: e => { song(e.currentTarget.value); seek(0); } },
                    h("option", { value: "" }, layout === "soundtrack" ? "Выберите трек" : "Звук двух роликов"),
                    tracks.map(t => h("option", { value: t.id },
                        t.artist,
                        " \u00B7 ",
                        t.title,
                        " \u00B7 ",
                        duration(t.duration_sec))))),
            h("div", { class: "row" },
                h("label", null,
                    "\u041D\u0430\u0447\u0430\u043B\u043E, \u0441",
                    h("input", { required: true, type: "number", min: "0", step: ".1", max: a?.duration_sec, value: start, onInput: e => begin(+e.currentTarget.value) })),
                h("label", null,
                    "\u041A\u043E\u043D\u0435\u0446, \u0441",
                    h("input", { required: true, type: "number", min: ".1", step: ".1", max: a?.duration_sec, value: end, onInput: e => until(+e.currentTarget.value) })),
                music && h("label", null,
                    "\u0422\u0440\u0435\u043A \u0441 \u043F\u043E\u0437\u0438\u0446\u0438\u0438, \u0441",
                    h("input", { required: true, type: "number", min: "0", step: ".1", max: Math.min(1800, music.duration_sec), value: offset, onInput: e => seek(+e.currentTarget.value) }))),
            a && h("div", { class: "clip-composition " + layout },
                h("video", { playsInline: true, muted: !!music, ref: main, preload: "none", src: a.mp4_url, poster: a.poster_url, onTimeUpdate: e => { if (e.currentTarget.currentTime >= end)
                        stop(); }, onEnded: stop }),
                b && h("video", { playsInline: true, muted: !!music, ref: other, preload: "none", src: b.mp4_url, poster: b.poster_url }),
                music && h("audio", { ref: audio, preload: "none", src: music.url })),
            a && (length <= 0 || length > max) && h("p", { role: "status" },
                "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043E\u0442\u0440\u0435\u0437\u043E\u043A \u043E\u0442 0,1 \u0434\u043E ",
                Math.max(0, max).toFixed(1),
                " \u0441. \u041F\u0440\u0435\u0434\u0435\u043B \u043A\u043B\u0438\u043F\u0430 \u2014 180 \u0441\u0435\u043A\u0443\u043D\u0434."),
            h("p", { class: "muted" }, "\u0418\u0441\u043F\u043E\u043B\u044C\u0437\u0443\u0439\u0442\u0435 \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B, \u043A\u043E\u0442\u043E\u0440\u044B\u0435 \u0432\u0430\u043C \u0440\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u043E \u043F\u0443\u0431\u043B\u0438\u043A\u043E\u0432\u0430\u0442\u044C. \u041D\u043E\u0432\u0430\u044F \u043A\u043E\u043F\u0438\u044F \u0431\u0443\u0434\u0435\u0442 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0430 \u0442\u043E\u043B\u044C\u043A\u043E \u0432\u0430\u043C. \u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C \u0430\u0443\u0434\u0438\u0442\u043E\u0440\u0438\u044E \u043C\u043E\u0436\u043D\u043E \u043F\u043E\u0441\u043B\u0435 \u043E\u0431\u0440\u0430\u0431\u043E\u0442\u043A\u0438."),
            h("div", { class: "row" },
                h("button", { class: "ghost", type: "button", disabled: !ready, onClick: () => void preview() }, "\u041F\u0440\u043E\u0441\u043C\u043E\u0442\u0440"),
                h("button", { class: "ghost", type: "button", onClick: stop }, "\u0421\u0442\u043E\u043F"),
                h("button", { class: "primary", disabled: !ready || !!saved }, busy ? "Монтируем…" : "Создать клип"))),
        saved && h("p", { role: "status" },
            "\u041A\u043B\u0438\u043F \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D \u043D\u0430 \u043E\u0431\u0440\u0430\u0431\u043E\u0442\u043A\u0443. ",
            h("a", { href: `/videos?tab=mine&video=${saved}` }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u043E\u0441\u043B\u0435 \u043E\u0431\u0440\u0430\u0431\u043E\u0442\u043A\u0438")),
        h(ErrorLine, { error: error }));
}

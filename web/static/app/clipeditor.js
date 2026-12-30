import { ClipWave } from "./clipwave.js";
import { mp4Module } from "./creator-modules.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post } from "./api.js";
import { mixSound, supportsSoundMix } from "./clipaudio.js";
import { usePath } from "./router.js";
import { useLoad, Loading, ErrorLine, duration } from "./ui.js";
const layouts = [["portrait", "Вертикальный кадр 9:16"], ["mono", "Чёрно-белый"], ["mirror", "Зеркальное отражение"], ["soundtrack", "Музыка из каталога"], ["duet", "Дуэт рядом"], ["reaction", "Видеореакция"]];
export function ClipEditor({ userId }) {
    const params = new URLSearchParams(usePath().split("?")[1] ?? "");
    const id = (key) => /^[a-f0-9-]{36}$/i.test(params.get(key) ?? "") ? params.get(key) : "";
    const remix = id("remix"), track = id("track");
    const [open, show] = useState(!!(remix || track) || params.get("create") === "clip");
    return h("details", { class: "clip-workshop", open: open, onToggle: e => show(e.currentTarget.open) },
        h("summary", null, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u043A\u043B\u0438\u043F \u00B7 \u041C\u0443\u0437\u044B\u043A\u0430, \u0434\u0443\u044D\u0442 \u0438\u043B\u0438 \u0432\u0438\u0434\u0435\u043E\u0440\u0435\u0430\u043A\u0446\u0438\u044F"),
        open && h(MixForm, { userId: userId, remix: remix, initialTrack: track }));
}
function MixForm({ userId, remix, initialTrack }) {
    const sources = useLoad(async () => {
        const [library, catalog, extra] = await Promise.all([
            get(`/users/${userId}/videos?limit=50`),
            get("/music/catalog"),
            initialTrack ? get(`/tracks/${initialTrack}`).catch(() => null) : null
        ]);
        if (remix && !library.items.some(item => item.id === remix)) {
            const clip = await get(`/videos/${remix}`).catch(() => null);
            if (clip?.owner_id === userId)
                library.items.unshift(clip);
        }
        return { library, catalog, extra };
    }, [userId, initialTrack, remix]);
    const [layout, choose] = useState(remix ? "duet" : "soundtrack"), [base, select] = useState(""), [second, pair] = useState(remix), [track, song] = useState(initialTrack);
    const [start, begin] = useState(0), [end, until] = useState(10), [offset, seek] = useState(0);
    const [busy, wait] = useState(false), [error, fail] = useState(null), [saved, done] = useState("");
    const main = useRef(null), other = useRef(null), audio = useRef(null);
    const videos = sources.data?.library.items.filter(v => v.status === "ready" && !!v.mp4_url && v.duration_sec > 0) ?? [];
    const catalog = sources.data?.catalog.items ?? [], extra = sources.data?.extra;
    const tracks = extra?.id && !catalog.some(t => t.id === extra.id) ? [extra, ...catalog] : catalog;
    const local = layout === "original";
    const single = ["portrait", "mono", "mirror"].includes(layout);
    const capabilities = useLoad(() => get("/ai/status"), []);
    const [captions, setCaptions] = useState(false);
    const [progress, report] = useState(null);
    const [download, setDownload] = useState(null), [warning, setWarning] = useState("");
    const recording = useRef(null);
    useEffect(() => () => { if (download)
        URL.revokeObjectURL(download.url); }, [download]);
    useEffect(() => () => { recording.current?.abort(); }, []);
    const a = videos.find(v => v.id === base), b = single || layout === "soundtrack" ? null : videos.find(v => v.id === second), music = local || single ? null : tracks.find(t => t.id === track);
    const length = end - start, max = Math.min(180, (a?.duration_sec ?? 0) - start, b?.duration_sec ?? 180, music ? music.duration_sec - offset : 180);
    const ready = a && length > 0 && length <= max && (single || (layout === "soundtrack" ? !!music : !!b));
    function stop() { main.current?.pause(); other.current?.pause(); audio.current?.pause(); }
    useEffect(() => { stop(); fail(null); done(""); setWarning(""); setDownload(null); }, [layout, base, second, track, start, end, offset]);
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
    async function create(mp4 = false) {
        if (!ready || busy)
            return;
        stop();
        fail(null);
        wait(true);
        try {
            if (local) {
                if (!main.current || !other.current)
                    return;
                const controller = new AbortController();
                recording.current = controller;
                setDownload(null);
                setWarning("");
                try {
                    if (mp4)
                        report(0);
                    const blob = mp4
                        ? await (await mp4Module()).remixMP4(main.current.src, other.current.src, start, end, controller.signal, report)
                        : await mixSound(main.current, other.current, start, end, controller.signal);
                    if (!controller.signal.aborted)
                        setDownload({ url: URL.createObjectURL(blob), name: mp4 ? "remix.mp4" : "remix.webm" });
                }
                catch (e) {
                    if (!controller.signal.aborted)
                        setWarning(mp4 ?
                            "Не удалось собрать MP4. Проверьте наличие звука и соединение. Для точной обрезки нужна поддержка H.264 в браузере." + (supportsSoundMix() ? " Можно записать WebM." : "") :
                            e instanceof Error ? e.message : "Не удалось записать клип");
                }
                finally {
                    recording.current = null;
                    report(null);
                }
                return;
            }
            const result = await post(`/videos/${base}/edit-media`, { action: "compose", layout, start, end, auto_captions: captions && !!capabilities.data?.auto_captions, second_video: b?.id ?? "", track: music?.id ?? "", music_start: music ? offset : 0 });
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
    return h("form", { onSubmit: e => { e.preventDefault(); void create(local); } },
        h("p", null, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0433\u043E\u0442\u043E\u0432\u044B\u0435 \u0440\u043E\u043B\u0438\u043A\u0438 \u0438\u0437 \u0441\u0432\u043E\u0435\u0439 \u0432\u0438\u0434\u0435\u043E\u0442\u0435\u043A\u0438. \u0412\u0442\u043E\u0440\u0430\u044F \u0437\u0430\u043F\u0438\u0441\u044C \u043D\u0430\u0447\u043D\u0451\u0442\u0441\u044F \u0441 \u043D\u0443\u043B\u044F. \u0422\u0440\u0435\u043A \u0438\u0437 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0430 \u0437\u0430\u043C\u0435\u043D\u0438\u0442 \u0438\u0441\u0445\u043E\u0434\u043D\u044B\u0439 \u0437\u0432\u0443\u043A."),
        remix && !videos.some(v => v.id === remix) && h("p", { role: "status" }, "\u0418\u0441\u0445\u043E\u0434\u043D\u044B\u0439 \u043A\u043B\u0438\u043F \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D \u0434\u043B\u044F \u043C\u043E\u043D\u0442\u0430\u0436\u0430 \u0432 \u0432\u0430\u0448\u0435\u0439 \u0432\u0438\u0434\u0435\u043E\u0442\u0435\u043A\u0435. \u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0434\u0440\u0443\u0433\u043E\u0439."),
        initialTrack && !tracks.some(t => t.id === initialTrack) && h("p", { role: "status" }, "\u0418\u0441\u0445\u043E\u0434\u043D\u044B\u0439 \u0442\u0440\u0435\u043A \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D. \u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0434\u0440\u0443\u0433\u043E\u0439."),
        h("button", { type: "button", class: "ghost", disabled: busy, onClick: sources.reload }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C \u0441\u043F\u0438\u0441\u043E\u043A"),
        !videos.length ? h("p", null, "\u0421\u043D\u0430\u0447\u0430\u043B\u0430 \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u0435 \u0432\u0438\u0434\u0435\u043E \u043D\u0438\u0436\u0435 \u0438 \u0434\u043E\u0436\u0434\u0438\u0442\u0435\u0441\u044C \u043E\u0431\u0440\u0430\u0431\u043E\u0442\u043A\u0438.") : h("fieldset", { disabled: busy },
            h("label", null,
                "\u041C\u043E\u043D\u0442\u0430\u0436",
                h("select", { value: layout, onChange: e => choose(e.currentTarget.value) },
                    h("option", { value: "original" }, "\u0417\u0432\u0443\u043A \u0438\u0437 \u0441\u0432\u043E\u0435\u0433\u043E \u043A\u043B\u0438\u043F\u0430"),
                    layouts.map(([id, label]) => h("option", { value: id }, label)))),
            h("label", null,
                "\u041E\u0441\u043D\u043E\u0432\u043D\u043E\u0435 \u0432\u0438\u0434\u0435\u043E",
                h("select", { required: true, value: base, onChange: e => { const id = e.currentTarget.value; select(id); if (second === id)
                        pair(""); begin(0); until(Math.min(10, videos.find(v => v.id === id)?.duration_sec ?? 10, b?.duration_sec ?? 180, music?.duration_sec ?? 180)); } },
                    h("option", { value: "" }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0440\u043E\u043B\u0438\u043A"),
                    videos.map(v => h("option", { value: v.id },
                        v.title,
                        " \u00B7 ",
                        duration(v.duration_sec))))),
            !single && layout !== "soundtrack" && h("label", null,
                local ? "Клип со звуком" : "Второе видео",
                h("select", { required: true, value: second, onChange: e => pair(e.currentTarget.value) },
                    h("option", { value: "" }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0432\u0442\u043E\u0440\u043E\u0439 \u0440\u043E\u043B\u0438\u043A"),
                    videos.filter(v => v.id !== base).map(v => h("option", { value: v.id },
                        v.title,
                        " \u00B7 ",
                        duration(v.duration_sec))))),
            !single && !local && h("label", null,
                "\u041C\u0443\u0437\u044B\u043A\u0430",
                h("select", { required: layout === "soundtrack", value: track, onChange: e => { song(e.currentTarget.value); seek(0); } },
                    h("option", { value: "" }, layout === "soundtrack" ? "Выберите трек" : "Звук двух роликов"),
                    tracks.map(t => h("option", { value: t.id },
                        t.artist,
                        " \u00B7 ",
                        t.title,
                        " \u00B7 ",
                        duration(t.duration_sec))))),
            a && h("div", { class: "row", role: "group", "aria-label": "\u0414\u043B\u0438\u0442\u0435\u043B\u044C\u043D\u043E\u0441\u0442\u044C \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442\u0430" },
                [6, 15, 30, 60].map(seconds => h("button", { key: seconds, type: "button", disabled: seconds > max, onClick: () => until(Math.round((start + seconds) * 10) / 10) },
                    seconds,
                    " \u0441")),
                h("button", { type: "button", onClick: () => { begin(0); until(Math.min(180, a.duration_sec, b?.duration_sec ?? 180, music ? music.duration_sec - offset : 180)); } }, "\u0421 \u043D\u0430\u0447\u0430\u043B\u0430")),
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
            a && music && h(ClipWave, { key: music.url, url: music.url, duration: music.duration_sec, offset: offset, length: length, limit: Math.min(180, a.duration_sec - start, b?.duration_sec ?? 180), change: (from, span) => { seek(from); until(Math.round((start + span) * 10) / 10); } }),
            a && h("div", { class: "clip-composition " + layout },
                h("video", { style: layout === "portrait" ? { aspectRatio: "9 / 16", height: "42dvh", objectFit: "cover", margin: "auto" } : layout === "mirror" ? { transform: "scaleX(-1)" } : layout === "mono" ? { filter: "grayscale(1)" } : {}, playsInline: true, muted: !!music || local, ref: main, preload: "none", src: a.mp4_url, poster: a.poster_url, onTimeUpdate: e => { if (!recording.current && e.currentTarget.currentTime >= end)
                        stop(); }, onEnded: () => { if (!recording.current)
                        stop(); } }),
                b && h("video", { playsInline: true, muted: !!music, ref: other, preload: "none", src: b.mp4_url, poster: b.poster_url }),
                music && h("audio", { ref: audio, preload: "none", src: music.url })),
            a && (length <= 0 || length > max) && h("p", { role: "status" },
                "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043E\u0442\u0440\u0435\u0437\u043E\u043A \u043E\u0442 0,1 \u0434\u043E ",
                Math.max(0, max).toFixed(1),
                " \u0441. \u041F\u0440\u0435\u0434\u0435\u043B \u043A\u043B\u0438\u043F\u0430 \u2014 180 \u0441\u0435\u043A\u0443\u043D\u0434."),
            h("p", { class: "muted" }, local ? "Звук второго клипа заменит исходный. Соберите MP4 прямо в браузере. Файл останется на устройстве." + (supportsSoundMix() ? " Для записи WebM держите вкладку открытой." : "") : "Используйте материалы, которые вам разрешено публиковать. Новая копия будет доступна только вам. Изменить аудиторию можно после обработки."),
            !local && capabilities.data?.auto_captions && h("label", null,
                h("span", null,
                    h("input", { type: "checkbox", checked: captions, onChange: e => setCaptions(e.currentTarget.checked) }),
                    " \u0421\u043E\u0437\u0434\u0430\u0442\u044C \u0441\u0443\u0431\u0442\u0438\u0442\u0440\u044B \u043A\u043B\u0438\u043F\u0430 \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438"),
                h("small", null, "\u0410\u0443\u0434\u0438\u043E\u0434\u043E\u0440\u043E\u0436\u043A\u0430 \u0433\u043E\u0442\u043E\u0432\u043E\u0433\u043E \u043A\u043B\u0438\u043F\u0430 \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u0441\u044F \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D\u043D\u043E\u043C\u0443 \u043F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440\u0443 \u0418\u0418 \u0434\u043B\u044F \u0440\u0430\u0441\u043F\u043E\u0437\u043D\u0430\u0432\u0430\u043D\u0438\u044F \u0440\u0435\u0447\u0438. \u0411\u0443\u0434\u0435\u0442 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u043D\u0430 \u043A\u0432\u043E\u0442\u0430 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430.")),
            h("div", { class: "row" },
                h("button", { class: "ghost", type: "button", disabled: !ready, onClick: () => void preview() }, "\u041F\u0440\u043E\u0441\u043C\u043E\u0442\u0440"),
                h("button", { class: "ghost", type: "button", onClick: stop }, "\u0421\u0442\u043E\u043F"),
                local && supportsSoundMix() && h("button", { type: "button", class: "ghost", disabled: !ready, onClick: () => void create() }, "\u0417\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u0440\u0435\u043C\u0438\u043A\u0441"),
                h("button", { class: "primary", disabled: !ready || !!saved }, busy ? "Монтируем…" : local ? "Собрать MP4" : "Создать клип"))),
        progress !== null && h("p", { role: "status" },
            "\u0421\u043E\u0431\u0438\u0440\u0430\u0435\u043C MP4 \u00B7 ",
            progress,
            "%"),
        busy && local && h("button", { class: "ghost", type: "button", onClick: () => { recording.current?.abort(); stop(); } }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C"),
        warning && h("p", { role: "alert" }, warning),
        download && h("a", { class: "primary", href: download.url, download: download.name }, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C \u0440\u0435\u043C\u0438\u043A\u0441"),
        saved && h("p", { role: "status" },
            "\u041A\u043B\u0438\u043F \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D \u043D\u0430 \u043E\u0431\u0440\u0430\u0431\u043E\u0442\u043A\u0443. ",
            h("a", { href: `/videos?tab=mine&video=${saved}` }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u043E\u0441\u043B\u0435 \u043E\u0431\u0440\u0430\u0431\u043E\u0442\u043A\u0438")),
        h(ErrorLine, { error: error }));
}

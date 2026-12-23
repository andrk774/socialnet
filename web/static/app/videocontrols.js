import { VideoSheet, ccPreference, saveCC } from "./videopanel.js";
import { useVideoPip } from "./videopip.js";
import { TvOutput } from "./tvoutput.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { duration } from "./ui.js";
const paths = {
    text: h("path", { d: "M4 5h16M4 10h12M4 15h16M4 20h8" }),
    edit: h("path", { d: "M15 6l3 3M4 20l4-1L21 6l-3-3L5 16zM13 20h7" }),
    spark: h("path", { d: "M10 4c1 6 2 7 8 8-6 1-7 2-8 8-1-6-2-7-8-8 6-1 7-2 8-8zM19 2v6M16 5h6" }),
    play: h("path", { d: "m8 5 12 7-12 7z" }), pause: h(Fragment, null,
        h("path", { d: "M8 5v14M16 5v14" })), sound: h(Fragment, null,
        h("path", { d: "m11 4-6 5H2v6h3l6 5zM15 8q5 4 0 8M18 4q9 8 0 16" })),
    settings: h(Fragment, null,
        h("path", { d: "m9 3 1-2h4l1 2 3 2 2-1 2 4-2 2v4l2 2-2 4-2-1-3 2-1 2h-4l-1-2-3-2-2 1-2-4 2-2v-4L2 8l2-4 2 1z" }),
        h("circle", { cx: "12", cy: "12", r: "3" })),
    captions: h(Fragment, null,
        h("rect", { x: "2", y: "4", width: "20", height: "16", rx: "3" }),
        h("path", { d: "M6 10h5m2 0h5M6 15h3m3 0h6" })),
    full: h("path", { d: "M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6" }), pip: h(Fragment, null,
        h("rect", { x: "2", y: "4", width: "20", height: "16", rx: "2" }),
        h("rect", { x: "12", y: "11", width: "7", height: "6", rx: "1" })), wide: h("rect", { x: "2", y: "5", width: "20", height: "14", rx: "1" }), speed: h(Fragment, null,
        h("circle", { cx: "12", cy: "13", r: "9" }),
        h("path", { d: "M12 7v6l4 2M8 1h8" })), audio: h(Fragment, null,
        h("path", { d: "M9 17V5l11-2v12M9 8l11-2" }),
        h("ellipse", { cx: "6", cy: "18", rx: "3", ry: "2" }),
        h("ellipse", { cx: "17", cy: "16", rx: "3", ry: "2" }))
};
export function Glyph({ name }) { return h("svg", { width: "22", height: "22", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }, paths[name]); }
export function VideoControls({ video, qualities, quality, onQuality, speed, onSpeed, hasCaptions }) {
    const [playing, setPlaying] = useState(false), [position, setPosition] = useState(0), [length, setLength] = useState(0), [volume, setVolume] = useState(1), [muted, setMuted] = useState(false), [subtitles, setSubtitles] = useState(ccPreference), [wide, setWide] = useState(false), [menu, setMenu] = useState(false), [tracks, setTracks] = useState([]), [audio, setAudio] = useState(""), [note, setNote] = useState("");
    const { pip, floating, native, restore } = useVideoPip(video);
    const trigger = useRef(null);
    useEffect(() => { const el = video.current; if (!el)
        return; const sync = () => { setPlaying(!el.paused && !el.ended); setPosition(Number.isFinite(el.currentTime) ? el.currentTime : 0); setLength(Number.isFinite(el.duration) ? el.duration : 0); setVolume(el.volume); setMuted(el.muted); const list = el.audioTracks ? Array.from(el.audioTracks) : []; setTracks(list); setAudio(String(list.findIndex(t => t.enabled))); }; const names = ["play", "pause", "ended", "timeupdate", "loadedmetadata", "volumechange", "emptied"]; names.forEach(n => el.addEventListener(n, sync)); el.audioTracks?.addEventListener("change", sync); el.audioTracks?.addEventListener("addtrack", sync); sync(); return () => { names.forEach(n => el.removeEventListener(n, sync)); el.audioTracks?.removeEventListener("change", sync); el.audioTracks?.removeEventListener("addtrack", sync); }; }, [video.current]);
    function toggleCaptions(on) { saveCC(on); setSubtitles(on); const el = video.current; if (el)
        for (const track of Array.from(el.textTracks))
            if (track.kind === "subtitles")
                track.mode = on ? "showing" : "disabled"; }
    useEffect(() => { const el = video.current; if (!el)
        return; const apply = () => { for (const track of Array.from(el.textTracks))
        if (track.kind === "subtitles")
            track.mode = hasCaptions && subtitles ? "showing" : "disabled"; }; apply(); el.textTracks.addEventListener("addtrack", apply); el.addEventListener("loadedmetadata", apply); return () => { el.textTracks.removeEventListener("addtrack", apply); el.removeEventListener("loadedmetadata", apply); }; }, [hasCaptions, subtitles, quality]);
    function toggleWide() { const next = !wide; setWide(next); video.current?.closest(".video")?.classList.toggle("video-theater", next); }
    async function full() { try {
        const stage = video.current?.closest(".video-stage");
        if (document.fullscreenElement)
            await document.exitFullscreen();
        else
            await stage?.requestFullscreen();
    }
    catch {
        setNote("Полноэкранный режим недоступен в этом браузере");
    } }
    return h(Fragment, null,
        floating && h("button", { class: "sn-restore", type: "button", onClick: restore },
            h(Glyph, { name: "pip" }),
            "\u0412\u0435\u0440\u043D\u0443\u0442\u044C \u0432 \u043F\u043B\u0435\u0435\u0440"),
        h("div", { class: "video-toolbar" },
            h("input", { class: "video-seek", type: "range", min: "0", max: length || 1, step: "0.1", value: position, disabled: !length, "aria-label": "\u041F\u043E\u0437\u0438\u0446\u0438\u044F \u0432\u0438\u0434\u0435\u043E", "aria-valuetext": `${duration(Math.floor(position))} из ${duration(Math.floor(length))}`, onInput: e => { if (video.current)
                    video.current.currentTime = +e.currentTarget.value; } }),
            h("div", { class: "video-toolbar-row" },
                h("button", { class: "video-control", type: "button", "aria-label": playing ? "Пауза" : "Воспроизвести", onClick: () => { const el = video.current; if (!el)
                        return; if (el.paused)
                        void el.play().catch(() => setNote("Не удалось начать воспроизведение"));
                    else
                        el.pause(); } },
                    h(Glyph, { name: playing ? "pause" : "play" })),
                h("span", { class: "video-time" },
                    duration(Math.floor(position)),
                    h("span", null,
                        " / ",
                        duration(Math.floor(length)))),
                h("div", { class: "video-toolbar-spacer" }),
                h("button", { class: "video-control", type: "button", "aria-label": muted ? "Включить звук" : "Выключить звук", "aria-pressed": muted, onClick: () => { if (video.current)
                        video.current.muted = !muted; } },
                    h(Glyph, { name: "sound" }),
                    muted && h("span", { class: "video-muted-mark" }, "\u00D7")),
                h("input", { class: "video-volume", type: "range", min: "0", max: "1", step: "0.05", value: muted ? 0 : volume, "aria-label": "\u0413\u0440\u043E\u043C\u043A\u043E\u0441\u0442\u044C \u0432\u0438\u0434\u0435\u043E", onInput: e => { if (video.current) {
                        video.current.volume = +e.currentTarget.value;
                        video.current.muted = false;
                    } } }),
                h("button", { class: "video-control", type: "button", "aria-label": "\u0421\u0443\u0431\u0442\u0438\u0442\u0440\u044B", title: hasCaptions ? "Субтитры" : "Субтитры пока недоступны", disabled: !hasCaptions, "aria-pressed": hasCaptions && subtitles, onClick: () => toggleCaptions(!subtitles) },
                    h(Glyph, { name: "captions" })),
                h("button", { class: "video-control", ref: trigger, type: "button", "aria-label": "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0432\u0438\u0434\u0435\u043E", "aria-expanded": menu, "aria-haspopup": "dialog", onClick: () => setMenu(true) },
                    h(Glyph, { name: "settings" }),
                    parseInt(quality || qualities.at(-1) || "0") >= 720 && h("small", { class: "video-hd" }, "HD")),
                h("button", { class: "video-pip", type: "button", title: floating ? "Вернуть в плеер" : "Картинка в картинке", "aria-label": "\u041A\u0430\u0440\u0442\u0438\u043D\u043A\u0430 \u0432 \u043A\u0430\u0440\u0442\u0438\u043D\u043A\u0435", "aria-pressed": floating || native, onClick: () => void pip() },
                    h(Glyph, { name: "pip" })),
                h("button", { class: "video-wide", type: "button", "aria-label": "\u0428\u0438\u0440\u043E\u043A\u0438\u0439 \u043F\u043B\u0435\u0435\u0440", "aria-pressed": wide, onClick: toggleWide },
                    h(Glyph, { name: "wide" })),
                h("button", { class: "video-control", type: "button", "aria-label": "\u041D\u0430 \u0432\u0435\u0441\u044C \u044D\u043A\u0440\u0430\u043D", onClick: () => void full() },
                    h(Glyph, { name: "full" }))),
            note && h("p", { class: "video-control-note", role: "status" },
                note,
                h("button", { class: "video-control", type: "button", "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043F\u043E\u0434\u0441\u043A\u0430\u0437\u043A\u0443", onClick: () => setNote("") }, "\u00D7"))),
        menu && h(VideoSheet, { title: "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0432\u0438\u0434\u0435\u043E", anchor: trigger.current, close: () => { setMenu(false); trigger.current?.focus(); } },
            h("div", { class: "sn-settings-list", "aria-label": "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0432\u043E\u0441\u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0434\u0435\u043D\u0438\u044F" },
                h(TvOutput, { element: () => video.current }),
                h("label", null,
                    h(Glyph, { name: "settings" }),
                    h("span", null, "\u041A\u0430\u0447\u0435\u0441\u0442\u0432\u043E"),
                    h("select", { "aria-label": "\u041A\u0430\u0447\u0435\u0441\u0442\u0432\u043E \u0432\u0438\u0434\u0435\u043E", value: quality, onChange: e => onQuality(e.currentTarget.value) },
                        h("option", { value: "" }, "\u0410\u0432\u0442\u043E"),
                        qualities.map(q => h("option", { key: q, value: q }, q)))),
                h("label", null,
                    h(Glyph, { name: "audio" }),
                    h("span", null, "\u0417\u0432\u0443\u043A\u043E\u0432\u0430\u044F \u0434\u043E\u0440\u043E\u0436\u043A\u0430"),
                    h("select", { "aria-label": "\u0417\u0432\u0443\u043A\u043E\u0432\u0430\u044F \u0434\u043E\u0440\u043E\u0436\u043A\u0430", disabled: tracks.length < 2, value: tracks.length ? audio : "main", onChange: e => { const chosen = +e.currentTarget.value; tracks.forEach((t, i) => { t.enabled = i === chosen; }); setAudio(String(chosen)); } }, tracks.length ? tracks.map((t, i) => h("option", { value: String(i) }, t.label || t.language || `Дорожка ${i + 1}`)) : h("option", { value: "main" }, "\u041E\u0441\u043D\u043E\u0432\u043D\u0430\u044F"))),
                h("label", null,
                    h(Glyph, { name: "speed" }),
                    h("span", null, "\u0421\u043A\u043E\u0440\u043E\u0441\u0442\u044C"),
                    h("select", { "aria-label": "\u0421\u043A\u043E\u0440\u043E\u0441\u0442\u044C \u0432\u0438\u0434\u0435\u043E", value: speed, onChange: e => onSpeed(+e.currentTarget.value) }, [0.5, 0.75, 1, 1.25, 1.5, 2].map(n => h("option", { value: n },
                        n,
                        "\u00D7")))),
                h("label", null,
                    h(Glyph, { name: "captions" }),
                    h("span", null, "\u0421\u0443\u0431\u0442\u0438\u0442\u0440\u044B"),
                    h("select", { "aria-label": "\u041F\u043E\u043A\u0430\u0437 \u0441\u0443\u0431\u0442\u0438\u0442\u0440\u043E\u0432", disabled: !hasCaptions, value: hasCaptions && subtitles ? "on" : "off", onChange: e => toggleCaptions(e.currentTarget.value === "on") },
                        h("option", { value: "off" }, hasCaptions ? "Выкл." : "Пока нет"),
                        hasCaptions && h("option", { value: "on" }, "\u0412\u043A\u043B."))))));
}

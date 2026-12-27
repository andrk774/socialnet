import { Artwork, CoverCarousel } from "./musiccovers.js";
import { animateTargets } from "./socialmotion.js";
import { QueueGrip, animateRemoval, MangoStatus } from "./mango-ui.js";
import { FragmentLink, MotionCover, presets } from "./musicextras.js";
import { patch } from "./api.js";
import { TvOutput } from "./tvoutput.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState, useMemo } from "../vendor/preact/hooks.js";
import { ArtistLink } from "./musicartist.js";
import { MusicEngine } from "./musicengine.js";
import { MusicTimeline, MusicAnimationPicker } from "./musictimeline.js";
import { ChatDialog } from "./chatdialog.js";
import { Icon } from "./shellparts.js";
import { MusicDownloads } from "./offlinemusic.js";
import { duration } from "./ui.js";
import { MusicLyrics } from "./musiclyrics.js";
import { get } from "./api.js";
const playerPaths = { play: "M8 5l11 7-11 7z", pause: "M8 5v14M16 5v14", previous: "M6 5v14M19 5L8 12l11 7z", next: "M18 5v14M5 5l11 7-11 7z", shuffle: "M3 6h3c5 0 7 12 12 12h3M17 14l4 4-4 4M3 18h3c2 0 3-2 4-4M14 9c1-2 2-3 4-3h3M17 2l4 4-4 4", repeat: "M4 10V8a3 3 0 0 1 3-3h13M16 1l4 4-4 4M20 14v2a3 3 0 0 1-3 3H4M8 15l-4 4 4 4" };
function PlayerGlyph({ name }) { return h("svg", { class: "deck-glyph deck-glyph-" + name, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", focusable: "false" },
    h("path", { d: playerPaths[name] })); }
function LiveSpectrum({ engine, paused }) {
    const canvas = useRef(null);
    const [enabled, setEnabled] = useState(false), [unavailable, failed] = useState(false);
    const tap = useRef(null);
    useEffect(() => () => tap.current?.close(), []);
    useEffect(() => {
        const ctx = canvas.current?.getContext("2d"), node = tap.current?.analyser;
        if (!ctx || !node || paused || !enabled)
            return;
        const data = new Uint8Array(node.frequencyBinCount);
        const gradient = ctx.createLinearGradient(0, 0, 0, 100);
        gradient.addColorStop(0, "#ffc46f");
        gradient.addColorStop(1, "#44dcb8");
        const frame = () => {
            if (document.hidden)
                return;
            node.getByteFrequencyData(data);
            ctx.clearRect(0, 0, 640, 100);
            ctx.fillStyle = gradient;
            for (let i = 0; i < 64; i++) {
                const from = Math.floor(Math.pow(i / 64, 2) * data.length);
                const to = Math.max(from + 1, Math.floor(Math.pow((i + 1) / 64, 2) * data.length));
                let peak = 0;
                for (let j = from; j < to; j++)
                    peak = Math.max(peak, data[j]);
                ctx.fillRect(i * 10, 100, 7, -peak * 100 / 255);
            }
        };
        frame();
        const id = window.setInterval(frame, matchMedia("(prefers-reduced-motion: reduce)").matches ? 300 : 50);
        return () => clearInterval(id);
    }, [enabled, paused]);
    return h("div", { style: { width: "100%" } },
        h("button", { class: "ghost", type: "button", "aria-pressed": enabled, onClick: () => {
                if (enabled) {
                    tap.current?.close();
                    tap.current = null;
                    setEnabled(false);
                    return;
                }
                try {
                    tap.current = engine.current?.spectrum() ?? null;
                }
                catch {
                    tap.current = null;
                }
                failed(!tap.current);
                setEnabled(!!tap.current);
            } }, "\u0416\u0438\u0432\u043E\u0439 \u0441\u043F\u0435\u043A\u0442\u0440"),
        enabled && h("canvas", { width: "640", height: "100", "aria-label": "\u0421\u043F\u0435\u043A\u0442\u0440 \u0442\u0435\u043A\u0443\u0449\u0435\u0433\u043E \u0442\u0440\u0435\u043A\u0430", ref: canvas, style: { width: "100%", display: "block" } }),
        unavailable && h("small", { role: "status" }, "\u0421\u043F\u0435\u043A\u0442\u0440 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D \u0434\u043B\u044F \u044D\u0442\u043E\u0433\u043E \u0438\u0441\u0442\u043E\u0447\u043D\u0438\u043A\u0430 \u0438\u043B\u0438 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430."));
}
export function MusicDeck(p) {
    useEffect(() => animateTargets("music", ".deck-cover,.deck-large-cover,.deck-track-open"), [p.track.id]);
    const engine = useRef(null), latest = useRef(p);
    latest.current = p;
    const [state, setState] = useState({ paused: true, elapsed: 0, length: p.track.duration_sec, status: "paused", message: "" });
    const [queueFilter, searchQueue] = useState("");
    const remaining = useMemo(() => p.queue.slice(p.position).reduce((s, t) => s + (t.duration_sec || 0), 0), [p.queue, p.position]);
    const matching = useMemo(() => {
        const q = queueFilter.trim().toLowerCase();
        return p.queue.map((t, i) => ({ t, i })).filter(({ t }) => !q || (t.title + " " + t.artist).toLowerCase().includes(q));
    }, [p.queue, queueFilter]);
    useEffect(() => searchQueue(""), [p.userId]);
    const [panel, setPanel] = useState(null), [volume, setVolume] = useState(1), [crossfade, setCrossfade] = useState(0), [gains, setGains] = useState([0, 0, 0]), [eq, setEQ] = useState(false), [sleep, setSleep] = useState(0), [retrying, setRetrying] = useState(false);
    const [leveling, setLeveling] = useState(false), [publishing, setPublishing] = useState(false), [status, setStatus] = useState("");
    async function musicStatus() {
        const line = Array.from("♫ " + p.track.artist + " — " + p.track.title).slice(0, 140).join("");
        if (publishing || !confirm("Заменить статус профиля на «" + line + "»? Он останется до следующего изменения."))
            return;
        setPublishing(true);
        try {
            await patch("/users/me", { status_text: line });
            setStatus("Статус профиля обновлён.");
        }
        catch {
            setStatus("Не удалось обновить статус. Попробуйте ещё раз.");
        }
        finally {
            setPublishing(false);
        }
    }
    const [freshArtwork, setFreshArtwork] = useState(null);
    const artwork = freshArtwork?.id === p.track.id ? freshArtwork : p.track;
    useEffect(() => { let active = true; void get(`/tracks/${p.track.id}`).then(t => { if (active)
        setFreshArtwork(t); }).catch(() => { }); return () => { active = false; }; }, [p.track.id, panel === "full"]);
    useEffect(() => {
        if (!document.getElementById("music-deck-styles")) {
            const link = document.createElement("link");
            link.id = "music-deck-styles";
            link.rel = "stylesheet";
            link.href = "/static/music-player.css";
            document.head.append(link);
        }
        const e = new MusicEngine();
        engine.current = e;
        e.onState = s => { setState(s); latest.current.onState(s); if (!e.sleepUntil)
            setSleep(0); };
        e.onAudio = a => { p.audioRef.current = a; };
        e.onHeard = t => latest.current.onHeard(t);
        e.onListen = t => latest.current.onListen(t);
        return () => { e.destroy(); engine.current = null; };
    }, []);
    useEffect(() => { engine.current?.begin(p.track, p.autoplay, p.resumeAt); }, [p.track.id, p.track.url]);
    useEffect(() => { const next = p.queue[p.position + 1] ?? (p.repeat === "queue" ? p.queue[0] : null); engine.current?.configure(next, () => latest.current.next(), volume, crossfade, p.repeat === "track" || (p.repeat === "queue" && p.queue.length === 1)); }, [p.queue, p.position, p.repeat, volume, crossfade]);
    useEffect(() => { if (!("mediaSession" in navigator))
        return; const media = navigator.mediaSession; media.metadata = new MediaMetadata({ title: p.track.title, artist: p.track.artist, artwork: p.track.cover_url ? [{ src: new URL(p.track.cover_url, location.href).href }] : [] }); for (const [action, handler] of [["play", () => { if (engine.current?.state.paused)
                engine.current.toggle(); }], ["pause", () => { if (!engine.current?.state.paused)
                engine.current?.toggle(); }], ["previoustrack", () => latest.current.previous()], ["nexttrack", () => latest.current.next()], ["seekto", (d) => { if (d.seekTime !== undefined)
                engine.current?.seek(d.seekTime); }]]) {
        try {
            media.setActionHandler(action, handler);
        }
        catch { }
    } return () => { for (const action of ["play", "pause", "previoustrack", "nexttrack", "seekto"])
        try {
            media.setActionHandler(action, null);
        }
        catch { } }; }, [p.track.id]);
    useEffect(() => { if ("mediaSession" in navigator) {
        navigator.mediaSession.playbackState = state.paused ? "paused" : "playing";
        if (state.length > 0)
            try {
                navigator.mediaSession.setPositionState({ duration: state.length, position: Math.min(state.length, state.elapsed), playbackRate: 1 });
            }
            catch { }
    } }, [state.paused, Math.floor(state.elapsed), state.length]);
    async function retry() { if (retrying)
        return; setRetrying(true); try {
        await p.retry();
        engine.current?.retry();
    }
    finally {
        setRetrying(false);
    } }
    const repeatLabel = { off: "Повтор выключен", track: "Повтор одного трека", queue: "Повтор всей очереди" }[p.repeat];
    const transport = h("div", { class: "deck-transport" },
        h("button", { type: "button", class: "icon-btn", "aria-label": "\u041F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0438\u0439 \u0442\u0440\u0435\u043A", title: "\u041F\u0440\u0435\u0434\u044B\u0434\u0443\u0449\u0438\u0439 \u0442\u0440\u0435\u043A", disabled: p.position === 0, onClick: p.previous },
            h(PlayerGlyph, { name: "previous" })),
        h("button", { type: "button", class: "primary deck-play", "aria-label": state.paused ? "Воспроизвести" : "Пауза", title: state.paused ? "Воспроизвести" : "Пауза", onClick: () => engine.current?.toggle() },
            h(PlayerGlyph, { name: state.paused ? "play" : "pause" })),
        h("button", { type: "button", class: "icon-btn", "aria-label": "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0439 \u0442\u0440\u0435\u043A", title: "\u0421\u043B\u0435\u0434\u0443\u044E\u0449\u0438\u0439 \u0442\u0440\u0435\u043A", disabled: p.position + 1 >= p.queue.length && p.repeat !== "queue", onClick: p.next },
            h(PlayerGlyph, { name: "next" })),
        h("button", { type: "button", class: "icon-btn", "aria-label": "\u0412\u043F\u0435\u0440\u0435\u043C\u0435\u0448\u043A\u0443", title: "\u0412\u043F\u0435\u0440\u0435\u043C\u0435\u0448\u043A\u0443", "aria-pressed": p.shuffle, onClick: p.toggleShuffle },
            h(PlayerGlyph, { name: "shuffle" })),
        h("button", { type: "button", class: "icon-btn deck-repeat", "aria-label": repeatLabel, title: repeatLabel, "aria-pressed": p.repeat !== "off", onClick: () => p.setRepeat(p.repeat === "off" ? "queue" : p.repeat === "queue" ? "track" : "off") },
            h(PlayerGlyph, { name: "repeat" }),
            p.repeat === "track" && h("span", { class: "deck-repeat-one", "aria-hidden": "true" }, "1")));
    const [keepLyrics, setKeepLyrics] = useState(false);
    useEffect(() => {
        if (panel === "lyrics")
            setKeepLyrics(true);
        else if (panel !== "queue")
            setKeepLyrics(false);
    }, [panel]);
    const playback = { elapsed: state.elapsed, length: state.length, paused: state.paused || state.status !== "playing", seek: (t) => engine.current?.seek(t) };
    const timeline = h(MusicTimeline, { ...playback, showStyleControl: false });
    const cover = h(Artwork, { url: artwork.cover_thumb_url || artwork.cover_url, title: p.track.title });
    return h(Fragment, null,
        h("section", { class: "music-player-dock music-deck", "aria-label": "\u041C\u0443\u0437\u044B\u043A\u0430\u043B\u044C\u043D\u044B\u0439 \u043F\u043B\u0435\u0435\u0440" },
            h("div", { class: "deck-heading" },
                h("div", { class: "deck-now" },
                    h("span", { class: "deck-cover" }, cover),
                    h("span", null,
                        h("button", { type: "button", class: "deck-track-open", "aria-label": "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u043E\u043B\u043D\u043E\u044D\u043A\u0440\u0430\u043D\u043D\u044B\u0439 \u043F\u043B\u0435\u0435\u0440", onClick: () => setPanel("full") },
                            h("strong", null, p.track.title)),
                        h("small", null,
                            h(ArtistLink, { name: p.track.artist })))),
                h("button", { class: "icon-btn", "aria-label": "\u041E\u0447\u0435\u0440\u0435\u0434\u044C \u0432\u043E\u0441\u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0434\u0435\u043D\u0438\u044F", onClick: () => setPanel("queue") },
                    h(Icon, { name: "feeds" }),
                    h("small", null,
                        p.position + 1,
                        "/",
                        p.queue.length)),
                h("button", { class: "icon-btn", "aria-label": "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u043F\u043B\u0435\u0435\u0440\u0430", onClick: () => setPanel("settings") },
                    h(Icon, { name: "settings" })),
                h("button", { type: "button", class: "icon-btn", "aria-label": "\u041F\u0435\u0440\u0435\u043D\u043E\u0441 \u0438\u0437 \u0434\u0440\u0443\u0433\u0438\u0445 \u0441\u0435\u0440\u0432\u0438\u0441\u043E\u0432", title: "\u041F\u0435\u0440\u0435\u043D\u043E\u0441 \u0438\u0437 \u0434\u0440\u0443\u0433\u0438\u0445 \u0441\u0435\u0440\u0432\u0438\u0441\u043E\u0432", "aria-haspopup": "dialog", "aria-controls": "music-transfer-dialog", onClick: p.onTransfer },
                    h(Icon, { name: "download" })),
                h("button", { type: "button", class: "icon-btn", "aria-label": "\u0415\u0449\u0451 \u0432 \u043F\u043B\u0435\u0435\u0440\u0435", title: "\u0415\u0449\u0451", onClick: () => setPanel("more") },
                    h("svg", { viewBox: "0 0 24 24", width: "24", height: "24", fill: "currentColor", "aria-hidden": "true" },
                        h("circle", { cx: "5", cy: "12", r: "2" }),
                        h("circle", { cx: "12", cy: "12", r: "2" }),
                        h("circle", { cx: "19", cy: "12", r: "2" })))),
            h("div", { class: "deck-controls" },
                transport,
                timeline,
                h("span", { class: "playback-time" },
                    duration(state.elapsed),
                    " / ",
                    duration(state.length))),
            state.status === "error" ? h(MangoStatus, { kind: "music", compact: true, detail: retrying ? "Обновляем ссылку…" : state.message, retry: () => { if (!retrying)
                    void retry(); } }) : (state.status === "loading" || state.message) && h("div", { class: "deck-status", role: "status" }, state.status === "loading" ? "Загружаем трек…" : state.message),
            sleep === -1 && h("small", { class: "deck-sleep" }, "\u041F\u0430\u0443\u0437\u0430 \u043F\u043E\u0441\u043B\u0435 \u0442\u0440\u0435\u043A\u0430"),
            sleep > 0 && h("small", { class: "deck-sleep" },
                "\u0422\u0430\u0439\u043C\u0435\u0440 \u0441\u043D\u0430 \u0432\u043A\u043B\u044E\u0447\u0451\u043D \u00B7 ",
                sleep,
                " \u043C\u0438\u043D")),
        panel && h(ChatDialog, { title: panel === "queue" ? "Очередь воспроизведения" : panel === "settings" ? "Настройки плеера" : panel === "more" ? "Ещё в плеере" : panel === "animation" ? "Анимация" : panel === "download" ? "Скачать трек" : panel === "lyrics" ? "Текст песни" : panel === "share" ? "Поделиться треком" : "Сейчас играет", close: () => setPanel(null) }, panel === "lyrics" || panel === "queue" ? h("div", { class: "deck-lyrics-panel" },
            transport,
            h("div", { class: "deck-lyrics-scroll", hidden: panel !== "lyrics" }, (panel === "lyrics" || keepLyrics) && h(MusicLyrics, { elapsed: state.elapsed, seek: t => engine.current?.seek(t), key: p.track.id, id: p.track.id, title: p.track.title, artist: p.track.artist })),
            h("div", { class: "deck-lyrics-scroll", hidden: panel !== "queue" }, panel === "queue" && h("div", { class: "deck-queue" },
                h("div", { class: "deck-queue-search" },
                    h("input", { type: "search", placeholder: "\u0422\u0440\u0435\u043A \u0438\u043B\u0438 \u0438\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u044C", "aria-label": "\u041F\u043E\u0438\u0441\u043A \u0432 \u043E\u0447\u0435\u0440\u0435\u0434\u0438", value: queueFilter, onInput: e => searchQueue(e.currentTarget.value) }),
                    h("button", { type: "button", onClick: () => { searchQueue(""); requestAnimationFrame(() => document.querySelector(".deck-queue .current")?.scrollIntoView({ block: "nearest" })); } }, "\u041A \u0442\u0435\u043A\u0443\u0449\u0435\u043C\u0443")),
                h("output", null,
                    "\u0412 \u043E\u0447\u0435\u0440\u0435\u0434\u0438 \u00B7 ",
                    p.queue.length,
                    " \u00B7 \u0434\u043E \u043A\u043E\u043D\u0446\u0430 \u0441\u043F\u0438\u0441\u043A\u0430 ",
                    duration(Math.max(0, remaining - state.elapsed))),
                h("p", { class: "muted" }, "\u041F\u043E\u0440\u044F\u0434\u043E\u043A \u043D\u0438\u0436\u0435 \u2014 \u043F\u043E\u0440\u044F\u0434\u043E\u043A \u0432\u043E\u0441\u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0434\u0435\u043D\u0438\u044F. \u0418\u0437\u043C\u0435\u043D\u0435\u043D\u0438\u044F \u043D\u0435 \u0443\u0434\u0430\u043B\u044F\u044E\u0442 \u043C\u0443\u0437\u044B\u043A\u0443 \u0438\u0437 \u0431\u0438\u0431\u043B\u0438\u043E\u0442\u0435\u043A\u0438."),
                queueFilter.trim() && !matching.length && h("p", { role: "status" }, "\u0412 \u043E\u0447\u0435\u0440\u0435\u0434\u0438 \u0441\u043E\u0432\u043F\u0430\u0434\u0435\u043D\u0438\u0439 \u043D\u0435\u0442"),
                matching.map(({ t, i }) => h("article", { key: i, "data-position": i, class: i === p.position ? "current" : "" },
                    h(QueueGrip, { index: i, move: p.move }),
                    h("button", { class: "deck-queue-title", onClick: () => p.choose(i) },
                        h("small", null,
                            i + 1,
                            i === p.position ? " · Сейчас играет" : ""),
                        h("strong", null, t.title),
                        h("span", null, t.artist)),
                    h("div", null,
                        h("button", { "aria-label": "Поднять трек " + (i + 1), disabled: i === 0, onClick: () => p.move(i, -1) }, "\u2191"),
                        h("button", { "aria-label": "Опустить трек " + (i + 1), disabled: i === p.queue.length - 1, onClick: () => p.move(i, 1) }, "\u2193"),
                        h("button", { "aria-label": "Убрать из очереди трек " + (i + 1), onClick: e => animateRemoval(e.currentTarget, () => p.remove(i)) },
                            h(Icon, { name: "close" }))))))),
            h(MusicTimeline, { ...playback, showTimes: true }),
            h("div", { class: "deck-panel-tabs", role: "group", "aria-label": "\u041D\u0438\u0436\u043D\u044F\u044F \u043F\u0430\u043D\u0435\u043B\u044C" },
                h("button", { type: "button", "aria-pressed": panel === "queue", onClick: () => setPanel("queue") },
                    "\u041E\u0447\u0435\u0440\u0435\u0434\u044C \u00B7 ",
                    p.queue.length),
                h("button", { type: "button", "aria-pressed": panel === "lyrics", onClick: () => setPanel("lyrics") }, "\u0422\u0435\u043A\u0441\u0442"))) : panel === "download" ? h(MusicDownloads, { key: p.track.id, track: p.track, userId: p.userId }) : panel === "share" ? h(FragmentLink, { key: p.track.id, track: p.track, elapsed: state.elapsed }) : panel === "more" ? h("div", { class: "deck-more-menu" },
            h("div", { class: "deck-menu-track" },
                h("span", { class: "deck-cover" }, cover),
                h("div", null,
                    h("strong", null, p.track.title),
                    h("small", null, p.track.artist))),
            h(TvOutput, { key: p.track.id, queue: p.queue, position: p.position, element: () => p.audioRef.current }),
            h("button", { type: "button", onClick: () => { setPanel(null); p.onMix(); } },
                h(Icon, { name: "music" }),
                h("span", null, "\u041C\u0438\u043A\u0441 \u043F\u043E \u0442\u0440\u0435\u043A\u0443")),
            h("button", { type: "button", onClick: () => { setPanel(null); p.onPlaylist(); } },
                h(Icon, { name: "plus" }),
                h("span", null, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0432 \u043F\u043B\u0435\u0439\u043B\u0438\u0441\u0442")),
            h("button", { type: "button", onClick: () => setPanel("lyrics") },
                h(Icon, { name: "file" }),
                h("span", null, "\u0422\u0435\u043A\u0441\u0442 \u043F\u0435\u0441\u043D\u0438")),
            h("button", { type: "button", onClick: () => setPanel("download") },
                h(Icon, { name: "download" }),
                h("span", null, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C \u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043E\u0444\u043B\u0430\u0439\u043D")),
            h("button", { type: "button", disabled: publishing, onClick: () => void musicStatus() },
                h(Icon, { name: "music" }),
                h("span", null, "\u041F\u043E\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u0442\u0440\u0435\u043A \u0432 \u0441\u0442\u0430\u0442\u0443\u0441")),
            status && h("small", { role: "status" }, status),
            h("button", { type: "button", onClick: () => setPanel("share") },
                h(Icon, { name: "upload" }),
                h("span", null, "\u041F\u043E\u0434\u0435\u043B\u0438\u0442\u044C\u0441\u044F \u0442\u0440\u0435\u043A\u043E\u043C")),
            h("button", { type: "button", onClick: () => { setPanel(null); p.onArtist(); } },
                h(Icon, { name: "profile" }),
                h("span", null, "\u0422\u0440\u0435\u043A\u0438 \u0438\u0441\u043F\u043E\u043B\u043D\u0438\u0442\u0435\u043B\u044F")),
            h("button", { type: "button", onClick: () => setPanel("queue") },
                h(Icon, { name: "feeds" }),
                h("span", null, "\u041E\u0447\u0435\u0440\u0435\u0434\u044C \u0432\u043E\u0441\u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0434\u0435\u043D\u0438\u044F")),
            h("button", { type: "button", onClick: () => setPanel("settings") },
                h(Icon, { name: "settings" }),
                h("span", null, "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0432\u043E\u0441\u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0434\u0435\u043D\u0438\u044F")),
            h("button", { type: "button", onClick: () => setPanel("animation") },
                h(Icon, { name: "music" }),
                h("span", null, "\u0410\u043D\u0438\u043C\u0430\u0446\u0438\u044F"),
                h("span", { "aria-hidden": "true" }, "\u203A"))) : panel === "animation" ? h(MusicAnimationPicker, null)
            : panel === "settings" ? h("div", { class: "deck-settings" },
                h("label", null,
                    "\u0413\u0440\u043E\u043C\u043A\u043E\u0441\u0442\u044C",
                    h("input", { "aria-label": "\u0413\u0440\u043E\u043C\u043A\u043E\u0441\u0442\u044C", type: "range", min: "0", max: "1", step: ".05", value: volume, onInput: e => setVolume(+e.currentTarget.value) })),
                h("label", null,
                    "\u0422\u0430\u0439\u043C\u0435\u0440 \u0441\u043D\u0430",
                    h("select", { "aria-label": "\u0422\u0430\u0439\u043C\u0435\u0440 \u0441\u043D\u0430", value: sleep, onChange: e => { const n = +e.currentTarget.value; setSleep(n); engine.current?.setSleep(n); } },
                        h("option", { value: -1 }, "\u0414\u043E \u043A\u043E\u043D\u0446\u0430 \u0442\u0440\u0435\u043A\u0430"),
                        [0, 15, 30, 45, 60, 90].map(n => h("option", { value: n }, n ? n + " минут" : "Выключен")))),
                h("button", { type: "button", class: "ghost", "aria-pressed": leveling, onClick: () => setLeveling(engine.current?.setLeveling(!leveling) ?? false) },
                    "\u0412\u044B\u0440\u0430\u0432\u043D\u0438\u0432\u0430\u043D\u0438\u0435 \u0433\u0440\u043E\u043C\u043A\u043E\u0441\u0442\u0438 \u00B7 ",
                    leveling ? "вкл." : "выкл."),
                h("small", { class: "muted" }, "\u0410\u0434\u0430\u043F\u0442\u0438\u0432\u043D\u043E \u0432\u044B\u0440\u0430\u0432\u043D\u0438\u0432\u0430\u0435\u0442 \u0433\u0440\u043E\u043C\u043A\u043E\u0441\u0442\u044C \u0442\u0440\u0435\u043A\u043E\u0432 SocialNet \u043F\u043E \u0441\u0440\u0435\u0434\u043D\u0435\u043C\u0443 \u0443\u0440\u043E\u0432\u043D\u044E \u0441\u0438\u0433\u043D\u0430\u043B\u0430."),
                h("label", null,
                    "\u041F\u043B\u0430\u0432\u043D\u044B\u0439 \u043F\u0435\u0440\u0435\u0445\u043E\u0434",
                    h("select", { "aria-label": "\u041F\u043B\u0430\u0432\u043D\u044B\u0439 \u043F\u0435\u0440\u0435\u0445\u043E\u0434", value: crossfade, onChange: e => setCrossfade(+e.currentTarget.value) }, [0, 2, 4, 6, 8, 12].map(n => h("option", { value: n }, n ? n + " с" : "Выключен")))),
                h("small", { class: "muted" }, "\u0414\u0432\u0430 \u0441\u043E\u0441\u0435\u0434\u043D\u0438\u0445 \u0442\u0440\u0435\u043A\u0430 \u043F\u043B\u0430\u0432\u043D\u043E \u043F\u0435\u0440\u0435\u043A\u0440\u044B\u0432\u0430\u044E\u0442\u0441\u044F \u0432 \u043A\u043E\u043D\u0446\u0435. \u041F\u0440\u0438 \u043F\u043E\u0432\u0442\u043E\u0440\u0435 \u043E\u0434\u043D\u043E\u0433\u043E \u0442\u0440\u0435\u043A\u0430 \u043F\u0435\u0440\u0435\u0445\u043E\u0434 \u043E\u0442\u043A\u043B\u044E\u0447\u0451\u043D."),
                h("div", { class: "deck-eq" },
                    h("button", { class: "ghost", "aria-pressed": eq, onClick: () => { const next = !eq; setEQ(next); engine.current?.setEQ(next, gains); } },
                        "\u042D\u043A\u0432\u0430\u043B\u0430\u0439\u0437\u0435\u0440: ",
                        eq ? "включён" : "выключен"),
                    h("p", { class: "muted" }, "\u0420\u0430\u0431\u043E\u0442\u0430\u0435\u0442 \u0441 \u0444\u0430\u0439\u043B\u0430\u043C\u0438 SocialNet. \u0412\u043D\u0435\u0448\u043D\u0438\u0435 \u0438\u0441\u0442\u043E\u0447\u043D\u0438\u043A\u0438 \u0432\u043E\u0441\u043F\u0440\u043E\u0438\u0437\u0432\u043E\u0434\u044F\u0442\u0441\u044F \u0431\u0435\u0437 \u043E\u0431\u0440\u0430\u0431\u043E\u0442\u043A\u0438."),
                    h("label", null,
                        "\u041F\u0440\u0435\u0441\u0435\u0442 \u044D\u043A\u0432\u0430\u043B\u0430\u0439\u0437\u0435\u0440\u0430",
                        h("select", { value: Object.keys(presets).find(k => eq && presets[k].every((n, i) => n === gains[i])) ?? "", onChange: e => {
                                const values = presets[e.currentTarget.value];
                                if (!values)
                                    return;
                                setEQ(true);
                                setGains(values);
                                engine.current?.setEQ(true, values);
                            } },
                            h("option", { value: "", disabled: true }, eq ? "Свой" : "Выбрать"),
                            Object.keys(presets).map(k => h("option", { key: k, value: k }, k)))),
                    ["Низкие", "Средние", "Высокие"].map((name, i) => h("label", null,
                        name,
                        " \u00B7 ",
                        gains[i] > 0 ? "+" : "",
                        gains[i],
                        " \u0434\u0411",
                        h("input", { type: "range", min: "-12", max: "12", step: "1", value: gains[i], disabled: !eq, "aria-label": name, onInput: e => { const values = gains.map((v, k) => k === i ? +e.currentTarget.value : v); setGains(values); engine.current?.setEQ(eq, values); } }))),
                    h("button", { class: "ghost", onClick: () => { setGains([0, 0, 0]); engine.current?.setEQ(eq, [0, 0, 0]); } }, "\u0421\u0431\u0440\u043E\u0441\u0438\u0442\u044C \u044D\u043A\u0432\u0430\u043B\u0430\u0439\u0437\u0435\u0440"))) : h("div", { class: "deck-full" },
                artwork.cover_url && h("img", { key: artwork.cover_url, class: "deck-art-backdrop", src: artwork.cover_url, alt: "", "aria-hidden": "true", onError: e => { e.currentTarget.hidden = true; } }),
                h(MotionCover, { frame: art => h(CoverCarousel, { queue: p.queue, position: p.position, choose: p.choose }, art), user: p.userId, track: p.track.id, playing: !state.paused, poster: artwork.cover_large_url || artwork.cover_url },
                    h("div", { class: "deck-large-cover" },
                        h(Artwork, { url: artwork.cover_large_url || artwork.cover_original_url || artwork.cover_url, title: p.track.title }))),
                h(LiveSpectrum, { key: p.track.id + p.track.url, engine: engine, paused: state.paused }),
                h("h2", null, p.track.title),
                h("p", null,
                    h(ArtistLink, { name: p.track.artist, onOpen: () => setPanel(null) })),
                h(MusicTimeline, { ...playback, showTimes: true }),
                transport,
                h("div", { class: "deck-full-actions" },
                    h("button", { type: "button", onClick: () => setPanel("queue"), "aria-label": "Открыть очередь · " + p.queue.length },
                        "\u041E\u0447\u0435\u0440\u0435\u0434\u044C \u00B7 ",
                        p.queue.length),
                    h("button", { type: "button", onClick: () => setPanel("more"), "aria-label": "\u0414\u0435\u0439\u0441\u0442\u0432\u0438\u044F \u0441 \u0442\u0440\u0435\u043A\u043E\u043C" }, "\u22EF"),
                    h("button", { type: "button", onClick: () => setPanel("lyrics") }, "\u0422\u0435\u043A\u0441\u0442")))));
}

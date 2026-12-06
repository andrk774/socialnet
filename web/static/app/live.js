import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post, upload, api } from "./api.js";
import { useMe } from "./session.js";
import { ErrorLine, RichText, useLoad } from "./ui.js";
import { Video } from "./posts.js";
import { ExternalLive, LiveRecommendations, LiveSupport } from "./liveextras.js";
import { LiveTransport } from "./livetransport.js";
const status = { scheduled: "Запланирован", live: "В эфире", ended: "Завершён" };
function LiveIcon({ kind = "broadcast" }) { const paths = { broadcast: "M8 8a6 6 0 0 0 0 8m8-8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M12 10v4", play: "m9 5 11 7-11 7Z", plus: "M12 5v14M5 12h14", search: "M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0", calendar: "M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2ZM7 2v5M17 2v5M3 10h18", arrow: "M5 12h14m-5-5 5 5-5 5", chat: "M21 11a9 9 0 0 1-9 9H3l2-4a9 9 0 1 1 16-5Z" }; return h("svg", { class: "live-icon", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.7", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" },
    h("path", { d: paths[kind] ?? paths.broadcast })); }
function liveDate(value) { const date = new Date(value); return Number.isNaN(date.getTime()) ? "Время не указано" : date.toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); }
export function LivePage({ id }) {
    const list = useLoad(() => get("/live"), []);
    const [title, setTitle] = useState("");
    const [when, setWhen] = useState("");
    const [error, setError] = useState(null);
    const [external, setExternal] = useState(false);
    const [externalURL, setExternalURL] = useState("");
    const [filter, setFilter] = useState("all"), [query, setQuery] = useState(""), [creating, setCreating] = useState(false), [busy, setBusy] = useState(false);
    const titleInput = useRef(null);
    const createButton = useRef(null);
    useEffect(() => { if (creating)
        titleInput.current?.focus(); }, [creating]);
    if (id)
        return h(LiveRoom, { key: id, id: id });
    const items = list.data?.items ?? [], found = items.filter(s => (filter === "all" || s.status === filter) && s.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
    function closeCreate() { setCreating(false); createButton.current?.focus(); }
    return h("section", { class: "live-design" },
        h("header", { class: "live-hero" },
            h("div", { class: "live-hero-copy" },
                h("span", { class: "live-eyebrow" },
                    h("span", { class: "live-dot" }),
                    " SOCIALNET LIVE"),
                h("h1", null,
                    "\u0411\u0443\u0434\u044C\u0442\u0435 \u0431\u043B\u0438\u0436\u0435.",
                    h("br", null),
                    "\u0412 \u043F\u0440\u044F\u043C\u043E\u043C \u044D\u0444\u0438\u0440\u0435."),
                h("p", null,
                    "\u0414\u0435\u043B\u0438\u0442\u0435\u0441\u044C \u043C\u043E\u043C\u0435\u043D\u0442\u0430\u043C\u0438, \u0432\u0441\u0442\u0440\u0435\u0447\u0430\u0439\u0442\u0435\u0441\u044C \u0441 \u043B\u044E\u0434\u044C\u043C\u0438",
                    h("br", null),
                    "\u0438 \u043E\u0431\u0441\u0443\u0436\u0434\u0430\u0439\u0442\u0435 \u0432\u0441\u0451, \u0447\u0442\u043E \u043F\u0440\u043E\u0438\u0441\u0445\u043E\u0434\u0438\u0442 \u0441\u0435\u0439\u0447\u0430\u0441."),
                h("button", { class: "live-primary", ref: createButton, "aria-expanded": creating, "aria-controls": "live-create", onClick: () => creating ? closeCreate() : setCreating(true) },
                    h(LiveIcon, { kind: "plus" }),
                    "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u044D\u0444\u0438\u0440")),
            h("div", { class: "live-hero-art", "aria-hidden": "true" },
                h("div", { class: "live-orbit" }),
                h("div", { class: "live-art-screen" },
                    h("span", { class: "live-art-label" },
                        h("span", { class: "live-dot" }),
                        " LIVE"),
                    h("div", { class: "live-art-waves" },
                        h("i", null),
                        h("i", null),
                        h("i", null),
                        h("i", null),
                        h("i", null),
                        h("i", null),
                        h("i", null)),
                    h("span", { class: "live-art-caption" }, "\u041D\u0430 \u043E\u0434\u043D\u043E\u0439 \u0432\u043E\u043B\u043D\u0435")),
                h("div", { class: "live-art-bubble" },
                    h(LiveIcon, { kind: "chat" })),
                h("div", { class: "live-art-play" },
                    h(LiveIcon, { kind: "play" })))),
        creating && h("section", { class: "live-panel live-create", id: "live-create", "aria-labelledby": "live-create-title" },
            h("div", { class: "live-section-heading" },
                h("div", null,
                    h("span", { class: "live-eyebrow" }, "\u0412\u0410\u0428 \u042D\u0424\u0418\u0420"),
                    h("h2", { id: "live-create-title" }, "\u041D\u0430\u0447\u043D\u0438\u0442\u0435 \u0441 \u0438\u0434\u0435\u0438")),
                h("button", { type: "button", class: "live-text-button", disabled: busy, onClick: closeCreate }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C")),
            h("p", { class: "live-muted" }, "\u0421\u043E\u0437\u0434\u0430\u0439\u0442\u0435 \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0443 \u0441\u0435\u0439\u0447\u0430\u0441 \u0438\u043B\u0438 \u0437\u0430\u043F\u043B\u0430\u043D\u0438\u0440\u0443\u0439\u0442\u0435 \u0432\u0441\u0442\u0440\u0435\u0447\u0443. \u041A\u0430\u043C\u0435\u0440\u0430 \u0432\u043A\u043B\u044E\u0447\u0438\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u043F\u043E\u0441\u043B\u0435 \u0437\u0430\u043F\u0443\u0441\u043A\u0430 \u0442\u0440\u0430\u043D\u0441\u043B\u044F\u0446\u0438\u0438."),
            h(ErrorLine, { error: error }),
            h("form", { class: "live-create-form", onSubmit: async (e) => { e.preventDefault(); if (busy)
                    return; setBusy(true); setError(null); try {
                    const s = await post("/live", { title: title.trim(), external_url: external ? externalURL : "", starts_at: when ? new Date(when).toISOString() : undefined });
                    location.assign(`/live/${s.id}`);
                }
                catch (e) {
                    setError(e);
                }
                finally {
                    setBusy(false);
                } } },
                h("label", { class: "live-field-wide" },
                    "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u044D\u0444\u0438\u0440\u0430",
                    h("input", { ref: titleInput, required: true, maxLength: 120, value: title, onInput: e => setTitle(e.currentTarget.value), placeholder: "\u041E \u0447\u0451\u043C \u0431\u0443\u0434\u0435\u043C \u0433\u043E\u0432\u043E\u0440\u0438\u0442\u044C?" })),
                h("label", null,
                    "\u041D\u0430\u0447\u0430\u043B\u043E",
                    h("input", { type: "datetime-local", value: when, onInput: e => setWhen(e.currentTarget.value) }),
                    h("small", null, "\u041E\u0441\u0442\u0430\u0432\u044C\u0442\u0435 \u043F\u0443\u0441\u0442\u044B\u043C, \u0447\u0442\u043E\u0431\u044B \u043D\u0430\u0447\u0430\u0442\u044C \u0441\u0435\u0433\u043E\u0434\u043D\u044F.")),
                h("label", null,
                    "\u0418\u0441\u0442\u043E\u0447\u043D\u0438\u043A",
                    h("select", { "aria-label": "\u0418\u0441\u0442\u043E\u0447\u043D\u0438\u043A", value: external ? "external" : "camera", onChange: e => setExternal(e.currentTarget.value === "external") },
                        h("option", { value: "camera" }, "\u041A\u0430\u043C\u0435\u0440\u0430"),
                        h("option", { value: "external" }, "\u0412\u043D\u0435\u0448\u043D\u044F\u044F \u0442\u0440\u0430\u043D\u0441\u043B\u044F\u0446\u0438\u044F \u043F\u043E \u0441\u0441\u044B\u043B\u043A\u0435"))),
                external && h("label", { class: "live-field-wide" },
                    "\u0421\u0441\u044B\u043B\u043A\u0430 \u043D\u0430 \u0442\u0440\u0430\u043D\u0441\u043B\u044F\u0446\u0438\u044E",
                    h("input", { type: "url", required: true, maxLength: 2048, pattern: "https://.*", value: externalURL, onInput: e => setExternalURL(e.currentTarget.value), placeholder: "https://\u2026" })),
                h("div", { class: "live-create-footer live-field-wide" },
                    h("span", null, "\u041F\u043E\u0441\u043B\u0435 \u0441\u043E\u0437\u0434\u0430\u043D\u0438\u044F \u043E\u0442\u043A\u0440\u043E\u0435\u0442\u0441\u044F \u0443\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u044D\u0444\u0438\u0440\u043E\u043C."),
                    h("button", { class: "live-primary", disabled: busy || !title.trim() },
                        busy ? "Создаём…" : "Создать страницу эфира",
                        h(LiveIcon, { kind: "arrow" }))))),
        h("div", { class: "live-section-heading live-browse-heading" },
            h("div", null,
                h("h2", null, "\u041E\u0442\u043A\u0440\u043E\u0439\u0442\u0435 \u0434\u043B\u044F \u0441\u0435\u0431\u044F \u044D\u0444\u0438\u0440\u044B"),
                h("p", { class: "live-muted" }, "\u0416\u0438\u0432\u043E\u0435 \u043E\u0431\u0449\u0435\u043D\u0438\u0435 \u043D\u0430\u0447\u0438\u043D\u0430\u0435\u0442\u0441\u044F \u0437\u0434\u0435\u0441\u044C")),
            h("button", { class: "live-text-button", onClick: list.reload }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C")),
        h("div", { class: "live-toolbar" },
            h("div", { class: "live-filters", role: "group", "aria-label": "\u0421\u0442\u0430\u0442\u0443\u0441 \u044D\u0444\u0438\u0440\u0430" }, [["all", "Все эфиры"], ["live", "В эфире"], ["scheduled", "Скоро"], ["ended", "Завершённые"]].map(([value, label]) => h("button", { key: value, "aria-pressed": filter === value, onClick: () => setFilter(value) },
                value === "live" && h("span", { class: "live-dot" }),
                label,
                h("span", { class: "live-count" }, value === "all" ? items.length : items.filter(s => s.status === value).length)))),
            h("label", { class: "live-search" },
                h(LiveIcon, { kind: "search" }),
                h("input", { type: "search", "aria-label": "\u041F\u043E\u0438\u0441\u043A \u044D\u0444\u0438\u0440\u043E\u0432", placeholder: "\u041D\u0430\u0439\u0442\u0438 \u044D\u0444\u0438\u0440", value: query, onInput: e => setQuery(e.currentTarget.value) }))),
        h(ErrorLine, { error: list.error }),
        !list.data && !list.error ? h("div", { class: "live-empty", role: "status" },
            h(LiveIcon, null),
            h("h3", null, "\u0417\u0430\u0433\u0440\u0443\u0436\u0430\u0435\u043C \u044D\u0444\u0438\u0440\u044B\u2026")) : !list.error && h(Fragment, null,
            h("p", { class: "live-results", role: "status" }, found.length ? `Показано эфиров: ${found.length}` : ""),
            found.length ? h("div", { class: "live-grid" }, found.map(s => h("a", { key: s.id, class: `live-card live-card-${s.status}`, href: `/live/${s.id}` },
                h("div", { class: `live-card-cover live-palette-${s.id % 4}` },
                    h("span", { class: `live-badge live-badge-${s.status}` },
                        s.status === "live" && h("span", { class: "live-dot" }),
                        status[s.status] ?? s.status),
                    h("div", { class: "live-card-symbol" },
                        h(LiveIcon, { kind: s.status === "scheduled" ? "calendar" : s.status === "ended" ? "play" : "broadcast" })),
                    h("span", { class: "live-cover-source" }, s.external_url ? "Внешняя трансляция" : "Трансляция с камеры")),
                h("div", { class: "live-card-body" },
                    h("h3", null, s.title),
                    h("p", null,
                        h(LiveIcon, { kind: "calendar" }),
                        liveDate(s.starts_at)),
                    h("div", { class: "live-card-footer" },
                        h("span", null, s.status === "live" ? "Присоединиться" : s.status === "scheduled" ? "Открыть анонс" : "Открыть эфир"),
                        h(LiveIcon, { kind: "arrow" })))))) : h("div", { class: "live-empty" },
                h("div", { class: "live-empty-icon" },
                    h(LiveIcon, { kind: query ? "search" : "broadcast" })),
                h("h3", null, query ? "Ничего не нашлось" : filter === "live" ? "Сейчас тихо. Скоро будет эфир" : filter === "scheduled" ? "Новые встречи ещё впереди" : filter === "ended" ? "Здесь появятся завершённые эфиры" : "Первый эфир может быть вашим"),
                h("p", null, query ? "Попробуйте другое название или измените фильтр." : "Создайте встречу, поделитесь её ссылкой и пригласите зрителей."),
                filter !== "all" || query ? h("button", { class: "live-secondary", onClick: () => { setFilter("all"); setQuery(""); } }, "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u0432\u0441\u0435 \u044D\u0444\u0438\u0440\u044B") : h("button", { class: "live-primary", onClick: () => setCreating(true) },
                    h(LiveIcon, { kind: "plus" }),
                    "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u043F\u0435\u0440\u0432\u044B\u0439 \u044D\u0444\u0438\u0440"))),
        h("aside", { class: "live-tip" },
            h(LiveIcon, { kind: "chat" }),
            h("p", null,
                h("strong", null, "\u0411\u043E\u043B\u044C\u0448\u0435, \u0447\u0435\u043C \u043F\u0440\u043E\u0441\u0442\u043E \u0432\u0438\u0434\u0435\u043E"),
                h("span", null, "\u041E\u0431\u0441\u0443\u0436\u0434\u0430\u0439\u0442\u0435 \u044D\u0444\u0438\u0440 \u0432 \u0447\u0430\u0442\u0435, \u043E\u0441\u0442\u0430\u0432\u043B\u044F\u0439\u0442\u0435 \u0440\u0435\u0430\u043A\u0446\u0438\u0438 \u0438 \u0432\u043A\u043B\u044E\u0447\u0430\u0439\u0442\u0435 \u043D\u0430\u043F\u043E\u043C\u0438\u043D\u0430\u043D\u0438\u044F \u043E \u0437\u0430\u043F\u043B\u0430\u043D\u0438\u0440\u043E\u0432\u0430\u043D\u043D\u044B\u0445 \u0432\u0441\u0442\u0440\u0435\u0447\u0430\u0445.")),
            h("a", { href: "/help" },
                "\u041F\u043E\u043C\u043E\u0449\u044C ",
                h(LiveIcon, { kind: "arrow" }))));
}
function LiveRoom({ id }) {
    const me = useMe();
    const [room, setRoom] = useState(null);
    const [error, setError] = useState(null);
    const [body, setBody] = useState("");
    const [connected, setConnected] = useState(false);
    const [record, setRecord] = useState(false);
    const [notice, setNotice] = useState("");
    const [moderator, setModerator] = useState("");
    const [recording, setRecording] = useState(null);
    const video = useRef(null);
    const media = useRef(null);
    const transport = useRef(null);
    const config = useRef({});
    const recorder = useRef(null);
    const active = useRef(false);
    const mounted = useRef(true);
    const current = useRef(null);
    const owner = room?.stream.owner_id === me?.id;
    const [starting, setStarting] = useState(false);
    const [mic, setMic] = useState(true);
    const [camera, setCamera] = useState(true);
    const [parts, setParts] = useState([]);
    useEffect(() => { if (room?.stream.transport !== "server" || room.stream.status !== "ended")
        return; let stopped = false; const refresh = () => get(`/live/${id}/recordings`).then(r => { if (!stopped)
        setParts(r.items); }, e => { if (!stopped)
        setError(e); }); void refresh(); const timer = setInterval(refresh, 15000); return () => { stopped = true; clearInterval(timer); }; }, [id, room?.stream.transport, room?.stream.status]);
    const action = (action, data = {}) => post(`/live/${id}/action`, { action, ...data });
    function clean() { active.current = false; transport.current?.stop(); transport.current = null; if (recorder.current?.state === "recording")
        recorder.current.stop(); media.current?.getTracks().forEach(t => t.stop()); media.current = null; if (video.current)
        video.current.srcObject = null; setConnected(false); }
    async function sync(r) {
        if (!active.current)
            return;
        if (r.stream.status !== "live") {
            clean();
            return;
        }
        await transport.current?.sync(r);
    }
    useEffect(() => { mounted.current = true; let stopped = false; let timer; async function poll() { try {
        const r = await get(`/live/${id}`);
        if (stopped)
            return;
        current.current = r;
        setRoom(r);
        await sync(r);
    }
    catch (e) {
        if (!stopped)
            setError(e);
    }
    finally {
        if (!stopped)
            timer = setTimeout(poll, 3000);
    } } void poll(); const beat = setInterval(() => { if (active.current)
        void action("beat").catch(setError); }, 10000); return () => { stopped = true; mounted.current = false; clearTimeout(timer); clearInterval(beat); clean(); void action("leave").catch(() => { }); }; }, [id]);
    useEffect(() => { const rid = room?.stream.recording_id; if (!rid)
        return; let stopped = false; let timer; async function pollRecording() { try {
        const r = await get(`/videos/${rid}/experience`);
        if (stopped)
            return;
        setRecording(r.video);
        if (r.video.status === "processing")
            timer = setTimeout(pollRecording, 4000);
        else if (r.video.status === "failed")
            setNotice("Не удалось обработать запись. Повторите обработку в видеотеке.");
    }
    catch (e) {
        if (!stopped)
            setError(e);
    } } void pollRecording(); return () => { stopped = true; clearTimeout(timer); }; }, [room?.stream.recording_id]);
    async function start() {
        if (starting)
            return;
        setStarting(true);
        setError(null);
        try {
            if (current.current?.stream.external_url) {
                await action(owner ? "start" : "join");
                active.current = true;
                setConnected(true);
                return;
            }
            config.current = { iceServers: (await get("/calls/config")).ice_servers };
            if (owner) {
                if (!navigator.mediaDevices?.getUserMedia)
                    throw new Error("Камера доступна по HTTPS или на localhost. Откройте защищённый адрес сайта.");
                media.current = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
                setMic(true);
                setCamera(true);
                if (!mounted.current) {
                    clean();
                    return;
                }
                if (video.current) {
                    video.current.srcObject = media.current;
                    void video.current.play().catch(() => { });
                }
                if (record) {
                    if (!window.MediaRecorder)
                        throw new Error("Запись не поддерживается браузером");
                    const rec = new MediaRecorder(media.current);
                    recorder.current = rec;
                    const chunks = [];
                    let size = 0;
                    rec.ondataavailable = e => { if (e.data.size) {
                        chunks.push(e.data);
                        size += e.data.size;
                        if (size > 256 * 1024 * 1024 && rec.state === "recording") {
                            rec.stop();
                            setNotice("Запись остановлена на 256 МБ. Эфир продолжается.");
                        }
                    } };
                    rec.onstop = async () => { if (!chunks.length)
                        return; setNotice("Загружаем запись в видеотеку…"); try {
                        const v = await upload("/videos", new File(chunks, `live-${id}.webm`, { type: rec.mimeType }), { title: current.current?.stream.title ?? "Запись эфира" });
                        await action("recording", { video_id: v.id });
                        setNotice("Запись загружена и обрабатывается.");
                    }
                    catch (e) {
                        setError(e);
                        setNotice("Не удалось загрузить запись. Сохраните её на устройство.");
                        const url = URL.createObjectURL(new Blob(chunks, { type: rec.mimeType }));
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = `live-${id}.webm`;
                        a.click();
                        setTimeout(() => URL.revokeObjectURL(url), 60000);
                    } };
                    rec.start(1000);
                }
                await action("start");
            }
            else
                await action("join");
            active.current = true;
            setConnected(true);
            transport.current = new LiveTransport(id, me.id, config.current, media.current, stream => { if (video.current) {
                video.current.srcObject = stream;
                void video.current.play().catch(() => { });
            } }, setNotice);
        }
        catch (e) {
            clean();
            setError(e);
        }
        finally {
            setStarting(false);
        }
    }
    return h("section", { class: "live-design live-room" },
        h("a", { class: "live-back", href: "/live" }, "\u2190 \u0412\u0441\u0435 \u044D\u0444\u0438\u0440\u044B"),
        h(ErrorLine, { error: error }),
        notice && h("p", { class: "live-notice", role: "status" }, notice),
        h("div", { class: "live-room-layout" },
            h("div", { class: "live-room-main" },
                h("section", { class: "live-player-panel" },
                    room?.stream.external_url ? h(ExternalLive, { url: room.stream.external_url, title: room.stream.title }) : h("div", { class: "live-stage" },
                        h("video", { ref: video, controls: true, autoPlay: true, playsInline: true, muted: !!owner }),
                        !connected && h("div", { class: "live-stage-idle" },
                            h(LiveIcon, null),
                            h("span", null, room?.stream.status === "ended" ? "Эфир завершён" : room?.stream.status === "scheduled" ? "Встреча скоро начнётся" : "Готовы присоединиться?"),
                            room?.stream.status === "scheduled" && h("small", null, liveDate(room.stream.starts_at)))),
                    h("div", { class: "live-controls" },
                        connected && owner && !room?.stream.external_url && h("div", { class: "live-control-row" },
                            h("button", { class: "live-secondary", onClick: () => { media.current?.getAudioTracks().forEach(t => t.enabled = !mic); setMic(!mic); } }, mic ? "Выключить микрофон" : "Включить микрофон"),
                            h("button", { class: "live-secondary", onClick: () => { media.current?.getVideoTracks().forEach(t => t.enabled = !camera); setCamera(!camera); } }, camera ? "Выключить камеру" : "Включить камеру")),
                        room?.stream.status !== "ended" && !connected && h("div", { class: "live-control-row" },
                            owner && !room?.stream.external_url && room?.stream.transport !== "server" && h("label", { class: "live-record-option" },
                                h("input", { type: "checkbox", checked: record, onChange: e => setRecord(e.currentTarget.checked) }),
                                " \u0417\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u044D\u0444\u0438\u0440 (\u0434\u043E 256 \u041C\u0411 \u0432 \u044D\u0442\u043E\u0439 \u0432\u043A\u043B\u0430\u0434\u043A\u0435; \u043D\u0435 \u0437\u0430\u043A\u0440\u044B\u0432\u0430\u0439\u0442\u0435 \u0435\u0451 \u0434\u043E \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0438)"),
                            h("button", { class: "live-primary", onClick: start, disabled: starting || !room || (!owner && room.stream.status !== "live") }, starting ? "Подключаемся…" : owner ? room?.stream.status === "live" ? "Возобновить трансляцию" : "Начать трансляцию" : room?.stream.external_url ? "Присоединиться к обсуждению" : "Смотреть")),
                        (connected || (owner && room?.stream.status === "live")) && h("button", { class: "live-stop", onClick: async () => { try {
                                await action(owner ? "end" : "leave");
                                if (room?.stream.transport === "server")
                                    await api("DELETE", `/live/${id}/media`);
                                clean();
                            }
                            catch (e) {
                                setError(e);
                            } } }, owner ? "Завершить эфир" : "Отключиться"),
                        room?.stream.status === "scheduled" && h("button", { class: "live-secondary", onClick: () => action("remind").then(() => setNotice("Напомним в центре уведомлений"), setError) },
                            h(LiveIcon, { kind: "calendar" }),
                            "\u041D\u0430\u043F\u043E\u043C\u043D\u0438\u0442\u044C \u043E \u043D\u0430\u0447\u0430\u043B\u0435"))),
                h("header", { class: "live-room-heading" },
                    h("span", { class: `live-badge live-badge-${room?.stream.status ?? "scheduled"}` }, room ? status[room.stream.status] : "Подключение…"),
                    h("h1", null, room?.stream.title ?? "Эфир"),
                    h("p", { class: "live-muted" },
                        room && status[room.stream.status],
                        " \u00B7 ",
                        room?.stream.external_url ? "участников страницы" : "зрителей",
                        " ",
                        room?.viewers ?? 0,
                        " \u00B7 \u043F\u0438\u043A ",
                        room?.stream.peak_viewers ?? 0,
                        room && room.max_viewers > 0 ? ` · лимит ${room.max_viewers}` : "")),
                room && h(LiveSupport, { key: `${id}:${me?.id}`, id: id, owner: room.stream.owner_id }),
                room?.stream.transport === "server" && h("p", { class: "live-muted live-record-note" }, "\u0415\u0441\u043B\u0438 \u0437\u0430\u043F\u0438\u0441\u044C \u0432\u043A\u043B\u044E\u0447\u0435\u043D\u0430 \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440\u043E\u043C, \u043E\u043D\u0430 \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u0437\u0434\u0435\u0441\u044C \u043F\u043E\u0441\u043B\u0435 \u0437\u0430\u0432\u0435\u0440\u0448\u0435\u043D\u0438\u044F \u044D\u0444\u0438\u0440\u0430."),
                recording?.hls_url && h(Video, { src: recording.hls_url, mp4: recording.mp4_url, poster: recording.poster_url, title: recording.title }),
                parts.map(part => h("article", { key: part.start },
                    h("h2", null,
                        "\u0417\u0430\u043F\u0438\u0441\u044C \u00B7 ",
                        new Date(part.start).toLocaleString()),
                    h("video", { controls: true, preload: "metadata", src: part.url, style: { width: "100%" } }),
                    h("a", { href: part.url, download: `live-${id}.mp4` }, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C"))),
                owner && h("details", { class: "live-panel live-moderation" },
                    h("summary", null, "\u0423\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u043C\u043E\u0434\u0435\u0440\u0430\u0442\u043E\u0440\u0430\u043C\u0438"),
                    h("form", { class: "stack", onSubmit: e => { e.preventDefault(); void action("moderator", { user_id: Number(moderator) }).then(() => setNotice("Модератор назначен"), setError); } },
                        h("label", null,
                            "ID \u043C\u043E\u0434\u0435\u0440\u0430\u0442\u043E\u0440\u0430",
                            h("input", { type: "number", min: "1", required: true, value: moderator, onInput: e => setModerator(e.currentTarget.value) })),
                        h("button", { class: "live-secondary" }, "\u041D\u0430\u0437\u043D\u0430\u0447\u0438\u0442\u044C \u043C\u043E\u0434\u0435\u0440\u0430\u0442\u043E\u0440\u0430")))),
            h("div", { class: "live-room-sidebar" },
                h("aside", { class: "live-chat-panel", "aria-label": "\u0427\u0430\u0442 \u044D\u0444\u0438\u0440\u0430" },
                    h("header", null,
                        h(LiveIcon, { kind: "chat" }),
                        h("h2", null, "\u041E\u0431\u0441\u0443\u0436\u0434\u0435\u043D\u0438\u0435"),
                        h("span", null, room?.chat.length ?? 0)),
                    h("div", { class: "live-chat-messages" },
                        !room?.chat.length && h("div", { class: "live-chat-empty" },
                            h(LiveIcon, { kind: "chat" }),
                            h("h3", null, "\u0420\u0430\u0437\u0433\u043E\u0432\u043E\u0440 \u043D\u0430\u0447\u0438\u043D\u0430\u0435\u0442\u0441\u044F \u0441 \u0432\u0430\u0441"),
                            h("p", null, room?.stream.status === "live" ? "Поздоровайтесь или задайте вопрос ведущему." : "Сообщения можно отправлять во время эфира.")),
                        room?.chat.map(m => h("article", { key: m.id, class: `live-chat-message${m.pinned ? " pinned" : ""}` },
                            h("strong", null,
                                m.pinned ? "📌 " : "",
                                m.name),
                            h("div", { class: "post-text" },
                                h(RichText, { text: m.body })),
                            h("div", { class: "live-message-actions" },
                                h("button", { "aria-label": `Реакции на сообщение ${m.name}: ${m.reactions}`, onClick: () => action("react", { message_id: m.id }).catch(setError) },
                                    "\u2665 ",
                                    m.reactions),
                                room.can_moderate && h("span", null,
                                    h("button", { onClick: () => action("pin", { message_id: m.id }).catch(setError) }, "\u0417\u0430\u043A\u0440\u0435\u043F\u0438\u0442\u044C / \u043E\u0442\u043A\u0440\u0435\u043F\u0438\u0442\u044C"),
                                    h("button", { onClick: () => action("delete", { message_id: m.id }).catch(setError) }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C")))))),
                    h("form", { class: "live-chat-compose", onSubmit: e => { e.preventDefault(); if (!body.trim())
                            return; void action("chat", { body }).then(() => setBody(""), setError); } },
                        h("input", { "aria-label": "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435 \u0432 \u044D\u0444\u0438\u0440", placeholder: "\u041D\u0430\u043F\u0438\u0448\u0438\u0442\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435\u2026", required: true, maxLength: 1000, value: body, onInput: e => setBody(e.currentTarget.value), disabled: room?.stream.status !== "live" }),
                        h("button", { class: "live-primary", disabled: room?.stream.status !== "live" || !body.trim() },
                            "\u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C",
                            h(LiveIcon, { kind: "arrow" })))),
                room && h(LiveRecommendations, { id: id, owner: room.stream.owner_id }))));
}

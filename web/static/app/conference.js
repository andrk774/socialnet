import { watchCorrection } from "./watch-sync.js";
import { MaskPicker } from "./mask-picker.js";
import { maskStyles } from "./face-overlay.js";
import { reactionIcons } from "./emoji-catalog.js";
import { MeetingBoard, MeetingNotes, meetingNotes } from "./meeting-board.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post, upload, fetchBlob, fullName } from "./api.js";
import { me } from "./session.js";
import { navigate } from "./router.js";
import { ErrorLine } from "./ui.js";
import { ConferenceMedia, ConferenceMix } from "./conference-media.js";
import { ConferenceRTC } from "./conference-rtc.js";
import { list } from "./conference-types.js";
const paths = { chat: "M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l-3 3V11.5a8.5 8.5 0 0 1 17-1", screen: "M9 17v-7m-3 3 3-3 3 3M4 3h16v14H4zM8 21h8", video: "M3 5h12v14H3zM15 9l6-4v14l-6-4", mic: "M9 4a3 3 0 0 1 6 0v8a3 3 0 0 1-6 0zM5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8", close: "m6 6 12 12M18 6 6 18", people: "M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M1 21v-3a7 7 0 0 1 14 0v3M17 4a4 4 0 0 1 0 8M18 15a5 5 0 0 1 5 5", settings: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2", expand: "M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6", pip: "M3 4h18v16H3zM12 12h7v6h-7z", link: "m9 15 6-6M8 17l-2 2a4 4 0 0 1-6-6l5-5a4 4 0 0 1 6 0m2-2 2-2a4 4 0 0 1 6 6l-5 5a4 4 0 0 1-6 0", play: "m8 4 12 8-12 8z", hand: "M8 12V4a2 2 0 0 1 4 0v7-8a2 2 0 0 1 4 0v9-6a2 2 0 0 1 4 0v9c0 6-3 8-8 8-3 0-5-2-6-4l-4-6a2 2 0 0 1 3-3l3 3" };
function Glyph({ name }) { return h("svg", { viewBox: "0 0 24 24", width: "24", height: "24", fill: "none", stroke: "currentColor", "stroke-width": "1.8", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" },
    h("path", { d: paths[name] || paths.settings })); }
function Tool({ name, label, onClick, active = false, disabled = false, danger = false }) { return h("button", { type: "button", class: `conf-tool ${active ? "is-active" : ""} ${danger ? "is-danger" : ""}`, title: label, "aria-label": label, "aria-pressed": active, disabled: disabled, onClick: onClick },
    h(Glyph, { name: name }),
    h("span", null, label)); }
function Feed({ stream, name, muted = false, hide = false }) { const video = useRef(null); useEffect(() => { if (video.current) {
    video.current.srcObject = stream || null;
    void video.current.play().catch(() => { });
} return () => { if (video.current)
    video.current.srcObject = null; }; }, [stream]); return h("div", { class: `conf-feed ${hide ? "hide-camera" : ""}` },
    h("div", { class: "conf-avatar" }, name.slice(0, 1)),
    h("video", { ref: video, autoPlay: true, playsInline: true, muted: muted, "aria-label": name }),
    h("span", { class: "conf-feed-name" }, name)); }
function save(blob, name) { const url = URL.createObjectURL(blob), a = document.createElement("a"); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
function pref(key, fallback = false) { try {
    return localStorage.getItem("call-" + key) === "true" || localStorage.getItem("call-" + key) === null && fallback;
}
catch {
    return fallback;
} }
function preference(key, value) { try {
    localStorage.setItem("call-" + key, String(value));
}
catch { /* privacy mode */ } }
function RecordingArchive({ roomID, saved, onShared }) {
    const [items, setItems] = useState([]), [error, setError] = useState(null), [busy, setBusy] = useState(false);
    useEffect(() => { let live = true; const load = () => get(`/call-rooms/${roomID}/recordings`).then(x => { if (live)
        setItems(x.items); }, e => { if (live)
        setError(e); }); void load(); const timer = setInterval(() => void load(), 15000); return () => { live = false; clearInterval(timer); }; }, [roomID, saved]);
    return h(Fragment, null,
        h("p", null, "\u0417\u0430\u043F\u0438\u0441\u0438 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u0442\u043E\u043B\u044C\u043A\u043E \u0442\u0435\u043A\u0443\u0449\u0438\u043C \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430\u043C \u0431\u0435\u0441\u0435\u0434\u044B \u0434\u043E \u0438\u0441\u0442\u0435\u0447\u0435\u043D\u0438\u044F \u0441\u0441\u044B\u043B\u043A\u0438 \u043D\u0430 \u043A\u043E\u043C\u043D\u0430\u0442\u0443 \u2014 24 \u0447\u0430\u0441\u0430 \u0441 \u0435\u0451 \u0441\u043E\u0437\u0434\u0430\u043D\u0438\u044F. \u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0435 \u043D\u0443\u0436\u043D\u044B\u0435 \u0444\u0430\u0439\u043B\u044B \u043D\u0430 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u043E."),
        saved && h("div", { class: "conf-zone" },
            h("strong", null,
                "\u0417\u0430\u043F\u0438\u0441\u044C \u0433\u043E\u0442\u043E\u0432\u0430 \u00B7 ",
                (saved.file.size / 1048576).toFixed(1),
                " \u041C\u0411"),
            h("button", { disabled: busy, onClick: async () => { setBusy(true); setError(null); try {
                    await upload(`/call-rooms/${roomID}/recordings/${saved.id}`, saved.file);
                    const x = await get(`/call-rooms/${roomID}/recordings`);
                    setItems(x.items);
                    onShared();
                }
                catch (e) {
                    setError(e);
                }
                finally {
                    setBusy(false);
                } } }, busy ? "Сохранение…" : "Сохранить для участников беседы")),
        items.map(item => h("div", { class: "conf-zone" },
            h("strong", null, new Date(item.created_at).toLocaleString()),
            h("span", null,
                (item.size / 1048576).toFixed(1),
                " \u041C\u0411"),
            h("button", { disabled: busy, onClick: async () => { setBusy(true); try {
                    save(await fetchBlob(`/api/v1/call-rooms/${roomID}/recordings/${item.id}`), `socialnet-call-${item.id}.${item.mime === "video/mp4" ? "mp4" : "webm"}`);
                }
                catch (e) {
                    setError(e);
                }
                finally {
                    setBusy(false);
                } } }, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C"))),
        !items.length && !saved && h("p", null, "\u0421\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0445 \u0437\u0430\u043F\u0438\u0441\u0435\u0439 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442."),
        h(ErrorLine, { error: error }));
}
export function CallRoomsCard({ conversationID }) {
    const [lobby, setLobby] = useState(false);
    const [chats, setChats] = useState([]), [selected, setSelected] = useState(conversationID || 0), [rooms, setRooms] = useState([]), [error, setError] = useState(null), [busy, setBusy] = useState(false);
    useEffect(() => { if (!conversationID)
        void get("/conversations").then(x => setChats(x.items), setError); }, [conversationID]);
    useEffect(() => { let active = true; if (selected)
        void get(`/call-rooms?conversation_id=${selected}`).then(x => { if (active)
            setRooms(x.items); }, setError); return () => { active = false; }; }, [selected]);
    const open = (id) => { const url = `/calls/room/${id}`; if (/SocialNetAndroid|; wv\)/.test(navigator.userAgent)) {
        navigate(url);
        return;
    } if (pref("window")) {
        const win = window.open(url, "_blank", "popup,width=1200,height=800");
        if (!win)
            navigate(url);
    }
    else
        navigate(url); };
    return h("section", { class: "conf-launch" },
        h("div", null,
            h("strong", null, "\u041A\u043E\u043C\u043D\u0430\u0442\u0430 \u0437\u0432\u043E\u043D\u043A\u0430"),
            h("p", null, "\u042D\u043A\u0440\u0430\u043D, \u0447\u0430\u0442, \u0440\u0435\u0430\u043A\u0446\u0438\u0438 \u0438 \u0441\u043E\u0432\u043C\u0435\u0441\u0442\u043D\u043E\u0435 \u0432\u0438\u0434\u0435\u043E. \u0412\u043C\u0435\u0441\u0442\u0438\u043C\u043E\u0441\u0442\u044C \u0437\u0430\u0434\u0430\u0451\u0442 \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440.")),
        !conversationID && h("select", { "aria-label": "\u0411\u0435\u0441\u0435\u0434\u0430 \u0434\u043B\u044F \u0437\u0432\u043E\u043D\u043A\u0430", value: selected, onChange: e => setSelected(Number(e.currentTarget.value)) },
            h("option", { value: "0" }, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0431\u0435\u0441\u0435\u0434\u0443"),
            chats.map(c => h("option", { value: c.id }, c.title || c.peer && fullName(c.peer) || "Беседа"))),
        h("label", { class: "meeting-lobby" },
            h("input", { type: "checkbox", checked: lobby, onChange: e => setLobby(e.currentTarget.checked) }),
            "\u0417\u0430\u043B \u043E\u0436\u0438\u0434\u0430\u043D\u0438\u044F"),
        h("button", { class: "primary", disabled: !selected || busy, onClick: async () => { setBusy(true); try {
                const x = await post("/call-rooms", { conversation_id: selected, title: "Звонок в беседе", lobby });
                open(x.id);
            }
            catch (e) {
                setError(e);
            }
            finally {
                setBusy(false);
            } } }, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u043A\u043E\u043C\u043D\u0430\u0442\u0443"),
        rooms.map(r => h("button", { class: "ghost", onClick: () => open(r.id) },
            r.title,
            " \u00B7 \u041E\u0442\u043A\u0440\u044B\u0442\u044C")),
        h(ErrorLine, { error: error }));
}
const Speech = () => (window.SpeechRecognition || window.webkitSpeechRecognition);
export function ConferencePage({ id }) {
    const [saved, setSaved] = useState(null), [announcement, setAnnouncement] = useState(null);
    const [data, setData] = useState(null), [error, setError] = useState(null), [note, setNote] = useState(""), [busy, setBusy] = useState(false), [joined, setJoined] = useState(false), [streams, setStreams] = useState(new Map()), [local, setLocal] = useState(null);
    const [face, setFace] = useState({ icon: "", manual: false, x: .5, y: .46, size: .28 });
    function changeFace(update) {
        const next = { ...face, ...update };
        setFace(next);
        media.current?.face.set(next.icon, next.manual, next.x, next.y, next.size);
    }
    const [panel, setPanel] = useState(""), [mic, setMic] = useState(true), [camera, setCamera] = useState(false), [screen, setScreen] = useState(false), [showVideo, setShowVideo] = useState(pref("show-video", true)), [separate, setSeparate] = useState(pref("window")), [browserOnly, setBrowserOnly] = useState(pref("browser", false)), [recordConsent, setRecordConsent] = useState(false), [broadcastConsent, setBroadcastConsent] = useState(false), [captions, setCaptions] = useState(false), [speaking, setSpeaking] = useState(false), [search, setSearch] = useState(""), [text, setText] = useState(""), [zoneName, setZoneName] = useState(""), [watchID, setWatchID] = useState(""), [broadcastTitle, setBroadcastTitle] = useState("Эфир звонка"), [description, setDescription] = useState(""), [devices, setDevices] = useState([]), [microphone, setMicrophone] = useState(""), [cameraDevice, setCameraDevice] = useState(""), [mirror, setMirror] = useState(true), [effect, setEffect] = useState("none");
    const [video, setVideo] = useState(null);
    const client = useRef(crypto.randomUUID()), media = useRef(null), rtc = useRef(null), mix = useRef(null), recognition = useRef(null), current = useRef(null), mounted = useRef(true), joinedRef = useRef(false), epoch = useRef(0), lastOK = useRef(Date.now()), generation = useRef(0), recording = useRef(false), hostBroadcast = useRef(false), forceMute = useRef(0), forceCamera = useRef(0), joinZone = useRef(0), chatKey = useRef({ text: "", key: "" }), watchRef = useRef(null), root = useRef(null);
    const room = data?.room, mine = list(room?.people).find(p => p.client === client.current), host = room?.owner === me()?.id;
    const ticket = list(room?.queue).find(t => t.id === me()?.id);
    const waiting = !!room?.lobby && !host && ticket?.status !== "approved";
    const notes = useRef("");
    async function send(a) { return post(`/call-rooms/${id}/action`, { ...a, client: client.current }); }
    async function action(a) { try {
        const x = await send(a);
        apply(x);
        setError(null);
        return x;
    }
    catch (e) {
        setError(e);
        throw e;
    } }
    function perform(a) { void action(a).catch(() => { }); }
    function stopSpeech() { recognition.current?.stop(); recognition.current = null; setSpeaking(false); }
    function cleanup() { generation.current++; epoch.current++; joinedRef.current = false; stopSpeech(); rtc.current?.stop(); rtc.current = null; mix.current?.stop(); mix.current = null; media.current?.stop(); media.current = null; recording.current = false; hostBroadcast.current = false; setJoined(false); setLocal(null); setStreams(new Map()); setScreen(false); }
    function apply(x) {
        if (!mounted.current || current.current && x.room.revision < current.current.room.revision)
            return;
        current.current = x;
        setData(x);
        lastOK.current = Date.now();
        const state = x.room, p = list(state.people).find(q => q.client === client.current);
        if (p && !p.viewer && joinedRef.current)
            notes.current = meetingNotes(state, p.zone);
        if (joinedRef.current && (!p || state.ended)) {
            cleanup();
            setNote(state.ended ? "Звонок завершён" : "Подключение завершено. Можно войти снова.");
            return;
        }
        if (!joinedRef.current || !p)
            return;
        if (forceMute.current !== p.mute_version) {
            forceMute.current = p.mute_version;
            media.current?.setMic(false);
            setMic(false);
            stopSpeech();
            setNote("Организатор выключил ваш микрофон");
        }
        if (forceCamera.current !== p.camera_version) {
            forceCamera.current = p.camera_version;
            void media.current?.setCamera(false);
            media.current?.setEffect("none");
            setEffect("none");
            media.current?.stopShare();
            setCamera(false);
            setScreen(false);
            setNote("Организатор выключил вашу камеру и демонстрацию");
        }
        if (joinZone.current !== p.zone) {
            joinZone.current = p.zone;
            rtc.current?.reset();
            setNote("Вы перешли в другой зал");
        }
        if (recording.current && state.recording !== client.current) {
            mix.current?.stopRecord();
            recording.current = false;
        }
        if (hostBroadcast.current && state.broadcast !== client.current) {
            hostBroadcast.current = false;
            rtc.current?.setBroadcast(null);
        }
        void rtc.current?.sync(state);
    }
    useEffect(() => {
        mounted.current = true;
        let polling = false, stopped = false;
        const poll = async () => { if (polling || stopped)
            return; polling = true; const version = epoch.current; try {
            const x = await get(`/call-rooms/${id}?client=${client.current}`);
            if (!stopped && version === epoch.current)
                apply(x);
        }
        catch (e) {
            if (stopped)
                return;
            setError(e);
            if (joinedRef.current && (e.status === 403 || e.status === 404 || Date.now() - lastOK.current > 15000)) {
                cleanup();
                setNote("Доступ или соединение потеряны. Камера и микрофон остановлены.");
            }
        }
        finally {
            polling = false;
        } };
        void poll();
        const interval = setInterval(poll, 1500);
        const before = (e) => { if (joinedRef.current) {
            e.preventDefault();
            e.returnValue = "";
        } };
        window.addEventListener("beforeunload", before);
        return () => { stopped = true; mounted.current = false; clearInterval(interval); window.removeEventListener("beforeunload", before); if (joinedRef.current)
            void send({ action: "leave" }).catch(() => { });
        else if (current.current?.room.queue?.some(t => t.id === me()?.id))
            void send({ action: "cancel_request" }).catch(() => { }); cleanup(); };
    }, [id]);
    useEffect(() => { const state = data?.room; if (!mix.current || !state || !joined)
        return; mix.current.update(list(state.people).filter(p => !p.viewer && p.zone === 0).map(p => ({ id: p.client, name: p.name, stream: p.client === client.current ? local : streams.get(p.client) })).filter((p) => !!p.stream)); }, [data, streams, local, joined]);
    const watching = room?.watch;
    useEffect(() => { let active = true; setVideo(null); if (watching?.video)
        void get(`/videos/${watching.video}`).then(v => { if (active)
            setVideo(v); }, e => { if (active)
            setError(e); }); return () => { active = false; }; }, [watching?.video]);
    useEffect(() => {
        const v = watchRef.current;
        if (!v || !watching || !data)
            return;
        const fix = watchCorrection(v.currentTime, watching.position, watching.playing, watching.at, data.server_time, v.duration);
        if (fix.position !== null)
            v.currentTime = fix.position;
        v.playbackRate = fix.rate;
        if (watching.playing)
            void v.play().catch(() => setNote("Нажмите «Включить видео», чтобы разрешить воспроизведение"));
        else
            v.pause();
    }, [data, video]);
    async function join(viewer = false) {
        if (busy || joinedRef.current || waiting)
            return;
        setBusy(true);
        setError(null);
        const gen = ++generation.current;
        let fresh = null;
        try {
            if (!viewer) {
                fresh = new ConferenceMedia(fullName(me()), setNote, () => setScreen(false));
                fresh.faceMessage = message => { if (media.current === fresh) {
                    setFace(old => ({ ...old, manual: true }));
                    setNote(message);
                } };
                fresh.face.set(face.icon, face.manual, face.x, face.y, face.size);
                await fresh.start(camera, microphone, cameraDevice, mic);
            }
            const cfg = await get("/calls/config");
            if (gen !== generation.current) {
                fresh?.stop();
                return;
            }
            const x = await send({ action: "join", viewer, mic, camera, record_consent: recordConsent, broadcast_consent: broadcastConsent });
            if (gen !== generation.current) {
                fresh?.stop();
                void send({ action: "leave" }).catch(() => { });
                return;
            }
            media.current = fresh;
            setLocal(fresh?.stream || null);
            mix.current = viewer ? null : new ConferenceMix();
            rtc.current = new ConferenceRTC(client.current, { iceServers: cfg.ice_servers }, fresh?.stream || null, null, send, setStreams, setNote);
            joinedRef.current = true;
            epoch.current++;
            setJoined(true);
            forceMute.current = 0;
            forceCamera.current = 0;
            joinZone.current = 0;
            apply(x);
            if (!cfg.relay_configured)
                setNote("TURN не настроен: соединение между некоторыми сетями может быть недоступно");
            void navigator.mediaDevices.enumerateDevices().then(setDevices).catch(() => { });
        }
        catch (e) {
            fresh?.stop();
            setError(e);
        }
        finally {
            if (mounted.current)
                setBusy(false);
        }
    }
    async function leave(end = false) { cleanup(); try {
        apply(await send({ action: end ? "end" : "leave" }));
    }
    catch (e) {
        setError(e);
    } }
    async function shareLink() { try {
        await navigator.clipboard.writeText(location.origin + `/calls/room/${id}`);
        setNote("Ссылка скопирована. Войти могут только участники беседы.");
    }
    catch {
        setNote(location.origin + `/calls/room/${id}`);
    } }
    async function capture() {
        if (recording.current) {
            mix.current?.stopRecord();
            recording.current = false;
            perform({ action: "record", value: false });
            return;
        }
        try {
            await action({ action: "record", value: true });
            if (!joinedRef.current || current.current?.room.recording !== client.current)
                throw new Error("Запись уже остановлена");
            mix.current.record(blob => { const name = `socialnet-call-${new Date().toISOString().replace(/[:.]/g, "-")}.${blob.type.includes("mp4") ? "mp4" : "webm"}`; save(blob, name); setSaved({ id: crypto.randomUUID(), file: new File([blob], name, { type: blob.type }) }); setNote("Запись скачана. В разделе «Записи» её можно сохранить для участников беседы."); }, () => { recording.current = false; perform({ action: "record", value: false }); setNote("Запись остановлена: достигнут предел 30 минут или 256 МБ"); });
            recording.current = true;
        }
        catch (e) {
            setError(e);
            perform({ action: "record", value: false });
        }
    }
    async function broadcast() { try {
        if (hostBroadcast.current) {
            await action({ action: "broadcast", value: false });
            rtc.current?.setBroadcast(null);
            hostBroadcast.current = false;
            return;
        }
        await action({ action: "broadcast", value: true, text: broadcastTitle, description });
        if (!joinedRef.current || current.current?.room.broadcast !== client.current)
            throw new Error("Эфир уже остановлен");
        hostBroadcast.current = true;
        rtc.current?.setBroadcast(mix.current.stream);
        const notice = { key: crypto.randomUUID(), body: `Эфир звонка: ${broadcastTitle}\n${description}\n${location.origin}/calls/room/${id}`, conversation: current.current.conversation_id };
        setAnnouncement(notice);
        await post(`/conversations/${notice.conversation}/messages`, { body: notice.body, client_id: notice.key });
        setAnnouncement(null);
        setNote("Ссылка на эфир отправлена в беседу. Запись включается отдельно.");
    }
    catch (e) {
        setError(e);
    } }
    function speech() {
        if (recognition.current) {
            stopSpeech();
            return;
        }
        ;
        const Factory = Speech();
        if (!Factory)
            return;
        if (!confirm("Распознавать вашу речь и показывать её участникам этого зала? Браузер может передавать звук своему сервису распознавания. Чужой микрофон не распознаётся."))
            return;
        const r = new Factory();
        r.lang = "ru-RU";
        r.continuous = true;
        r.interimResults = false;
        r.onresult = e => { for (let i = e.resultIndex; i < e.results.length; i++)
            if (e.results[i].isFinal && media.current?.mic)
                perform({ action: "caption", text: e.results[i][0].transcript.slice(0, 500), key: crypto.randomUUID() }); };
        r.onerror = e => { setNote("Распознавание речи: " + e.error); stopSpeech(); };
        r.onend = () => { if (recognition.current === r) {
            recognition.current = null;
            setSpeaking(false);
        } };
        recognition.current = r;
        try {
            r.start();
            setSpeaking(true);
            setCaptions(true);
        }
        catch (e) {
            setError(e);
            stopSpeech();
        }
    }
    function popup() { const win = window.open("about:blank", "_blank", "popup,width=1200,height=800"); if (!win) {
        setNote("Разрешите всплывающие окна для SocialNet");
        return;
    } void leave().finally(() => { win.location.href = location.href; }); }
    const toggle = (name) => setPanel(panel === name ? "" : name);
    const people = list(room?.people), inZone = people.filter(p => !p.viewer && p.zone === (mine?.zone || 0)), reaction = list(room?.reactions).slice(-6), recentCaptions = list(room?.captions).slice(-2);
    return h("div", { class: "conference", ref: root },
        h("header", { class: "conf-header" },
            h("div", null,
                h("span", { class: "conf-eyebrow" }, "SOCIALNET \u00B7 \u0417\u0412\u041E\u041D\u041E\u041A"),
                h("h1", null, room?.title || "Комната звонка"),
                h("p", null, joined ? `${mine?.viewer ? "Просмотр эфира" : list(room?.zones).find(z => z.id === mine?.zone)?.name || "Общий зал"} · ${people.length} участников` : room?.ended ? "Звонок завершён" : "Камера и микрофон включатся после входа")),
            h("button", { class: "conf-link", onClick: () => setPanel("recordings") },
                "\u0417\u0430\u043F\u0438\u0441\u0438",
                saved ? " · 1" : ""),
            h("button", { class: "conf-link", onClick: shareLink },
                h(Glyph, { name: "link" }),
                "\u0421\u0441\u044B\u043B\u043A\u0430")),
        (error || note) && h("div", { class: "conf-notice", role: "status" },
            h(ErrorLine, { error: error }),
            note && h("span", null, note),
            h("button", { "aria-label": "\u0421\u043A\u0440\u044B\u0442\u044C \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0435", onClick: () => { setError(null); setNote(""); } }, "\u00D7")),
        joined && mine && !mine.viewer ? h("nav", { class: "meeting-tools", "aria-label": "\u0421\u043E\u0432\u043C\u0435\u0441\u0442\u043D\u0430\u044F \u0440\u0430\u0431\u043E\u0442\u0430" },
            host && room?.lobby && h("button", { onClick: () => toggle("people") },
                "\u041E\u0436\u0438\u0434\u0430\u044E\u0442 \u00B7 ",
                list(room.queue).length),
            h("button", { "aria-pressed": panel === "board", onClick: () => toggle("board") }, "\u0414\u043E\u0441\u043A\u0430"),
            h("button", { "aria-pressed": panel === "notes", onClick: () => toggle("notes") }, "\u0418\u0442\u043E\u0433\u0438 \u0432\u0441\u0442\u0440\u0435\u0447\u0438")) : !joined && notes.current && h("div", { class: "meeting-tools" },
            h("button", { onClick: () => toggle("notes") }, "\u0418\u0442\u043E\u0433\u0438 \u0432\u0441\u0442\u0440\u0435\u0447\u0438")),
        h("div", { class: "conf-body" },
            h("main", { class: "conf-main" }, !joined ? h("div", { class: "conf-lobby" },
                h("div", { class: "conf-lobby-art" },
                    h(Glyph, { name: "video" })),
                h("h2", null, room?.ended ? "До следующей встречи" : "Будем на связи"),
                h("p", null,
                    "\u0417\u0430\u043A\u0440\u044B\u0442\u0430\u044F \u043A\u043E\u043C\u043D\u0430\u0442\u0430 \u0434\u043B\u044F \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432 \u0431\u0435\u0441\u0435\u0434\u044B. ",
                    data ? `До ${data.max_speakers} собеседников и ${data.max_viewers} зрителей эфира.` : "Загружаем вместимость…"),
                !room?.ended && waiting && h("section", { class: "meeting-queue", "aria-live": "polite" },
                    h("p", null, ticket?.status === "pending" ? "Ожидаем решения организатора" : ticket?.status === "denied" ? "Организатор отклонил запрос" : "Вход после подтверждения организатором"),
                    h("button", { class: "conf-primary", onClick: () => perform({ action: ticket?.status === "pending" ? "cancel_request" : "request_entry" }) }, ticket?.status === "pending" ? "Отозвать запрос" : "Запросить вход")),
                !room?.ended && !waiting && h(Fragment, null,
                    ticket?.status === "approved" && h("p", { role: "status" }, "\u0412\u0445\u043E\u0434 \u0440\u0430\u0437\u0440\u0435\u0448\u0451\u043D. \u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430 \u0438 \u043F\u0440\u0438\u0441\u043E\u0435\u0434\u0438\u043D\u0438\u0442\u0435\u0441\u044C."),
                    h("label", null,
                        h("input", { type: "checkbox", checked: mic, onChange: e => setMic(e.currentTarget.checked) }),
                        "\u041C\u0438\u043A\u0440\u043E\u0444\u043E\u043D \u043F\u0440\u0438 \u0432\u0445\u043E\u0434\u0435"),
                    h("label", null,
                        h("input", { type: "checkbox", checked: camera, onChange: e => setCamera(e.currentTarget.checked) }),
                        "\u041A\u0430\u043C\u0435\u0440\u0430 \u043F\u0440\u0438 \u0432\u0445\u043E\u0434\u0435"),
                    h("label", null,
                        h("input", { type: "checkbox", checked: recordConsent, onChange: e => setRecordConsent(e.currentTarget.checked) }),
                        "\u0420\u0430\u0437\u0440\u0435\u0448\u0430\u044E \u0437\u0430\u043F\u0438\u0441\u044C \u043E\u0431\u0449\u0435\u0433\u043E \u0437\u0430\u043B\u0430 \u0438 \u0435\u0451 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u0435 \u0434\u043B\u044F \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432 \u0431\u0435\u0441\u0435\u0434\u044B"),
                    h("label", null,
                        h("input", { type: "checkbox", checked: broadcastConsent, onChange: e => setBroadcastConsent(e.currentTarget.checked) }),
                        "\u0420\u0430\u0437\u0440\u0435\u0448\u0430\u044E \u044D\u0444\u0438\u0440 \u043E\u0431\u0449\u0435\u0433\u043E \u0437\u0430\u043B\u0430 \u0434\u043B\u044F \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432 \u0431\u0435\u0441\u0435\u0434\u044B"),
                    room?.recording && h("p", { class: "conf-warning" }, "\u0412 \u043E\u0431\u0449\u0435\u043C \u0437\u0430\u043B\u0435 \u0438\u0434\u0451\u0442 \u0437\u0430\u043F\u0438\u0441\u044C"),
                    room?.broadcast && h("p", { class: "conf-warning" },
                        "\u0418\u0434\u0451\u0442 \u044D\u0444\u0438\u0440: ",
                        room.broadcast_title),
                    h("button", { class: "conf-primary", disabled: busy || !data, onClick: () => void join() }, busy ? "Подключение…" : "Присоединиться"),
                    room?.broadcast && h("button", { class: "conf-secondary", disabled: busy, onClick: () => void join(true) }, "\u0421\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u044D\u0444\u0438\u0440 \u0431\u0435\u0437 \u043A\u0430\u043C\u0435\u0440\u044B \u0438 \u043C\u0438\u043A\u0440\u043E\u0444\u043E\u043D\u0430")),
                h("a", { href: data ? `/im/${data.conversation_id}` : "/calls" }, "\u0412\u0435\u0440\u043D\u0443\u0442\u044C\u0441\u044F \u043A \u0431\u0435\u0441\u0435\u0434\u0435")) :
                h(Fragment, null,
                    h("div", { class: "conf-badges" },
                        room?.recording && h("span", { class: "conf-record-badge" }, "\u25CF \u0418\u0434\u0451\u0442 \u0437\u0430\u043F\u0438\u0441\u044C"),
                        room?.broadcast && h("span", { class: "conf-live-badge" }, "\u25CF \u042D\u0444\u0438\u0440 \u0434\u043B\u044F \u0431\u0435\u0441\u0435\u0434\u044B")),
                    h("div", { class: `conf-stage ${inZone.length > 1 ? "is-grid" : ""}` }, mine?.viewer ? h(Feed, { stream: streams.get(room?.broadcast || ""), name: room?.broadcast_title || "Ожидание эфира" }) : inZone.map(p => h("div", { class: "conf-tile", key: p.client },
                        h(Feed, { stream: p.client === client.current ? local : streams.get(p.client), name: `${p.name}${p.client === client.current ? " · Вы" : ""}`, muted: p.client === client.current, hide: !showVideo && p.client !== client.current }),
                        h("div", { class: "conf-tile-status" },
                            p.hand && "✋",
                            !p.mic && "Микрофон выключен")))),
                    captions && recentCaptions.length > 0 && h("div", { class: "conf-captions", "aria-live": "polite" }, recentCaptions.map(e => h("p", null,
                        h("strong", null,
                            e.name,
                            ":"),
                        " ",
                        e.text))),
                    h("div", { class: "conf-floating-reactions", "aria-live": "polite" }, reaction.map(e => h("span", { key: e.id, title: e.name }, e.text))),
                    watching && h("section", { class: "conf-watch" },
                        h("h3", null,
                            "\u0421\u043C\u043E\u0442\u0440\u0438\u043C \u0432\u043C\u0435\u0441\u0442\u0435 \u00B7 ",
                            video?.title || "Видео"),
                        video?.mp4_url || video?.hls_url ? h("video", { ref: watchRef, src: video.mp4_url || video.hls_url, playsInline: true, onError: () => setNote("Браузер не воспроизводит этот формат видео. Выберите видео с MP4-версией.") }) : h("p", null, "\u0417\u0430\u0433\u0440\u0443\u0437\u043A\u0430 \u0438\u043B\u0438 \u043D\u0435\u0442 \u0434\u043E\u0441\u0442\u0443\u043F\u0430 \u043A \u0432\u0438\u0434\u0435\u043E"),
                        h("button", { onClick: () => void watchRef.current?.play() }, "\u0412\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0432\u0438\u0434\u0435\u043E"),
                        host && h(Fragment, null,
                            h("button", { onClick: () => perform({ action: "watch", video: watching.video, position: watchRef.current?.currentTime || 0, value: !watching.playing }) }, watching.playing ? "Пауза для всех" : "Воспроизвести для всех"),
                            h("input", { "aria-label": "\u041F\u0435\u0440\u0435\u043C\u043E\u0442\u043A\u0430 \u0441\u043E\u0432\u043C\u0435\u0441\u0442\u043D\u043E\u0433\u043E \u0432\u0438\u0434\u0435\u043E", type: "range", min: "0", max: watchRef.current?.duration || 1, value: watchRef.current?.currentTime || 0, onChange: e => perform({ action: "watch", video: watching.video, position: Number(e.currentTarget.value), value: watching.playing }) }),
                            h("button", { onClick: () => perform({ action: "watch", video: "" }) }, "\u0417\u0430\u043A\u043E\u043D\u0447\u0438\u0442\u044C \u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440"))))),
            (joined || panel === "recordings" || panel === "notes") && panel && h("aside", { class: "conf-panel" },
                h("header", null,
                    h("h2", null, { board: "Общая доска", notes: "Итоги встречи", chat: "Чат звонка", people: "Участники", settings: "Настройки", effects: "Виртуальный фон", rooms: "Сессионные залы", watch: "Смотреть вместе", transcript: "Расшифровка", broadcast: "Эфир звонка", reactions: "Реакции", recordings: "Записи звонка" }[panel]),
                    h("button", { "aria-label": "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u043F\u0430\u043D\u0435\u043B\u044C", onClick: () => setPanel("") }, "\u00D7")),
                panel === "chat" && h(Fragment, null,
                    h("p", null, "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0442\u0435\u043A\u0443\u0449\u0435\u0433\u043E \u0437\u0430\u043B\u0430. \u0414\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u0434\u043E \u0438\u0441\u0442\u0435\u0447\u0435\u043D\u0438\u044F \u0441\u0441\u044B\u043B\u043A\u0438 \u0447\u0435\u0440\u0435\u0437 24 \u0447\u0430\u0441\u0430."),
                    h("div", { class: "conf-messages", "aria-live": "polite" }, list(room?.chat).map(e => h("article", { key: e.id },
                        h("strong", null, e.name),
                        h("time", null, new Date(e.at).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })),
                        h("p", null, e.text)))),
                    h("form", { onSubmit: async (e) => { e.preventDefault(); if (!text.trim())
                            return; const draft = text; if (chatKey.current.text !== draft)
                            chatKey.current = { text: draft, key: crypto.randomUUID() }; try {
                            await action({ action: "chat", text: draft, key: chatKey.current.key });
                            setText(t => t === draft ? "" : t);
                            chatKey.current = { text: "", key: "" };
                        }
                        catch { /* draft remains */ } } },
                        h("textarea", { "aria-label": "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435 \u0432 \u0437\u0432\u043E\u043D\u043A\u0435", maxLength: 2000, value: text, onInput: e => setText(e.currentTarget.value), placeholder: "\u041D\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430\u043C\u2026" }),
                        h("button", { class: "conf-primary", disabled: !text.trim() }, "\u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C"))),
                panel === "board" && room && mine && !mine.viewer && h(MeetingBoard, { key: mine.zone, room: room, zone: mine.zone, user: mine.id, act: action }),
                panel === "notes" && h(MeetingNotes, { text: notes.current }),
                panel === "people" && host && list(room?.queue).map(t => h("section", { class: "meeting-card", key: t.id },
                    h("strong", null, t.name),
                    h("div", { class: "meeting-buttons" },
                        h("button", { onClick: () => perform({ action: "admit", target: t.id }) }, "\u0412\u043F\u0443\u0441\u0442\u0438\u0442\u044C"),
                        h("button", { onClick: () => perform({ action: "deny", target: t.id }) }, "\u041E\u0442\u043A\u043B\u043E\u043D\u0438\u0442\u044C")))),
                panel === "people" && h(Fragment, null,
                    h("input", { "aria-label": "\u041D\u0430\u0439\u0442\u0438 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430", type: "search", placeholder: "\u041F\u043E\u0438\u0441\u043A \u043F\u043E \u0438\u043C\u0435\u043D\u0438", value: search, onInput: e => setSearch(e.currentTarget.value) }),
                    h("button", { class: "conf-secondary", onClick: shareLink }, "\u041F\u0440\u0438\u0433\u043B\u0430\u0441\u0438\u0442\u044C \u043F\u043E \u0441\u0441\u044B\u043B\u043A\u0435"),
                    h("p", null, "\u0412\u0445\u043E\u0434 \u043F\u043E \u0441\u0441\u044B\u043B\u043A\u0435 \u0442\u043E\u043B\u044C\u043A\u043E \u0434\u043B\u044F \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432 \u044D\u0442\u043E\u0439 \u0431\u0435\u0441\u0435\u0434\u044B."),
                    host && h("div", { class: "conf-inline" },
                        h("button", { onClick: () => perform({ action: "mute" }) }, "\u0412\u044B\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u043C\u0438\u043A\u0440\u043E\u0444\u043E\u043D\u044B"),
                        h("button", { onClick: () => perform({ action: "camera_off" }) }, "\u0412\u044B\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u043A\u0430\u043C\u0435\u0440\u044B"),
                        h("button", { onClick: () => perform({ action: "lower_hands" }) }, "\u041E\u043F\u0443\u0441\u0442\u0438\u0442\u044C \u0440\u0443\u043A\u0438")),
                    people.filter(p => p.name.toLocaleLowerCase().includes(search.toLocaleLowerCase())).map(p => h("article", { class: "conf-person", key: p.client },
                        h("span", { class: "conf-person-avatar" }, p.name.slice(0, 1)),
                        h("div", null,
                            h("strong", null, p.name),
                            h("small", null,
                                p.id === room?.owner ? "Организатор · " : "",
                                p.viewer ? "Зритель" : list(room?.zones).find(z => z.id === p.zone)?.name,
                                p.hand ? " · ✋" : ""),
                            h("small", null,
                                p.mic ? "Микрофон включён" : "Микрофон выключен",
                                " \u00B7 ",
                                p.camera ? "Камера включена" : "Камера выключена"),
                            host && !p.viewer && h("div", { class: "conf-inline" },
                                h("button", { onClick: () => perform({ action: "mute", target: p.id }) }, "\u041C\u0438\u043A\u0440\u043E\u0444\u043E\u043D \u0432\u044B\u043A\u043B."),
                                h("button", { onClick: () => perform({ action: "camera_off", target: p.id }) }, "\u041A\u0430\u043C\u0435\u0440\u0430 \u0432\u044B\u043A\u043B."),
                                h("select", { "aria-label": `Зал: ${p.name}`, value: p.zone, onChange: e => perform({ action: "zone_move", target: p.id, zone: Number(e.currentTarget.value) }) }, list(room?.zones).map(z => h("option", { value: z.id }, z.name)))))))),
                panel === "reactions" && h(Fragment, null,
                    h("div", { class: "conf-emojis" }, reactionIcons.map(emoji => h("button", { "aria-label": `Реакция ${emoji}`, onClick: () => perform({ action: "reaction", text: emoji, key: crypto.randomUUID() }) }, emoji))),
                    !mine?.viewer && h("button", { class: "conf-secondary", onClick: () => perform({ action: "hand", value: !mine?.hand }) }, mine?.hand ? "Опустить руку" : "✋ Поднять руку")),
                panel === "rooms" && h(Fragment, null,
                    h("p", null, "\u0417\u0432\u0443\u043A, \u0432\u0438\u0434\u0435\u043E, \u0447\u0430\u0442 \u0438 \u0441\u0443\u0431\u0442\u0438\u0442\u0440\u044B \u0440\u0430\u0437\u0434\u0435\u043B\u0435\u043D\u044B \u043F\u043E \u0437\u0430\u043B\u0430\u043C. \u0417\u0430\u043F\u0438\u0441\u044C \u0438 \u044D\u0444\u0438\u0440 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u0442\u043E\u043B\u044C\u043A\u043E \u0432 \u043E\u0431\u0449\u0435\u043C \u0437\u0430\u043B\u0435."),
                    list(room?.zones).map(z => h("div", { class: "conf-zone" },
                        h("strong", null, z.name),
                        h("span", null,
                            people.filter(p => p.zone === z.id && !p.viewer).length,
                            " \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432"),
                        h("button", { disabled: mine?.zone === z.id || mine?.viewer, onClick: () => perform({ action: "zone_move", target: me()?.id, zone: z.id }) }, "\u041F\u0435\u0440\u0435\u0439\u0442\u0438"),
                        host && z.id !== 0 && h("button", { onClick: () => perform({ action: "zone_delete", zone: z.id }) }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C \u0437\u0430\u043B"))),
                    host && h("form", { onSubmit: e => { e.preventDefault(); perform({ action: "zone_create", text: zoneName }); setZoneName(""); } },
                        h("input", { "aria-label": "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0437\u0430\u043B\u0430", maxLength: 60, value: zoneName, onInput: e => setZoneName(e.currentTarget.value), placeholder: "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u043D\u043E\u0432\u043E\u0433\u043E \u0437\u0430\u043B\u0430" }),
                        h("button", { disabled: !zoneName.trim() }, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u0437\u0430\u043B"))),
                panel === "watch" && h(Fragment, null,
                    h("p", null, "\u041E\u0440\u0433\u0430\u043D\u0438\u0437\u0430\u0442\u043E\u0440 \u0432\u044B\u0431\u0438\u0440\u0430\u0435\u0442 \u0432\u0438\u0434\u0435\u043E SocialNet. \u041A\u0430\u0436\u0434\u044B\u0439 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A \u0441\u043C\u043E\u0442\u0440\u0438\u0442 \u0435\u0433\u043E \u0441\u043E \u0441\u0432\u043E\u0438\u043C\u0438 \u043F\u0440\u0430\u0432\u0430\u043C\u0438 \u0434\u043E\u0441\u0442\u0443\u043F\u0430."),
                    host ? h("form", { onSubmit: e => { e.preventDefault(); const match = watchID.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i); if (!match) {
                            setError(new Error("Укажите ссылку или ID видео SocialNet"));
                            return;
                        } perform({ action: "watch", video: match[0], position: 0, value: true }); } },
                        h("input", { "aria-label": "\u0421\u0441\u044B\u043B\u043A\u0430 \u043D\u0430 \u0432\u0438\u0434\u0435\u043E SocialNet", value: watchID, onInput: e => setWatchID(e.currentTarget.value), placeholder: "\u0421\u0441\u044B\u043B\u043A\u0430 \u043D\u0430 \u0432\u0438\u0434\u0435\u043E SocialNet" }),
                        h("button", { class: "conf-primary", disabled: !watchID }, "\u0421\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u0432\u043C\u0435\u0441\u0442\u0435")) : h("p", null, "\u0412\u0438\u0434\u0435\u043E \u0438 \u0432\u043E\u0441\u043F\u0440\u043E\u0438\u0437\u0432\u0435\u0434\u0435\u043D\u0438\u0435\u043C \u0443\u043F\u0440\u0430\u0432\u043B\u044F\u0435\u0442 \u043E\u0440\u0433\u0430\u043D\u0438\u0437\u0430\u0442\u043E\u0440.")),
                panel === "transcript" && h(Fragment, null,
                    h("p", null, "\u0422\u0435\u043A\u0441\u0442 \u043F\u043E\u044F\u0432\u043B\u044F\u0435\u0442\u0441\u044F \u043E\u0442 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432, \u0432\u043A\u043B\u044E\u0447\u0438\u0432\u0448\u0438\u0445 \u0440\u0430\u0441\u043F\u043E\u0437\u043D\u0430\u0432\u0430\u043D\u0438\u0435 \u0441\u0432\u043E\u0435\u0439 \u0440\u0435\u0447\u0438. \u0412\u043E\u0437\u043C\u043E\u0436\u043D\u044B \u043E\u0448\u0438\u0431\u043A\u0438. \u041F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 256 \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442\u043E\u0432 \u0442\u0435\u043A\u0443\u0449\u0435\u0433\u043E \u0437\u0430\u043B\u0430."),
                    h("label", null,
                        h("input", { type: "checkbox", checked: captions, onChange: e => setCaptions(e.currentTarget.checked) }),
                        "\u041F\u043E\u043A\u0430\u0437\u044B\u0432\u0430\u0442\u044C \u0441\u0443\u0431\u0442\u0438\u0442\u0440\u044B"),
                    h("button", { disabled: !Speech() || !mic || mine?.viewer, onClick: speech }, speaking ? "Остановить распознавание моей речи" : "Распознавать мою речь"),
                    !Speech() && h("p", null, "\u042D\u0442\u043E\u0442 \u0431\u0440\u0430\u0443\u0437\u0435\u0440 \u043D\u0435 \u043F\u043E\u0434\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u0435\u0442 \u0440\u0430\u0441\u043F\u043E\u0437\u043D\u0430\u0432\u0430\u043D\u0438\u0435 \u0440\u0435\u0447\u0438."),
                    h("button", { disabled: !list(room?.captions).length, onClick: () => save(new Blob([list(room?.captions).map(e => `${new Date(e.at).toLocaleTimeString()} ${e.name}: ${e.text}`).join("\n")], { type: "text/plain;charset=utf-8" }), "socialnet-transcript.txt") }, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C \u0440\u0430\u0441\u0448\u0438\u0444\u0440\u043E\u0432\u043A\u0443"),
                    list(room?.captions).map(e => h("article", { class: "conf-transcript" },
                        h("strong", null, e.name),
                        h("p", null, e.text)))),
                panel === "recordings" && h(RecordingArchive, { roomID: id, saved: saved, onShared: () => setSaved(null) }),
                panel === "broadcast" && h(Fragment, null,
                    h("p", null,
                        "\u042D\u0444\u0438\u0440 \u0432\u0438\u0434\u044F\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0438 \u0431\u0435\u0441\u0435\u0434\u044B \u043F\u043E \u044D\u0442\u043E\u0439 \u0441\u0441\u044B\u043B\u043A\u0435. \u0414\u043E ",
                        data?.max_viewers,
                        " \u0437\u0440\u0438\u0442\u0435\u043B\u0435\u0439. \u041F\u0435\u0440\u0435\u0434 \u043D\u0430\u0447\u0430\u043B\u043E\u043C \u0442\u0440\u0435\u0431\u0443\u0435\u0442\u0441\u044F \u0441\u043E\u0433\u043B\u0430\u0441\u0438\u0435 \u0432\u0441\u0435\u0445 \u0441\u043E\u0431\u0435\u0441\u0435\u0434\u043D\u0438\u043A\u043E\u0432 \u043E\u0431\u0449\u0435\u0433\u043E \u0437\u0430\u043B\u0430."),
                    h("label", null,
                        "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435",
                        h("input", { maxLength: 120, value: broadcastTitle, onInput: e => setBroadcastTitle(e.currentTarget.value) })),
                    h("label", null,
                        "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435",
                        h("textarea", { maxLength: 1000, value: description, onInput: e => setDescription(e.currentTarget.value) })),
                    h("p", null, "\u0417\u0430\u043F\u0438\u0441\u044C \u0432\u043A\u043B\u044E\u0447\u0430\u0435\u0442\u0441\u044F \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E. \u041F\u043E\u0441\u043B\u0435 \u043E\u0441\u0442\u0430\u043D\u043E\u0432\u043A\u0438 \u043E\u0440\u0433\u0430\u043D\u0438\u0437\u0430\u0442\u043E\u0440 \u043C\u043E\u0436\u0435\u0442 \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0435\u0451 \u0434\u043B\u044F \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432 \u0431\u0435\u0441\u0435\u0434\u044B \u0432 \u0440\u0430\u0437\u0434\u0435\u043B\u0435 \u00AB\u0417\u0430\u043F\u0438\u0441\u0438\u00BB."),
                    announcement && h("button", { onClick: async () => { try {
                            await post(`/conversations/${announcement.conversation}/messages`, { body: announcement.body, client_id: announcement.key });
                            setAnnouncement(null);
                            setNote("Ссылка отправлена в беседу");
                        }
                        catch (e) {
                            setError(e);
                        } } }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u0443 \u0441\u0441\u044B\u043B\u043A\u0438 \u0432 \u0431\u0435\u0441\u0435\u0434\u0443"),
                    h("button", { class: "conf-primary", disabled: !host || mine?.zone !== 0, onClick: () => void broadcast() }, room?.broadcast === client.current ? "Завершить эфир" : "Начать эфир")),
                panel === "effects" && h(Fragment, null,
                    h("h3", null, "\u041C\u0430\u0441\u043A\u0438 \u0438 \u044D\u043C\u043E\u0434\u0437\u0438"),
                    h(MaskPicker, { mode: "conference", value: face.icon, select: icon => changeFace({ icon }) }),
                    face.icon && h(Fragment, null,
                        h("p", null,
                            maskStyles.find(([id]) => id === face.icon)?.[1],
                            " \u00B7 ",
                            screen ? "Маска появится после показа экрана" : effect === "avatar" ? "Выключите аватар для показа маски" : !camera ? "Включите камеру для показа маски" : face.manual ? "Ручное положение" : "В кадре должно быть видно лицо"),
                        h("label", null,
                            h("input", { type: "checkbox", checked: face.manual, onChange: e => changeFace({ manual: e.currentTarget.checked }) }),
                            "\u041F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u0432\u0440\u0443\u0447\u043D\u0443\u044E"),
                        face.manual && h("div", { class: "face-position" },
                            h("label", null,
                                "\u041F\u043E \u0433\u043E\u0440\u0438\u0437\u043E\u043D\u0442\u0430\u043B\u0438",
                                h("input", { type: "range", min: "0", max: "1", step: ".01", value: face.x, onInput: e => changeFace({ x: e.currentTarget.valueAsNumber }) })),
                            h("label", null,
                                "\u041F\u043E \u0432\u0435\u0440\u0442\u0438\u043A\u0430\u043B\u0438",
                                h("input", { type: "range", min: "0", max: "1", step: ".01", value: face.y, onInput: e => changeFace({ y: e.currentTarget.valueAsNumber }) })),
                            h("label", null,
                                "\u0420\u0430\u0437\u043C\u0435\u0440 \u043C\u0430\u0441\u043A\u0438",
                                h("input", { type: "range", min: ".05", max: ".85", step: ".01", value: face.size, onInput: e => changeFace({ size: e.currentTarget.valueAsNumber }) })))),
                    h("h3", null, "\u0412\u0438\u0440\u0442\u0443\u0430\u043B\u044C\u043D\u044B\u0439 \u0444\u043E\u043D"),
                    h("p", null, "\u0424\u043E\u043D \u043E\u0431\u0440\u0430\u0431\u0430\u0442\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u043D\u0430 \u0432\u0430\u0448\u0435\u043C \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435. \u0417\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u0435 \u0441\u0432\u043E\u0451 \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0435 \u0438\u043B\u0438 \u0440\u0430\u0437\u043C\u044B\u0432\u0430\u0439\u0442\u0435 \u0444\u043E\u043D \u0437\u0430 \u0447\u0435\u043B\u043E\u0432\u0435\u043A\u043E\u043C."),
                    h("div", { class: "conf-effect-grid" },
                        [['none', 'Без фона'], ['blur', 'Размытие'], ['avatar', 'Аватар']].map(([value, label]) => h("button", { "aria-label": label, class: effect === value ? "selected" : "", onClick: () => { try {
                                media.current?.setEffect(value);
                                setEffect(value);
                            }
                            catch (e) {
                                setError(e);
                            } } },
                            value === "avatar" ? "🙂" : value === "blur" ? "◌" : "○",
                            h("span", null, label))),
                        h("label", { class: "conf-upload" },
                            "\uFF0B",
                            h("span", null, "\u0421\u0432\u043E\u0439 \u0444\u043E\u043D"),
                            h("input", { type: "file", accept: "image/png,image/jpeg,image/webp", onChange: async (e) => { const f = e.currentTarget.files?.[0]; if (f)
                                    try {
                                        await media.current?.background(f);
                                        setEffect("image");
                                    }
                                    catch (err) {
                                        setError(err);
                                    } } }))),
                    h("label", null,
                        h("input", { type: "checkbox", checked: mirror, onChange: e => { setMirror(e.currentTarget.checked); if (media.current)
                                media.current.mirror = e.currentTarget.checked; } }),
                        "\u041E\u0442\u0437\u0435\u0440\u043A\u0430\u043B\u0438\u0442\u044C \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u0435"),
                    h("p", null, "\u0410\u0432\u0430\u0442\u0430\u0440 \u0440\u0435\u0430\u0433\u0438\u0440\u0443\u0435\u0442 \u043D\u0430 \u0432\u0430\u0448 \u0433\u043E\u043B\u043E\u0441. \u0414\u043B\u044F \u043D\u0435\u0433\u043E \u043D\u0435 \u0442\u0440\u0435\u0431\u0443\u0435\u0442\u0441\u044F \u043A\u0430\u043C\u0435\u0440\u0430.")),
                panel === "settings" && h(Fragment, null,
                    h("button", { onClick: () => setPanel("effects") }, "\u041C\u0430\u0441\u043A\u0438 \u0438 \u044D\u043C\u043E\u0434\u0437\u0438"),
                    h("button", { onClick: () => setPanel("effects") }, "\u0412\u0438\u0440\u0442\u0443\u0430\u043B\u044C\u043D\u044B\u0439 \u0444\u043E\u043D \u0438 \u0430\u0432\u0430\u0442\u0430\u0440"),
                    h("button", { onClick: () => setPanel("rooms") }, "\u0421\u0435\u0441\u0441\u0438\u043E\u043D\u043D\u044B\u0435 \u0437\u0430\u043B\u044B"),
                    h("button", { onClick: () => setPanel("transcript") }, "\u0420\u0430\u0441\u0448\u0438\u0444\u0440\u043E\u0432\u043A\u0430 \u0438 \u0441\u0443\u0431\u0442\u0438\u0442\u0440\u044B"),
                    host && h(Fragment, null,
                        h("button", { disabled: mine?.zone !== 0 || typeof MediaRecorder === "undefined", onClick: () => void capture() }, room?.recording === client.current ? "Остановить и скачать запись" : "Записать звонок"),
                        h("button", { onClick: () => setPanel("broadcast") }, "\u0417\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u044C \u044D\u0444\u0438\u0440")),
                    h("hr", null),
                    h("label", null,
                        h("input", { type: "checkbox", checked: showVideo, onChange: e => { setShowVideo(e.currentTarget.checked); preference("show-video", e.currentTarget.checked); } }),
                        "\u041F\u043E\u043A\u0430\u0437\u044B\u0432\u0430\u0442\u044C \u043A\u0430\u043C\u0435\u0440\u044B \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432"),
                    h("label", null,
                        h("input", { type: "checkbox", checked: separate, onChange: e => { setSeparate(e.currentTarget.checked); preference("window", e.currentTarget.checked); } }),
                        "\u041E\u0442\u043A\u0440\u044B\u0432\u0430\u0442\u044C \u043A\u043E\u043C\u043D\u0430\u0442\u044B \u0432 \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E\u043C \u043E\u043A\u043D\u0435"),
                    !/SocialNetAndroid|; wv\)/.test(navigator.userAgent) && h("label", null,
                        h("input", { type: "checkbox", checked: browserOnly, onChange: e => { setBrowserOnly(e.currentTarget.checked); preference("browser", e.currentTarget.checked); } }),
                        "\u0412\u0441\u0435\u0433\u0434\u0430 \u043E\u0442\u043A\u0440\u044B\u0432\u0430\u0442\u044C \u0437\u0432\u043E\u043D\u043E\u043A \u0432 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435"),
                    h("button", { onClick: popup }, "\u041F\u0435\u0440\u0435\u043D\u0435\u0441\u0442\u0438 \u0437\u0432\u043E\u043D\u043E\u043A \u0432 \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E\u0435 \u043E\u043A\u043D\u043E"),
                    !mine?.viewer && h(Fragment, null,
                        h("label", null,
                            "\u041C\u0438\u043A\u0440\u043E\u0444\u043E\u043D",
                            h("select", { value: microphone, onChange: async (e) => { const value = e.currentTarget.value; try {
                                    await media.current?.setMicrophone(value);
                                    setMicrophone(value);
                                }
                                catch (err) {
                                    setError(err);
                                } } },
                                h("option", { value: "" }, "\u041F\u043E \u0443\u043C\u043E\u043B\u0447\u0430\u043D\u0438\u044E"),
                                devices.filter(d => d.kind === "audioinput").map(d => h("option", { value: d.deviceId }, d.label || "Микрофон")))),
                        h("label", null,
                            "\u041A\u0430\u043C\u0435\u0440\u0430",
                            h("select", { value: cameraDevice, onChange: async (e) => { const value = e.currentTarget.value; try {
                                    if (camera)
                                        await media.current?.setCamera(true, value);
                                    setCameraDevice(value);
                                }
                                catch (err) {
                                    setError(err);
                                } } },
                                h("option", { value: "" }, "\u041F\u043E \u0443\u043C\u043E\u043B\u0447\u0430\u043D\u0438\u044E"),
                                devices.filter(d => d.kind === "videoinput").map(d => h("option", { value: d.deviceId }, d.label || "Камера")))),
                        h("label", null,
                            h("input", { type: "checkbox", checked: mine?.record_consent || false, onChange: e => perform({ action: "consent", record_consent: e.currentTarget.checked, broadcast_consent: mine?.broadcast_consent }) }),
                            "\u0420\u0430\u0437\u0440\u0435\u0448\u0438\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C"),
                        h("label", null,
                            h("input", { type: "checkbox", checked: mine?.broadcast_consent || false, onChange: e => perform({ action: "consent", record_consent: mine?.record_consent, broadcast_consent: e.currentTarget.checked }) }),
                            "\u0420\u0430\u0437\u0440\u0435\u0448\u0438\u0442\u044C \u044D\u0444\u0438\u0440"),
                        h("p", null, "\u041E\u0442\u0437\u044B\u0432 \u0441\u043E\u0433\u043B\u0430\u0441\u0438\u044F \u043E\u0441\u0442\u0430\u043D\u0430\u0432\u043B\u0438\u0432\u0430\u0435\u0442 \u0441\u043E\u043E\u0442\u0432\u0435\u0442\u0441\u0442\u0432\u0443\u044E\u0449\u0438\u0439 \u0440\u0435\u0436\u0438\u043C \u0434\u043B\u044F \u0432\u0441\u0435\u0433\u043E \u043E\u0431\u0449\u0435\u0433\u043E \u0437\u0430\u043B\u0430.")),
                    host && h("button", { class: "conf-danger-text", onClick: () => { if (confirm("Завершить звонок для всех?"))
                            void leave(true); } }, "\u0417\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u044C \u0434\u043B\u044F \u0432\u0441\u0435\u0445")))),
        joined && h("footer", { class: "conf-controls" },
            h("div", null,
                h(Tool, { name: "chat", label: "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0447\u0430\u0442", active: panel === "chat", onClick: () => toggle("chat") }),
                h(Tool, { name: "screen", label: screen ? "Остановить демонстрацию" : "Демонстрация экрана", active: screen, disabled: mine?.viewer || !navigator.mediaDevices?.getDisplayMedia, onClick: () => void media.current?.share().then(() => setScreen(!!media.current?.screenOn), setError) }),
                h(Tool, { name: "play", label: "\u0421\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u0432\u0438\u0434\u0435\u043E \u0432\u043C\u0435\u0441\u0442\u0435", active: panel === "watch", onClick: () => toggle("watch") })),
            h("div", null,
                h(Tool, { name: "hand", label: "\u0420\u0435\u0430\u043A\u0446\u0438\u0438 \u0438 \u043F\u043E\u0434\u043D\u044F\u0442\u0430\u044F \u0440\u0443\u043A\u0430", active: !!mine?.hand || panel === "reactions", onClick: () => toggle("reactions") }),
                h(Tool, { name: "video", label: camera ? "Выключить камеру" : "Включить камеру", active: camera, disabled: mine?.viewer, onClick: async () => { try {
                        await media.current?.setCamera(!camera, cameraDevice);
                        setCamera(!camera);
                        perform({ action: "media", mic, camera: !camera });
                    }
                    catch (e) {
                        setError(e);
                    } } }),
                h(Tool, { name: "mic", label: mic ? "Выключить микрофон" : "Включить микрофон", active: mic, disabled: mine?.viewer, onClick: async () => { try {
                        await media.current?.setMic(!mic);
                        setMic(media.current?.mic || false);
                        if (mic)
                            stopSpeech();
                        perform({ action: "media", mic: media.current?.mic || false, camera });
                    }
                    catch (e) {
                        setError(e);
                    } } }),
                h(Tool, { name: "close", label: "\u0412\u044B\u0439\u0442\u0438 \u0438\u0437 \u0437\u0432\u043E\u043D\u043A\u0430", danger: true, onClick: () => void leave() })),
            h("div", null,
                h(Tool, { name: "people", label: "\u0423\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0438", active: panel === "people", onClick: () => toggle("people") }),
                h(Tool, { name: "settings", label: "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0437\u0432\u043E\u043D\u043A\u0430", active: panel === "settings", onClick: () => toggle("settings") }),
                h(Tool, { name: "pip", label: "\u041A\u0430\u0440\u0442\u0438\u043D\u043A\u0430 \u0432 \u043A\u0430\u0440\u0442\u0438\u043D\u043A\u0435", disabled: !document.pictureInPictureEnabled, onClick: () => { const v = root.current?.querySelector(".conf-stage video"); if (v)
                        void v.requestPictureInPicture().catch(setError); } }),
                h(Tool, { name: "expand", label: "\u041D\u0430 \u0432\u0435\u0441\u044C \u044D\u043A\u0440\u0430\u043D", onClick: () => { if (document.fullscreenElement)
                        void document.exitFullscreen().catch(setError);
                    else
                        void root.current?.requestFullscreen().catch(setError); } }))));
}

import { AnimatedGift, GreetingCard } from "./live-chat.js";
import { anonymousDefault } from "./wallet-guard.js";
import { celebrate } from "./socialmotion.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, fetchBlob, get, post, upload } from "./api.js";
import { coins } from "./coins.js";
import { ErrorLine, RichText, Loading, useLoad } from "./ui.js";
import { Icon } from "./shellparts.js";
export function PrivateVideo({ url }) {
    const [src, setSrc] = useState("");
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const object = useRef("");
    const alive = useRef(true);
    useEffect(() => () => { alive.current = false; URL.revokeObjectURL(object.current); }, []);
    async function load() { if (busy)
        return; setBusy(true); try {
        const blob = await fetchBlob(url);
        if (alive.current) {
            object.current = URL.createObjectURL(blob);
            setSrc(object.current);
        }
    }
    catch (e) {
        if (alive.current)
            setError(e);
    }
    finally {
        if (alive.current)
            setBusy(false);
    } }
    return h("div", { class: "chat-video" },
        h(ErrorLine, { error: error }),
        src ? h("video", { controls: true, playsInline: true, preload: "metadata", src: src }) : h("button", { disabled: busy, onClick: load }, busy ? "Загрузка…" : "▶ Видеосообщение"));
}
// Mask the actual video before encoding. A circular preview alone would
// otherwise upload the edges of the room outside the visible frame.
function circularStream(camera, source) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 480;
    const context = canvas.getContext("2d", { alpha: false });
    if (!context || !canvas.captureStream)
        throw new ApiError(400, "camera_unavailable", "В этом браузере запись кружков недоступна.");
    context.beginPath();
    context.arc(240, 240, 240, 0, Math.PI * 2);
    context.clip();
    const draw = () => {
        const w = camera.videoWidth, h = camera.videoHeight, size = Math.min(w, h);
        if (size > 0 && camera.readyState >= 2)
            context.drawImage(camera, (w - size) / 2, (h - size) / 2, size, size, 0, 0, 480, 480);
    };
    draw();
    const stream = canvas.captureStream(24);
    source.getAudioTracks().forEach(track => stream.addTrack(track));
    const render = window.setInterval(draw, 1000 / 24);
    return { stream, stop: () => { clearInterval(render); stream.getTracks().forEach(track => track.stop()); } };
}
export function VideoRecorder({ done, close }) {
    const [state, setState] = useState("idle");
    const [seconds, setSeconds] = useState(0);
    const [blob, setBlob] = useState(null);
    const [src, setSrc] = useState("");
    const [error, setError] = useState(null);
    const release = useRef();
    const [round, setRound] = useState(false);
    const camera = useRef(null);
    const rec = useRef(null);
    const alive = useRef(true);
    const timer = useRef();
    const stream = useRef(null);
    useEffect(() => () => { alive.current = false; clearInterval(timer.current); release.current?.(); if (rec.current) {
        rec.current.onstop = null;
        if (rec.current.state !== "inactive")
            rec.current.stop();
    } stream.current?.getTracks().forEach(t => t.stop()); }, []);
    useEffect(() => { if (!blob) {
        setSrc("");
        return;
    } const u = URL.createObjectURL(blob); setSrc(u); return () => URL.revokeObjectURL(u); }, [blob]);
    async function start(circle = false) {
        setRound(circle);
        setError(null);
        setBlob(null);
        setState("permission");
        try {
            const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: { width: { ideal: 480 }, height: { ideal: 480 }, facingMode: "user" } });
            if (!alive.current) {
                s.getTracks().forEach(t => t.stop());
                return;
            }
            stream.current = s;
            const mime = ["video/webm;codecs=vp8,opus", "video/mp4", "video/webm"].find(x => MediaRecorder.isTypeSupported(x));
            const video = camera.current;
            if (!video)
                throw new ApiError(400, "camera_unavailable", "Камера недоступна.");
            video.srcObject = s;
            video.muted = true;
            await video.play();
            if (!alive.current) {
                s.getTracks().forEach(t => t.stop());
                return;
            }
            const masked = circle ? circularStream(video, s) : undefined;
            release.current = masked?.stop;
            const r = new MediaRecorder(masked?.stream ?? s, mime ? { mimeType: mime, videoBitsPerSecond: 800000 } : undefined);
            rec.current = r;
            let size = 0;
            const chunks = [];
            r.ondataavailable = e => { chunks.push(e.data); size += e.data.size; if (size > 45 * 1024 * 1024 && r.state !== "inactive")
                r.stop(); };
            r.onstop = () => { clearInterval(timer.current); release.current?.(); s.getTracks().forEach(t => t.stop()); if (alive.current) {
                setBlob(new Blob(chunks, { type: r.mimeType }));
                setState("preview");
            } };
            r.start(500);
            setSeconds(0);
            setState("recording");
            const start = Date.now();
            timer.current = setInterval(() => { const n = Math.floor((Date.now() - start) / 1000); setSeconds(n); if (n >= 59 && r.state !== "inactive")
                r.stop(); }, 250);
        }
        catch (e) {
            release.current?.();
            stream.current?.getTracks().forEach(t => t.stop());
            if (alive.current) {
                setError(e);
                setState("idle");
            }
        }
    }
    async function save() { if (!blob || state === "uploading")
        return; setState("uploading"); setError(null); try {
        const v = await upload("/video-messages", new File([blob], blob.type.includes("mp4") ? "message.mp4" : "message.webm", { type: blob.type }));
        if (alive.current)
            done(v);
    }
    catch (e) {
        if (alive.current) {
            setError(e);
            setState("preview");
        }
    } }
    return h("section", { class: "chat-video video-compose", "aria-label": "\u0417\u0430\u043F\u0438\u0441\u044C \u0432\u0438\u0434\u0435\u043E\u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F" },
        h("div", { class: "chat-section-heading" },
            h("span", { class: "chat-tool-symbol" },
                h(Icon, { name: "video" })),
            h("div", null,
                h("h3", null, "\u0411\u043B\u0438\u0436\u0435, \u0447\u0435\u043C \u0442\u0435\u043A\u0441\u0442"),
                h("p", { class: "muted" }, "\u0414\u043E 60 \u0441\u0435\u043A\u0443\u043D\u0434 \u00B7 \u0434\u043E 50 \u041C\u0411"))),
        h("p", { class: "muted" }, "\u0417\u0430\u043F\u0438\u0448\u0438\u0442\u0435 \u043A\u043E\u0440\u043E\u0442\u043A\u043E\u0435 \u0432\u0438\u0434\u0435\u043E \u0438\u043B\u0438 \u0432\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0433\u043E\u0442\u043E\u0432\u043E\u0435. \u041F\u0435\u0440\u0435\u0434 \u043E\u0442\u043F\u0440\u0430\u0432\u043A\u043E\u0439 \u043C\u043E\u0436\u043D\u043E \u043F\u043E\u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442."),
        h(ErrorLine, { error: error }),
        h("video", { class: round ? "round-camera" : "", ref: camera, hidden: state !== "recording" && state !== "permission", muted: true, playsInline: true }),
        src && h("video", { src: src, controls: true, playsInline: true }),
        h("div", { class: "video-actions" },
            state === "recording" ? h("button", { class: "primary recording-button", onClick: () => rec.current?.stop() },
                "\u25A0 \u0417\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u044C \u00B7 ",
                seconds,
                " \u0441") : h("button", { class: "primary", disabled: state === "permission" || state === "uploading", onClick: () => void start() }, state === "permission" ? "Ожидаем доступ к камере…" : blob ? "Записать заново" : "Записать с камеры"),
            state !== "recording" && h("button", { type: "button", disabled: state === "permission" || state === "uploading", onClick: () => void start(true) }, "\u0417\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u043A\u0440\u0443\u0436\u043E\u043A")),
        h("label", { class: "video-file" },
            h(Icon, { name: "upload" }),
            h("strong", null, "\u0412\u044B\u0431\u0440\u0430\u0442\u044C \u0432\u0438\u0434\u0435\u043E \u0441 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0430"),
            h("small", null, "MP4, WebM \u0438\u043B\u0438 MOV"),
            h("input", { "aria-label": "\u0412\u044B\u0431\u0440\u0430\u0442\u044C \u0432\u0438\u0434\u0435\u043E", type: "file", accept: "video/mp4,video/webm,video/quicktime", disabled: state === "recording" || state === "permission" || state === "uploading", onChange: e => { const f = e.currentTarget.files?.[0]; if (f) {
                    if (f.size > 50 * 1024 * 1024) {
                        setError(new ApiError(400, "local_validation", "Максимум 50 МБ"));
                        return;
                    }
                    setError(null);
                    setBlob(f);
                    setState("preview");
                } } })),
        h("div", { class: "video-actions" },
            blob && state !== "recording" && h("button", { class: "primary", disabled: state === "uploading" || state === "permission", onClick: save }, state === "uploading" ? "Обработка…" : "Прикрепить к сообщению"),
            h("button", { class: "ghost", onClick: close }, "\u041E\u0442\u043C\u0435\u043D\u0430")),
        h("small", { class: "muted" }, "\u041F\u0440\u0438\u043A\u0440\u0435\u043F\u043B\u0435\u043D\u0438\u0435 \u0434\u043E\u0431\u0430\u0432\u0438\u0442 \u0432\u0438\u0434\u0435\u043E \u0432 \u0447\u0435\u0440\u043D\u043E\u0432\u0438\u043A \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F."));
}
export function ChatGifts({ recipient, username, close, onSent, attach }) {
    const catalog = useLoad(() => get("/gifts/catalog"), []);
    const [gift, setGift] = useState(null);
    const [text, setText] = useState("");
    const [anonymous, setAnonymous] = useState(() => anonymousDefault());
    const [busy, setBusy] = useState(false);
    const [balance, setBalance] = useState(null);
    const [error, setError] = useState(null);
    const [key] = useState(() => crypto.randomUUID());
    const locked = useRef(false);
    const payload = useRef(null);
    async function send() {
        if (!gift || locked.current)
            return;
        locked.current = true;
        setBusy(true);
        setError(null);
        payload.current ??= { gift_id: gift.id, message: text, anonymous, idempotency_key: key };
        try {
            const receipt = await post(`/users/${recipient}/gifts`, payload.current);
            celebrate("gifts");
            setBalance(receipt.balance);
            onSent?.();
        }
        catch (e) {
            setError(e);
        }
        finally {
            locked.current = false;
            setBusy(false);
        }
    }
    return h("section", { class: "music-panel creator-gifts", "aria-label": "\u041E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u044C \u043F\u043E\u0434\u0430\u0440\u043E\u043A" },
        h("h2", null, username ? "Подарок для @" + username : "Подарок собеседнику"),
        attach && balance === null && !busy && !payload.current && h(GreetingCard, { attach: attach }),
        h(ErrorLine, { error: error || catalog.error }),
        balance !== null ? h("p", { role: "status" },
            gift && h(AnimatedGift, { name: gift.name, size: 114 }),
            "\u041F\u043E\u0434\u0430\u0440\u043E\u043A \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D. \u0412 \u043A\u043E\u0448\u0435\u043B\u044C\u043A\u0435 \u043E\u0441\u0442\u0430\u043B\u043E\u0441\u044C ",
            coins(balance),
            ".") : h("div", null,
            h("p", null, "\u041F\u043E\u0434\u0430\u0440\u043E\u043A \u0438 \u043F\u043E\u0437\u0434\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u0432 \u043F\u0440\u043E\u0444\u0438\u043B\u0435. \u041C\u043E\u043D\u0435\u0442\u044B \u0437\u0430 \u043F\u043E\u0434\u0430\u0440\u043E\u043A \u0441\u043F\u0438\u0441\u044B\u0432\u0430\u044E\u0442\u0441\u044F \u0441 \u0432\u0430\u0448\u0435\u0433\u043E \u0431\u0430\u043B\u0430\u043D\u0441\u0430 \u0438 \u043D\u0435 \u043F\u043E\u0441\u0442\u0443\u043F\u0430\u044E\u0442 \u043F\u043E\u043B\u0443\u0447\u0430\u0442\u0435\u043B\u044E."),
            !catalog.data && !catalog.error && h(Loading, null),
            h("div", { class: "row" }, catalog.data?.items?.map(g => h("button", { class: "ghost", key: g.id, "aria-pressed": gift?.id === g.id, disabled: busy || !!payload.current, onClick: () => setGift(g) },
                h(AnimatedGift, { name: g.name, size: 42 }),
                " ",
                g.name,
                " \u00B7 ",
                coins(g.price)))),
            gift && h("div", null,
                h("label", null,
                    "\u041F\u043E\u0437\u0434\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435",
                    h("textarea", { maxLength: 200, value: text, disabled: busy || !!payload.current, onInput: e => setText(e.currentTarget.value) })),
                h("label", { class: "check" },
                    h("input", { type: "checkbox", disabled: busy || !!payload.current, checked: anonymous, onChange: e => setAnonymous(e.currentTarget.checked) }),
                    " \u0421\u043A\u0440\u044B\u0442\u044C \u043C\u043E\u0451 \u0438\u043C\u044F \u0432 \u043F\u0440\u043E\u0444\u0438\u043B\u0435 \u0438 \u0443\u0432\u0435\u0434\u043E\u043C\u043B\u0435\u043D\u0438\u0438"),
                anonymous && h("p", { class: "muted" }, "\u041F\u043E\u0437\u0434\u0440\u0430\u0432\u043B\u0435\u043D\u0438\u0435 \u043E\u0441\u0442\u0430\u043D\u0435\u0442\u0441\u044F \u0432 \u043F\u0440\u043E\u0444\u0438\u043B\u0435. \u041D\u0435 \u043F\u043E\u0434\u043F\u0438\u0441\u044B\u0432\u0430\u0439\u0442\u0435 \u0435\u0433\u043E, \u0435\u0441\u043B\u0438 \u0445\u043E\u0442\u0438\u0442\u0435 \u0441\u043A\u0440\u044B\u0442\u044C \u0438\u043C\u044F."),
                h("button", { class: "primary", disabled: busy, onClick: send }, busy ? "Отправка…" : `Подтвердить за ${coins(gift.price)}`))),
        h("button", { class: "ghost", disabled: busy, onClick: close }, "\u0417\u0430\u043A\u0440\u044B\u0442\u044C"));
}
export const chatServices = [{ name: "Музыка", path: "/music" }, { name: "Видео", path: "/videos" }, { name: "Фотографии", path: "/photos" }, { name: "Люди рядом", path: "/nearby" }];
export function ServiceCard({ body }) {
    const mini = /(?:^|\n)Мини-приложение: ([^\r\n]{1,120})\n\/mini-apps\/([1-9]\d{0,15})$/.exec(body);
    if (mini && Number.isSafeInteger(Number(mini[2])))
        return h("div", null,
            mini.index > 0 && h("p", null,
                h(RichText, { text: body.slice(0, mini.index) })),
            h("a", { class: "chat-service-card", href: `/mini-apps/${mini[2]}` },
                "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043C\u0438\u043D\u0438-\u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u00B7 ",
                mini[1],
                " \u2192"));
    const service = chatServices.find(s => body.endsWith(`Сервис socialnet: ${s.name}\n${s.path}`));
    const prefix = service ? body.slice(0, -`Сервис socialnet: ${service.name}\n${service.path}`.length).trim() : "";
    return service ? h("div", null,
        prefix && h("p", null,
            h(RichText, { text: prefix })),
        h("a", { class: "chat-service-card", href: service.path },
            "\u25A6 ",
            service.name,
            " \u2192")) : h("p", null,
        h(RichText, { text: body }));
}

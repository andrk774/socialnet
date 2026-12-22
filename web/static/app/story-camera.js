import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { recordStory, storyCodec } from "./story-recording.js";
import { MaskPicker } from "./mask-picker.js";
import { FaceOverlay } from "./face-overlay.js";
// Recording is silent and local. The composer handles explicit publication.
// On tab hide or dialog close release tracks even if permission resolves later.
export function StoryCamera({ onShot }) {
    const [open, start] = useState(false), [ready, setReady] = useState(false);
    const [note, say] = useState(""), [icon, choose] = useState("👑");
    const video = useRef(null), canvas = useRef(null);
    const overlay = useRef(null);
    const capture = useRef(0);
    const stop = useRef(null);
    const [elapsed, tick] = useState(null);
    const codec = storyCodec();
    useEffect(() => {
        if (elapsed === null)
            return;
        const time = performance.now();
        const timer = window.setInterval(() => tick(Math.min(30, Math.floor((performance.now() - time) / 1000))), 250);
        return () => clearInterval(timer);
    }, [elapsed !== null]);
    function shutdown() {
        capture.current++;
        stop.current?.(true);
        stop.current = null;
        tick(null);
        start(false);
    }
    function record() {
        if (!canvas.current || !ready || stop.current)
            return;
        const id = ++capture.current;
        try {
            stop.current = recordStory(canvas.current, codec, (file, message) => {
                if (capture.current !== id)
                    return;
                stop.current = null;
                tick(null);
                if (!file) {
                    say(message);
                    return;
                }
                onShot(file);
                shutdown();
            });
            tick(0);
        }
        catch {
            say("Браузер не смог начать запись. Можно сделать фото.");
        }
    }
    useEffect(() => {
        if (!open)
            return;
        let live = true, frame = 0, stream;
        const el = video.current, out = canvas.current;
        const face = new FaceOverlay("/static/call-effects/face-worker.js", () => {
            if (live) {
                say("Отслеживание недоступно. Камера работает без маски.");
                choose("");
                face.set("", true, .5, .46, .28);
            }
        });
        overlay.current = face;
        face.set(icon, false, .5, .46, .28);
        function draw() {
            if (!live)
                return;
            if (el.readyState >= 2 && el.videoWidth > 0) {
                const scale = Math.min(1, 1280 / Math.max(el.videoWidth, el.videoHeight));
                const width = Math.round(el.videoWidth * scale), height = Math.round(el.videoHeight * scale);
                if (out.width !== width || out.height !== height) {
                    out.width = width;
                    out.height = height;
                }
                const ctx = out.getContext("2d");
                if (!ctx) {
                    say("Камера недоступна.");
                    start(false);
                    return;
                }
                ctx.drawImage(el, 0, 0, width, height);
                face.draw(ctx, el);
                setReady(true);
            }
            frame = requestAnimationFrame(draw);
        }
        const hide = () => { if (document.hidden)
            shutdown(); };
        window.addEventListener("pagehide", shutdown);
        document.addEventListener("visibilitychange", hide);
        void navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: "user" } }).then(async (media) => {
            if (!live) {
                media.getTracks().forEach(t => t.stop());
                return;
            }
            stream = media;
            el.srcObject = media;
            await el.play();
            draw();
        }).catch(() => { if (live) {
            say("Нет доступа к камере. Разрешите его в браузере или выберите фотографию.");
            start(false);
        } });
        return () => {
            live = false;
            capture.current++;
            stop.current?.(true);
            stop.current = null;
            window.removeEventListener("pagehide", shutdown);
            cancelAnimationFrame(frame);
            face.reset();
            overlay.current = null;
            document.removeEventListener("visibilitychange", hide);
            stream?.getTracks().forEach(t => t.stop());
            el.srcObject = null;
        };
    }, [open]);
    if (!navigator.mediaDevices?.getUserMedia)
        return null;
    return h("section", null,
        !open ? h("button", { class: "ghost", type: "button", onClick: () => { setReady(false); say(""); start(true); } }, "\u041A\u0430\u043C\u0435\u0440\u0430 \u0438 \u043C\u0430\u0441\u043A\u0438") :
            h("div", null,
                h("video", { hidden: true, ref: video, muted: true, playsInline: true }),
                h("canvas", { ref: canvas, "aria-label": "\u041C\u0430\u0441\u043A\u0430 \u0432 \u0440\u0435\u0430\u043B\u044C\u043D\u043E\u043C \u0432\u0440\u0435\u043C\u0435\u043D\u0438", style: { maxWidth: "100%", maxHeight: "42dvh" } }),
                h(MaskPicker, { mode: "camera", value: icon, select: value => {
                        choose(value);
                        say("");
                        overlay.current?.set(value, false, .5, .46, .28);
                    } }),
                h("small", null, "\u041F\u043E\u043A\u0430\u0436\u0438\u0442\u0435 \u043B\u0438\u0446\u043E \u0432 \u043A\u0430\u0434\u0440\u0435. \u041E\u0431\u0440\u0430\u0431\u043E\u0442\u043A\u0430 \u0438\u0434\u0451\u0442 \u043D\u0430 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435. \u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u043F\u043E\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u043C\u0430\u0441\u043A\u0438 \u043F\u0435\u0440\u0435\u0434 \u0441\u043D\u0438\u043C\u043A\u043E\u043C."),
                codec && h("div", { class: "story-recording" }, elapsed === null ? h(Fragment, null,
                    h("small", null, "\u0412\u0438\u0434\u0435\u043E \u0434\u043E 30 \u0441\u0435\u043A\u0443\u043D\u0434 \u0431\u0435\u0437 \u043C\u0438\u043A\u0440\u043E\u0444\u043E\u043D\u0430. \u041F\u0435\u0440\u0435\u0434 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u0435\u0439 \u043C\u043E\u0436\u043D\u043E \u043F\u043E\u0441\u043C\u043E\u0442\u0440\u0435\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C."),
                    h("button", { class: "primary", type: "button", disabled: !ready, onClick: record }, "\u0417\u0430\u043F\u0438\u0441\u0430\u0442\u044C \u0432\u0438\u0434\u0435\u043E")) :
                    h(Fragment, null,
                        h("span", { role: "timer" },
                            "\u0417\u0430\u043F\u0438\u0441\u044C \u00B7 0:",
                            String(elapsed).padStart(2, "0"),
                            " / 0:30"),
                        h("button", { class: "primary", type: "button", disabled: elapsed < 2, onClick: () => stop.current?.() }, "\u0417\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C"),
                        h("button", { class: "ghost", type: "button", onClick: () => { capture.current++; stop.current?.(true); stop.current = null; tick(null); } }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C \u0437\u0430\u043F\u0438\u0441\u044C"))),
                h("div", { class: "row" },
                    h("button", { class: "primary", type: "button", disabled: !ready || elapsed !== null, onClick: () => {
                            const id = ++capture.current;
                            canvas.current?.toBlob(blob => {
                                if (id !== capture.current)
                                    return;
                                if (!blob) {
                                    say("Не удалось сохранить снимок.");
                                    return;
                                }
                                onShot(new File([blob], "story.jpg", { type: "image/jpeg" }));
                                start(false);
                                say("");
                            }, "image/jpeg", .94);
                        } }, "\u0421\u0434\u0435\u043B\u0430\u0442\u044C \u0441\u043D\u0438\u043C\u043E\u043A"),
                    h("button", { class: "ghost", type: "button", onClick: shutdown }, "\u0412\u044B\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u043A\u0430\u043C\u0435\u0440\u0443"))),
        note && h("p", { role: "status" }, note));
}

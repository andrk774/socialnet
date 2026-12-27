import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { duration } from "./ui.js";
export function FragmentLink({ track, elapsed }) {
    const length = Math.floor(track.duration_sec);
    const [enabled, setEnabled] = useState(false);
    const [start, setStart] = useState(() => Math.min(length - 1, Math.floor(elapsed)));
    const [seconds, setSeconds] = useState(30);
    const end = Math.min(length, start + seconds);
    const url = new URL("/music", location.origin);
    url.searchParams.set("track", track.id);
    if (enabled) {
        url.searchParams.set("start", String(start));
        url.searchParams.set("end", String(end));
    }
    return h("div", { class: "deck-share" },
        h("p", null,
            track.artist,
            " \u2014 ",
            track.title),
        length > 1 && h("label", null,
            h("input", { type: "checkbox", checked: enabled, onChange: e => setEnabled(e.currentTarget.checked) }),
            " \u041F\u043E\u0434\u0435\u043B\u0438\u0442\u044C\u0441\u044F \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442\u043E\u043C"),
        enabled && h("fieldset", null,
            h("legend", null,
                duration(start),
                " \u2014 ",
                duration(end)),
            h("label", null,
                "\u041D\u0430\u0447\u0430\u043B\u043E",
                h("input", { type: "range", min: 0, max: length - 1, step: 1, value: start, onInput: e => setStart(+e.currentTarget.value) })),
            h("label", null,
                "\u0414\u043B\u0438\u0442\u0435\u043B\u044C\u043D\u043E\u0441\u0442\u044C",
                h("select", { value: seconds, onChange: e => setSeconds(+e.currentTarget.value) }, [10, 15, 30, 60, 90].map(n => h("option", { key: n, value: n },
                    n,
                    " \u0441"))))),
        h("label", null,
            "\u0421\u0441\u044B\u043B\u043A\u0430 \u043D\u0430 \u0442\u0440\u0435\u043A",
            h("input", { readOnly: true, value: url.href, onFocus: e => e.currentTarget.select() })),
        h("p", { class: "muted" }, "\u0421\u043A\u043E\u043F\u0438\u0440\u0443\u0439\u0442\u0435 \u0441\u0441\u044B\u043B\u043A\u0443. \u041F\u043E\u043B\u0443\u0447\u0430\u0442\u0435\u043B\u044E \u043D\u0443\u0436\u0435\u043D \u0434\u043E\u0441\u0442\u0443\u043F \u043A \u0442\u0440\u0435\u043A\u0443 \u0432 SocialNet."));
}
export const presets = {
    "Ровный": [0, 0, 0], "Больше баса": [4, 0, -1], "Вокал": [-2, 3, -1], "Рок": [3, -1, 3], "Лаунж": [2, 0, -2], "Электроника": [4, -1, 3], "Джаз": [2, 1, 2]
};
// A local cover never leaves this browser or replaces the uploader's artwork.
export function MotionCover({ user, track, playing, poster, children, frame = art => art }) {
    const key = "/offline/motion/" + encodeURIComponent(track), name = "sn-motion-" + user;
    const [clip, setClip] = useState({ key, src: "" }), [message, setMessage] = useState(""), [version, reload] = useState(0);
    const url = clip.key === key ? clip.src : "";
    const [motion, setMotion] = useState(() => !matchMedia("(prefers-reduced-motion: reduce)").matches);
    const video = useRef(null);
    useEffect(() => {
        let active = true, src = "";
        setClip({ key, src: "" });
        setMessage("");
        if (typeof caches !== "undefined")
            void caches.open(name).then(c => c.match(key)).then(r => r?.blob()).then(blob => {
                if (blob && active) {
                    src = URL.createObjectURL(blob);
                    setClip({ key, src });
                }
            }).catch(() => { });
        return () => { active = false; if (src)
            URL.revokeObjectURL(src); };
    }, [version, key, name]);
    useEffect(() => {
        const el = video.current;
        if (!el || !url)
            return;
        if (playing && motion) {
            el.muted = true;
            void el.play().catch(() => { });
        }
        else
            el.pause();
    }, [url, playing, motion]);
    async function change(file) {
        setMessage("");
        if (file && (!["video/mp4", "video/webm"].includes(file.type) || file.size > 15 * 1024 * 1024)) {
            setMessage("Выберите MP4 или WebM до 15 МБ.");
            return;
        }
        try {
            const cache = await caches.open(name);
            if (file)
                await cache.put(key, new Response(file, { headers: { "Content-Type": file.type } }));
            else
                await cache.delete(key);
            reload(n => n + 1);
        }
        catch {
            setMessage("Не удалось сохранить обложку в этом браузере.");
        }
    }
    return h("div", { style: "display:contents" },
        frame(url ? h("div", { class: "deck-large-cover" },
            h("video", { ref: video, src: url, poster: poster, loop: true, muted: true, playsInline: true, "aria-label": "\u0412\u0438\u0434\u0435\u043E\u043E\u0431\u043B\u043E\u0436\u043A\u0430", style: "width:100%;height:100%;object-fit:cover", onError: () => setMessage("Не удалось воспроизвести видеообложку.") })) : children),
        h("details", null,
            h("summary", null, "\u0412\u0438\u0434\u0435\u043E\u043E\u0431\u043B\u043E\u0436\u043A\u0430 \u043D\u0430 \u044D\u0442\u043E\u043C \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435"),
            h("label", null,
                "MP4 \u0438\u043B\u0438 WebM \u0434\u043E 15 \u041C\u0411 \u00B7 \u0442\u043E\u043B\u044C\u043A\u043E \u0434\u043B\u044F \u044D\u0442\u043E\u0433\u043E \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430 \u0432 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435",
                h("input", { type: "file", accept: "video/mp4,video/webm", onChange: e => { const f = e.currentTarget.files?.[0]; if (f)
                        void change(f); } })),
            url && h("button", { class: "ghost", onClick: () => setMotion(!motion) }, motion ? "Остановить анимацию" : "Включить анимацию"),
            url && h("button", { class: "ghost", onClick: () => void change(null) }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0432\u0438\u0434\u0435\u043E\u043E\u0431\u043B\u043E\u0436\u043A\u0443"),
            message && h("p", { role: "status" }, message)));
}

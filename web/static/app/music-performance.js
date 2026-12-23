import { h } from "../vendor/preact/index.js";
import { useEffect, useState, useRef } from "../vendor/preact/hooks.js";
export function lyricWord(line, ratio) {
    const words = line.trim().split(/\s+/);
    return words.map((word, i) => h("span", { key: i, style: { color: i === Math.min(words.length - 1, Math.floor(Math.max(0, ratio) * words.length)) ? "#fff079" : "#7af1cd" } },
        word,
        " "));
}
export function Performance({ en }) {
    const [state, set] = useState("idle"), [url, preview] = useState("");
    const recorder = useRef(null), alive = useRef(true);
    useEffect(() => {
        alive.current = true;
        return () => { alive.current = false; recorder.current?.stream.getTracks().forEach(t => t.stop()); };
    }, []);
    useEffect(() => () => { if (url)
        URL.revokeObjectURL(url); }, [url]);
    async function record() {
        if (state === "recording") {
            recorder.current?.stop();
            set("waiting");
            return;
        }
        set("waiting");
        let stream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const audio = stream;
            const stop = () => audio.getTracks().forEach(t => t.stop());
            if (!alive.current) {
                stop();
                return;
            }
            const r = recorder.current = new MediaRecorder(stream), parts = [];
            const timeout = setTimeout(() => { if (r.state === "recording")
                r.stop(); }, 600000);
            r.ondataavailable = e => parts.push(e.data);
            r.onstop = () => {
                clearTimeout(timeout);
                stop();
                if (!alive.current)
                    return;
                const take = new Blob(parts, { type: r.mimeType });
                if (!take.size) {
                    set("error");
                    return;
                }
                preview(URL.createObjectURL(take));
                set("idle");
            };
            r.start();
            set("recording");
        }
        catch {
            stream?.getTracks().forEach(t => t.stop());
            if (alive.current)
                set("error");
        }
    }
    return h("div", null,
        h("small", null, en ? "Estimated word timing · local microphone only, 10 min" : "Подсветка по длительности строки · только микрофон, до 10 минут, без отправки"),
        h("p", null,
            h("button", { type: "button", disabled: state === "waiting", onClick: record }, state === "recording" ? (en ? "Stop" : "Остановить запись") : (en ? "Record" : "Записать исполнение"))),
        state === "error" && h("p", { role: "alert" }, en ? "Recording unavailable" : "Запись недоступна. Проверьте микрофон"),
        url && h("div", null,
            h("audio", { controls: true, src: url }),
            h("a", { href: url, download: "Karaoke." + (recorder.current?.mimeType.includes("mp4") ? "m4a" : recorder.current?.mimeType.includes("ogg") ? "ogg" : "webm") }, en ? "Save" : "Скачать запись"),
            h("button", { type: "button", onClick: () => preview("") }, en ? "Remove" : "Удалить запись")));
}

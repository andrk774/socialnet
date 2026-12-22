import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, upload } from "./api.js";
export function RecordingPreview({ file }) {
    const [url, show] = useState("");
    useEffect(() => {
        const local = URL.createObjectURL(file);
        show(local);
        return () => URL.revokeObjectURL(local);
    }, [file]);
    return h("div", { class: "story-recording" },
        url && h("video", { controls: true, playsInline: true, muted: true, src: url, "aria-label": "\u041F\u0440\u0435\u0434\u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440 \u0432\u0438\u0434\u0435\u043E\u0438\u0441\u0442\u043E\u0440\u0438\u0438" }),
        h("a", { href: url || undefined, download: file.name }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u0432\u0438\u0434\u0435\u043E \u043D\u0430 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u043E"),
        h("small", null, "\u0417\u0430\u043F\u0438\u0441\u044C \u0431\u0435\u0437 \u0437\u0432\u0443\u043A\u0430. \u0414\u043E\u0441\u0442\u0443\u043F \u043A \u0438\u0441\u0442\u043E\u0440\u0438\u0438 \u0437\u0430\u0432\u0438\u0441\u0438\u0442 \u043E\u0442 \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043A \u043F\u0440\u043E\u0444\u0438\u043B\u044F \u0438 \u0438\u0441\u0442\u043E\u0440\u0438\u0439."));
}
export async function prepareRecording(file, pending, keep, signal) {
    const media = pending ? await get("/videos/" + pending, signal) :
        await upload("/stories/video", file, { title: "Видеоистория", auto_captions: "false" }, signal);
    if (!media?.id || !media?.status)
        throw Error("Сервер не поддерживает видеоистории.");
    keep(media.id);
    let state = media.status;
    for (let n = 0; n < 40 && state === "processing"; n++) {
        await new Promise((resolve, reject) => {
            signal.throwIfAborted();
            const abort = () => { clearTimeout(id); reject(signal.reason); };
            const id = window.setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, n < 5 ? 1000 : 2500);
            signal.addEventListener("abort", abort, { once: true });
        });
        state = (await get("/videos/" + media.id, signal)).status;
    }
    if (state === "processing")
        throw Error("Обработка продолжается. Повторите публикацию позже, видео уже загружено.");
    if (state !== "ready") {
        keep("");
        throw Error("Ошибка обработки. Сохраните запись или снимите видео заново.");
    }
    return media.id;
}

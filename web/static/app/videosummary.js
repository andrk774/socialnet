import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useMemo, useRef, useState } from "../vendor/preact/hooks.js";
export { VideoTranscript } from "./videotranscript.js";
import { api, ApiError } from "./api.js";
import { ErrorLine } from "./ui.js";
import { transcript, VideoSheet } from "./videopanel.js";
function clock(seconds) {
    return Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2, "0");
}
function excerpt(text) {
    const chars = Array.from(text.trim());
    return chars.length > 265 ? chars.slice(0, 264).join("") + "…" : chars.join("");
}
// Immediate preview of what the viewer has already received. No inference,
// provider request or charge on opening the panel or on caption refresh.
function moments(captions) {
    const seen = new Set();
    const cues = transcript(captions).filter(cue => {
        const key = cue.text.toLowerCase().replace(/\s+/g, " ").trim();
        if (seen.has(key) || !/\p{L}/u.test(key) ||
            /^[[(♪♫ ]*(музыка|тишина|аплодисменты|смех|неразборчиво|music|applause|silence|blank_audio|laughter)[\])♪♫ .!]*$/u.test(key))
            return false;
        seen.add(key);
        return true;
    });
    if (cues.length <= 3)
        return cues;
    return [0, 1, 2].map(part => {
        const group = cues.slice(Math.floor(part * cues.length / 3), Math.floor((part + 1) * cues.length / 3));
        return group.reduce((best, c) => Math.min(c.text.length, 180) > Math.min(best.text.length, 180) ? c : best);
    });
}
export function VideoSummary({ id, captions = "", description = "", title = "", status = "", open, close, seek }) {
    const [localOpen, setLocalOpen] = useState(false);
    const [result, setResult] = useState(null);
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const active = useRef(null);
    const visible = open ?? localOpen;
    const waiting = !captions && (status === "processing" || status === "queued");
    const preview = useMemo(() => visible && !result ? moments(captions) : [], [visible, captions, result]);
    useEffect(() => {
        setResult(null);
        setError(null);
        setBusy(false);
        return () => { active.current?.abort(); active.current = null; };
    }, [id, captions, description, title]);
    const dismiss = close ?? (() => setLocalOpen(false));
    async function summarize() {
        if (active.current || waiting)
            return;
        const controller = new AbortController();
        active.current = controller;
        setBusy(true);
        setError(null);
        const timer = window.setTimeout(() => controller.abort(), 165000);
        try {
            const reply = await api("POST", "/videos/" + id + "/summary", { include_media: true }, true, controller.signal);
            if (controller !== active.current)
                return;
            if (!reply?.text?.trim() || /недостаточно (информации|данных)|текст носит риторический характер|^нет_данных$/i.test(reply.text)) {
                setError("ИИ не выделил новых деталей. Показаны доступные материалы.");
                return;
            }
            setResult(reply);
        }
        catch (e) {
            if (controller === active.current)
                setError(e instanceof ApiError ? e : "Ответ не получен. Повторите попытку позже.");
        }
        finally {
            clearTimeout(timer);
            if (controller === active.current) {
                active.current = null;
                setBusy(false);
            }
        }
    }
    if (!visible)
        return open === undefined ? h("button", { type: "button", class: "ghost", onClick: () => setLocalOpen(true) }, "\u041F\u0435\u0440\u0435\u0441\u043A\u0430\u0437") : null;
    return h(VideoSheet, { title: "\u041A\u0440\u0430\u0442\u043A\u0438\u0439 \u043F\u0435\u0440\u0435\u0441\u043A\u0430\u0437", close: dismiss }, result ? h(Fragment, null,
        result.mode === "extract" && h("strong", null, "\u0412\u044B\u0434\u0435\u0440\u0436\u043A\u0438 \u0438\u0437 \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u043E\u0432"),
        result.mode === "metadata" && h("strong", null, "\u041E \u0432\u0438\u0434\u0435\u043E"),
        h("div", { class: "sn-summary-result", role: "status" }, result.text),
        result.mode !== "extract" && result.sources?.length ? h("p", { class: "sn-caption-hint" }, result.sources.join(" · ")) : null,
        result.mode !== "metadata" && h("p", { class: "sn-caption-hint" }, "\u0421\u0432\u0435\u0440\u044F\u0439\u0442\u0435 \u0432\u0430\u0436\u043D\u044B\u0435 \u0434\u0435\u0442\u0430\u043B\u0438 \u0441 \u0432\u0438\u0434\u0435\u043E. \u0412 \u0440\u0430\u0441\u043F\u043E\u0437\u043D\u0430\u0432\u0430\u043D\u0438\u0438 \u0438 \u043F\u0435\u0440\u0435\u0441\u043A\u0430\u0437\u0435 \u0432\u043E\u0437\u043C\u043E\u0436\u043D\u044B \u043E\u0448\u0438\u0431\u043A\u0438.")) : h(Fragment, null,
        preview.length > 0 && h(Fragment, null,
            h("strong", null, "\u0424\u0440\u0430\u0433\u043C\u0435\u043D\u0442\u044B \u0440\u0435\u0447\u0438"),
            h("div", { class: "sn-transcript" }, preview.map(c => h("button", { key: c.from, type: "button", class: "sn-line", disabled: !seek, onClick: () => { dismiss(); seek?.(c.from); } },
                h("time", null, clock(c.from)),
                h("span", null, excerpt(c.text)))))),
        preview.length < 2 && description.trim() && h(Fragment, null,
            h("strong", null, "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435 \u0430\u0432\u0442\u043E\u0440\u0430"),
            h("div", { class: "sn-summary-result" }, excerpt(description))),
        !preview.length && !description.trim() && h("div", { class: "sn-summary-result" }, title || "Видео без описания"),
        waiting ? h("p", { class: "sn-caption-hint", role: "status" }, "\u0418\u0434\u0451\u0442 \u0440\u0430\u0441\u043F\u043E\u0437\u043D\u0430\u0432\u0430\u043D\u0438\u0435 \u0440\u0435\u0447\u0438. \u0424\u0440\u0430\u0433\u043C\u0435\u043D\u0442\u044B \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u0437\u0434\u0435\u0441\u044C \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438.") : h(Fragment, null,
            h("p", { class: "sn-caption-hint" }, "\u0415\u0441\u043B\u0438 \u0441\u0443\u0431\u0442\u0438\u0442\u0440\u043E\u0432 \u043C\u0430\u043B\u043E, SocialNet \u043F\u0440\u043E\u0432\u0435\u0440\u0438\u0442 \u043D\u0430\u0434\u043F\u0438\u0441\u0438 \u043D\u0430 \u043A\u0430\u0434\u0440\u0430\u0445 \u0438 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u0443\u044E \u0440\u0435\u0447\u044C. \u0418\u0418 \u043F\u043E\u043B\u0443\u0447\u0438\u0442 \u0442\u043E\u043B\u044C\u043A\u043E \u0442\u0435\u043A\u0441\u0442, \u0432\u043A\u043B\u044E\u0447\u0430\u044F \u043E\u043F\u0438\u0441\u0430\u043D\u0438\u0435. \u0417\u0430\u043F\u0440\u043E\u0441 \u0443\u0447\u0438\u0442\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u0432 \u043B\u0438\u043C\u0438\u0442\u0435 \u0418\u0418."),
            h("button", { type: "button", class: "sn-primary", disabled: busy, onClick: summarize }, busy ? "Готовим пересказ…" : "Создать пересказ")),
        typeof error === "string" ? h("p", { role: "status", class: "sn-caption-hint" }, error) : h(ErrorLine, { error: error })));
}

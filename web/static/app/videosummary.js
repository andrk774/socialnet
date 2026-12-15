import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { post } from "./api.js";
import { ErrorLine } from "./ui.js";
import { VideoSheet } from "./videopanel.js";
export function VideoSummary({ id, captions, open, close, unavailable }) {
    const [busy, setBusy] = useState(false), [text, setText] = useState("");
    const [error, setError] = useState(null);
    const serial = useRef(0);
    useEffect(() => {
        setText("");
        setError(null);
        setBusy(false);
        return () => { serial.current++; };
    }, [id, captions]);
    async function summarize() {
        if (busy || unavailable)
            return;
        const current = ++serial.current;
        setBusy(true);
        setError(null);
        try {
            const result = await post(`/videos/${id}/summary`, {});
            if (current === serial.current)
                setText(result.text);
        }
        catch (e) {
            if (current === serial.current)
                setError(e);
        }
        finally {
            if (current === serial.current)
                setBusy(false);
        }
    }
    if (!open)
        return null;
    return h(VideoSheet, { title: "\u041A\u0440\u0430\u0442\u043A\u0438\u0439 \u043F\u0435\u0440\u0435\u0441\u043A\u0430\u0437", close: close }, unavailable ? h("p", { class: "sn-caption-hint" },
        unavailable,
        " \u0414\u043B\u044F \u043F\u0435\u0440\u0435\u0441\u043A\u0430\u0437\u0430 \u043D\u0443\u0436\u0435\u043D \u0442\u0435\u043A\u0441\u0442 \u0440\u0435\u0447\u0438.") : text ?
        h(Fragment, null,
            h("div", { class: "sn-summary-result", role: "status" }, text),
            h("p", { class: "sn-caption-hint" }, "\u0412 \u043F\u0435\u0440\u0435\u0441\u043A\u0430\u0437\u0435 \u043C\u043E\u0433\u0443\u0442 \u0431\u044B\u0442\u044C \u043E\u0448\u0438\u0431\u043A\u0438. \u0421\u0432\u0435\u0440\u044F\u0439\u0442\u0435 \u0432\u0430\u0436\u043D\u044B\u0435 \u0434\u0435\u0442\u0430\u043B\u0438 \u0441 \u0432\u0438\u0434\u0435\u043E.")) :
        h(Fragment, null,
            h("p", { class: "sn-caption-hint" }, "\u0418\u0418 \u0432\u044B\u0434\u0435\u043B\u0438\u0442 \u0433\u043B\u0430\u0432\u043D\u043E\u0435 \u0438\u0437 \u0440\u0435\u0447\u0438. \u041F\u0440\u0438 \u0441\u043E\u0437\u0434\u0430\u043D\u0438\u0438 \u043F\u0435\u0440\u0435\u0441\u043A\u0430\u0437\u0430 \u0442\u0435\u043A\u0441\u0442 \u0441\u0443\u0431\u0442\u0438\u0442\u0440\u043E\u0432 \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u0441\u044F \u0418\u0418-\u043F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440\u0443 SocialNet. \u0411\u0443\u0434\u0435\u0442 \u0438\u0441\u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u043D\u0430 \u043A\u0432\u043E\u0442\u0430 \u0418\u0418."),
            h("button", { type: "button", class: "sn-primary", disabled: busy, onClick: summarize }, busy ? "Готовим пересказ…" : "Создать пересказ"),
            h(ErrorLine, { error: error })));
}

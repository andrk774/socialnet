import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { post } from "./api.js";
import { ErrorLine } from "./ui.js";
export function VideoSummary({ id }) {
    const [busy, setBusy] = useState(false), [text, setText] = useState("");
    const [error, setError] = useState(null);
    const active = useRef(true);
    useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
    async function summarize() { if (busy)
        return; setBusy(true); setError(null); try {
        const result = await post(`/videos/${id}/summary`, {});
        if (active.current)
            setText(result.text);
    }
    catch (e) {
        if (active.current)
            setError(e);
    }
    finally {
        if (active.current)
            setBusy(false);
    } }
    return h("section", { class: "video-summary" },
        h("button", { type: "button", class: "ghost", disabled: busy, onClick: summarize }, busy ? "Готовим пересказ…" : "AI-пересказ"),
        h("p", { class: "muted" }, "\u041F\u043E \u0441\u0443\u0431\u0442\u0438\u0442\u0440\u0430\u043C \u0432\u0438\u0434\u0435\u043E. \u041F\u0440\u0438 \u043D\u0430\u0436\u0430\u0442\u0438\u0438 \u0442\u0435\u043A\u0441\u0442 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u044F\u0435\u0442\u0441\u044F \u043D\u0430\u0441\u0442\u0440\u043E\u0435\u043D\u043D\u043E\u043C\u0443 AI-\u043F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440\u0443; \u0434\u0435\u0442\u0430\u043B\u0438 \u0431\u0435\u0437 \u0440\u0435\u0447\u0438 \u043D\u0435 \u0430\u043D\u0430\u043B\u0438\u0437\u0438\u0440\u0443\u044E\u0442\u0441\u044F."),
        h(ErrorLine, { error: error }),
        text && h("div", { role: "status", style: "white-space:pre-wrap" },
            h("h3", null, "\u041A\u0440\u0430\u0442\u043A\u0438\u0439 \u043F\u0435\u0440\u0435\u0441\u043A\u0430\u0437"),
            text,
            h("p", { class: "muted" }, "AI \u043C\u043E\u0436\u0435\u0442 \u043E\u0448\u0438\u0431\u0430\u0442\u044C\u0441\u044F \u2014 \u0441\u0432\u0435\u0440\u044F\u0439\u0442\u0435 \u0432\u0430\u0436\u043D\u044B\u0435 \u0434\u0435\u0442\u0430\u043B\u0438 \u0441 \u0432\u0438\u0434\u0435\u043E.")));
}

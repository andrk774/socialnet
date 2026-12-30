import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { waveModule } from "./creator-modules.js";
export function ClipWave(props) {
    const root = useRef(null), current = useRef(props);
    current.current = props;
    const [enabled, enable] = useState(false), [failed, fail] = useState(false);
    const [wave, setWave] = useState(null);
    useEffect(() => {
        const host = root.current;
        if (!enabled || !host)
            return;
        const controller = new AbortController(), { signal } = controller;
        const choose = (offset, length) => {
            const p = current.current;
            const from = Math.max(0, Math.min(offset, p.duration - .1));
            const span = Math.min(p.limit, length, p.duration - from);
            if (!signal.aborted && span >= .099)
                p.change(Math.round(from * 10) / 10, Math.floor((span + .0001) * 10) / 10);
        };
        waveModule().then(mod => mod.waveform(host, props.url, signal, choose))
            .then(next => { if (!signal.aborted)
            setWave(next); })
            .catch(() => { if (!signal.aborted)
            fail(true); });
        return () => controller.abort();
    }, [enabled, props.url]);
    useEffect(() => { wave?.sync(props.offset, props.length, props.limit); }, [wave, props.offset, props.length, props.limit]);
    if (props.duration > 600)
        return h("small", { class: "muted" }, "\u0414\u043B\u044F \u0442\u0440\u0435\u043A\u0430 \u0434\u043B\u0438\u043D\u043D\u0435\u0435 10 \u043C\u0438\u043D\u0443\u0442 \u0443\u043A\u0430\u0436\u0438\u0442\u0435 \u0432\u0440\u0435\u043C\u044F \u0432 \u0441\u0435\u043A\u0443\u043D\u0434\u0430\u0445.");
    if (failed)
        return h("small", { role: "status" }, "\u0412\u043E\u043B\u043D\u0443 \u043D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u0433\u0440\u0443\u0437\u0438\u0442\u044C. \u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442 \u0432 \u043F\u043E\u043B\u044F\u0445 \u0432\u0440\u0435\u043C\u0435\u043D\u0438.");
    if (!enabled)
        return h("button", { type: "button", class: "ghost", onClick: () => enable(true) }, "\u0412\u044B\u0431\u0440\u0430\u0442\u044C \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442 \u043D\u0430 \u0432\u043E\u043B\u043D\u0435 \u0442\u0440\u0435\u043A\u0430");
    return h("div", { class: "clip-wave", role: "group", "aria-label": "\u0424\u0440\u0430\u0433\u043C\u0435\u043D\u0442 \u0442\u0440\u0435\u043A\u0430" },
        h("div", { ref: root, class: "clip-wave-track" }),
        h("small", { role: "status" }, wave ?
            `Трек с ${props.offset.toFixed(1)} с · ${Math.max(0, props.length).toFixed(1)} с. Перетащите выделение или потяните за края.`
            : "Загружаем волну трека…"));
}

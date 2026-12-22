import { LearnMedia } from "./learn-media.js";
import { localCaptions } from "./localcaptions.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
const sources = [["en", "Английский"], ["de", "Немецкий"], ["fr", "Французский"], ["es", "Испанский"], ["it", "Итальянский"], ["zh", "Китайский"], ["ja", "Японский"], ["tr", "Турецкий"]];
export function VideoTranscript({ cues, duration, seek }) {
    const translator = globalThis.Translator;
    const [pack, setPack] = useState(false);
    useEffect(() => {
        if (!("Worker" in window) || !("WebAssembly" in window))
            return;
        const ctl = new AbortController();
        void fetch("/static/language/available.json", { signal: ctl.signal, credentials: "omit" })
            .then(r => r.ok ? r.json() : null).then(v => { if (!ctl.signal.aborted)
            setPack(v?.en_ru === true); }).catch(() => { });
        return () => ctl.abort();
    }, []);
    const [offline, chooseOffline] = useState(false);
    const [source, setSource] = useState("en");
    const usePack = pack && source === "en" && (offline || !translator);
    const [result, setResult] = useState();
    const [error, setError] = useState("");
    const [count, setCount] = useState(null);
    const running = useRef(null);
    const translated = result?.cues === cues ? result.lines : null;
    function cancel() {
        running.current?.abort();
        running.current = null;
        setCount(null);
    }
    useEffect(() => {
        setResult(undefined);
        setCount(null);
        setError("");
        return () => { running.current?.abort(); running.current = null; };
    }, [cues]);
    async function translate() {
        if ((!usePack && !translator) || running.current)
            return;
        const controller = new AbortController();
        const { signal } = controller;
        running.current = controller;
        setError("");
        setCount(0);
        let engine;
        try {
            engine = usePack ? localCaptions(signal) : await translator.create({ sourceLanguage: source, targetLanguage: "ru", signal });
            const lines = [];
            const cache = new Map();
            for (const cue of cues) {
                if (signal.aborted)
                    return;
                const text = cache.get(cue.text) ?? await engine.translate(cue.text);
                if (signal.aborted)
                    return;
                if (!text.trim())
                    throw Error();
                cache.set(cue.text, text);
                lines.push(text);
                if (lines.length % 10 === 0)
                    setCount(lines.length);
            }
            if (!signal.aborted)
                setResult({ cues, lines });
        }
        catch {
            if (!signal.aborted)
                setError("Не удалось перевести. Проверьте язык и доступность языковой модели в браузере.");
        }
        finally {
            if (!signal.aborted)
                cancel();
            engine?.destroy();
        }
    }
    return h(Fragment, null,
        (translator || pack) && h("div", { class: "sn-local-translate" },
            translated ? h("button", { type: "button", class: "sn-soft", onClick: () => setResult(undefined) }, "\u041F\u043E\u043A\u0430\u0437\u0430\u0442\u044C \u043E\u0440\u0438\u0433\u0438\u043D\u0430\u043B") :
                count !== null ? h(Fragment, null,
                    h("span", { role: "status" },
                        "\u041F\u0435\u0440\u0435\u0432\u043E\u0434 \u00B7 ",
                        count,
                        " \u0438\u0437 ",
                        cues.length),
                    h("button", { type: "button", class: "sn-soft", onClick: cancel }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C")) :
                    h(Fragment, null,
                        h("select", { "aria-label": "\u042F\u0437\u044B\u043A \u0441\u0443\u0431\u0442\u0438\u0442\u0440\u043E\u0432", value: source, onChange: e => setSource(e.currentTarget.value) }, sources.filter(([id]) => !!translator || id === "en").map(([id, label]) => h("option", { key: id, value: id }, label))),
                        translator && pack && source === "en" && h("label", null,
                            h("input", { type: "checkbox", checked: offline, onChange: e => chooseOffline(e.currentTarget.checked) }),
                            " \u041C\u043E\u0434\u0435\u043B\u044C SocialNet"),
                        h("button", { type: "button", class: "sn-soft", onClick: translate }, "\u041F\u0435\u0440\u0435\u0432\u0435\u0441\u0442\u0438 \u043D\u0430 \u0440\u0443\u0441\u0441\u043A\u0438\u0439"),
                        h("small", null, usePack ? "При первом запуске загрузится около 130 МБ. Перевод выполняется на устройстве." : "Перевод на устройстве. Браузер может загрузить языковую модель.")),
            error && h("small", { role: "status" }, error)),
        h(LearnMedia, { source: "\u0432\u0438\u0434\u0435\u043E", lines: cues, seek: seek }),
        h("div", { class: "sn-transcript" }, cues.map((c, i) => h("button", { key: i, type: "button", class: "sn-line", disabled: !seek, onClick: () => seek?.(c.from) },
            h("time", null, duration(Math.floor(c.from))),
            h("span", null, translated?.[i] || c.text)))));
}

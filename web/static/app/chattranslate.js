import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
const engines = globalThis;
const languages = [["en", "Английский"], ["uk", "Украинский"], ["de", "Немецкий"], ["es", "Испанский"], ["fr", "Французский"], ["it", "Итальянский"], ["pt", "Португальский"], ["zh", "Китайский"], ["tr", "Турецкий"]];
export function useChatTranslator() {
    const [pair, setPair] = useState(), [source, setSource] = useState("en");
    const [busy, setBusy] = useState(false), [error, setError] = useState(false);
    const live = useRef(true);
    useEffect(() => () => { live.current = false; }, []);
    useEffect(() => () => { pair?.translator.destroy(); pair?.detector.destroy(); }, [pair]);
    async function start() {
        if (!engines.Translator || !engines.LanguageDetector || busy)
            return;
        setBusy(true);
        setError(false);
        const [t, d] = await Promise.allSettled([
            engines.Translator.create({ sourceLanguage: source, targetLanguage: "ru" }),
            engines.LanguageDetector.create()
        ]);
        if (live.current && t.status === "fulfilled" && d.status === "fulfilled") {
            setPair({ source, translator: t.value, detector: d.value });
        }
        else {
            if (t.status === "fulfilled")
                t.value.destroy();
            if (d.status === "fulfilled")
                d.value.destroy();
            if (live.current)
                setError(true);
        }
        if (live.current)
            setBusy(false);
    }
    const panel = h("section", { class: "chat-settings-card" },
        h("h3", null, "\u0410\u0432\u0442\u043E\u043F\u0435\u0440\u0435\u0432\u043E\u0434 \u043D\u0430 \u0440\u0443\u0441\u0441\u043A\u0438\u0439"),
        !engines.Translator || !engines.LanguageDetector ? h("p", null, "\u042D\u0442\u043E\u0442 \u0431\u0440\u0430\u0443\u0437\u0435\u0440 \u043D\u0435 \u043F\u043E\u0434\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u0435\u0442 \u043F\u0435\u0440\u0435\u0432\u043E\u0434 \u043D\u0430 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435. \u041F\u043E\u043F\u0440\u043E\u0431\u0443\u0439\u0442\u0435 \u0430\u043A\u0442\u0443\u0430\u043B\u044C\u043D\u0443\u044E \u0432\u0435\u0440\u0441\u0438\u044E Chrome \u0434\u043B\u044F \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0430.") : h("div", null,
            h("p", null, "\u0411\u0440\u0430\u0443\u0437\u0435\u0440 \u043E\u043F\u0440\u0435\u0434\u0435\u043B\u044F\u0435\u0442 \u044F\u0437\u044B\u043A \u0432\u0445\u043E\u0434\u044F\u0449\u0438\u0445 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0439 \u0438 \u043F\u0435\u0440\u0435\u0432\u043E\u0434\u0438\u0442 \u0438\u0445 \u043D\u0430 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435, \u043F\u043E\u043A\u0430 \u0447\u0430\u0442 \u043E\u0442\u043A\u0440\u044B\u0442. \u041F\u0440\u0438 \u043F\u0435\u0440\u0432\u043E\u043C \u0432\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0438 \u043C\u043E\u0436\u0435\u0442 \u043F\u043E\u043D\u0430\u0434\u043E\u0431\u0438\u0442\u044C\u0441\u044F \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0430 \u044F\u0437\u044B\u043A\u043E\u0432\u043E\u0439 \u043C\u043E\u0434\u0435\u043B\u0438."),
            h("label", null,
                "\u042F\u0437\u044B\u043A \u043E\u0440\u0438\u0433\u0438\u043D\u0430\u043B\u0430",
                h("select", { disabled: busy || !!pair, value: source, onChange: e => setSource(e.currentTarget.value) }, languages.map(([code, title]) => h("option", { key: code, value: code }, title)))),
            error && h("p", { role: "alert" }, "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u044C \u043F\u0435\u0440\u0435\u0432\u043E\u0434 \u0434\u043B\u044F \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u043E\u0439 \u043F\u0430\u0440\u044B \u044F\u0437\u044B\u043A\u043E\u0432."),
            h("button", { type: "button", disabled: busy, onClick: () => pair ? setPair(undefined) : void start() }, busy ? "Подготовка…" : pair ? "Выключить перевод" : "Включить перевод")));
    return { pair, panel };
}
export function Translation({ body, pair }) {
    const [text, setText] = useState("");
    useEffect(() => {
        let live = true;
        setText("");
        void pair.detector.detect(body).then(async ([first]) => {
            if (!live || !first || first.confidence < 0.55 || first.detectedLanguage.split("-")[0] !== pair.source)
                return;
            const translated = await pair.translator.translate(body);
            if (live)
                setText(translated);
        }).catch(() => { if (live)
            setText("Перевод временно недоступен."); });
        return () => { live = false; };
    }, [body, pair]);
    return text ? h("div", { class: "chat-translation" },
        h("small", null, "\u041F\u0435\u0440\u0435\u0432\u043E\u0434 \u043D\u0430 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435"),
        h("p", null, text)) : null;
}

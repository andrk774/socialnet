import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, api, get, put } from "./api.js";
import { on } from "./realtime.js";
import { ErrorLine } from "./ui.js";
import { useLocale } from "./i18n.js";
const engines = globalThis;
const languages = [["ru", "Русский"], ["en", "Английский"], ["uk", "Украинский"], ["de", "Немецкий"], ["es", "Испанский"], ["fr", "Французский"], ["it", "Итальянский"], ["pt", "Португальский"], ["zh", "Китайский"], ["tr", "Турецкий"]];
function GatewaySettings({ id, active, disabled, start, stop }) {
    const path = `/conversations/${id}/translation`;
    const [data, setData] = useState(), [error, setError] = useState(), [busy, setBusy] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        void get(path, controller.signal).then(setData).catch(e => { if (!controller.signal.aborted)
            setError(e); });
        return () => controller.abort();
    }, [path]);
    async function toggle() {
        if (!data || busy)
            return;
        setBusy(true);
        setError(null);
        const consent = !data.consent;
        try {
            await put(path, { consent });
            setData({ ...data, consent });
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    if (!data?.available && !data?.consent && !active && !error)
        return null;
    return h("section", { class: "chat-settings-card" },
        h("h3", null, "Mango AI"),
        h(ErrorLine, { error: error }),
        (data?.available || active) && h("div", null,
            h("p", null, "\u041F\u043E\u043A\u0430 \u0447\u0430\u0442 \u043E\u0442\u043A\u0440\u044B\u0442, Mango AI \u0438 \u0435\u0433\u043E \u043F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440 \u0431\u0443\u0434\u0443\u0442 \u043F\u043E\u043B\u0443\u0447\u0430\u0442\u044C \u0442\u0435\u043A\u0441\u0442 \u043D\u043E\u0432\u044B\u0445 \u0432\u0445\u043E\u0434\u044F\u0449\u0438\u0445 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0439 \u0441 \u0440\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u0438\u044F \u0430\u0432\u0442\u043E\u0440\u043E\u0432. \u042F\u0437\u044B\u043A \u043E\u043F\u0440\u0435\u0434\u0435\u043B\u044F\u0435\u0442\u0441\u044F \u0430\u0432\u0442\u043E\u043C\u0430\u0442\u0438\u0447\u0435\u0441\u043A\u0438. \u0418\u0441\u0442\u043E\u0440\u0438\u044F, \u0432\u043B\u043E\u0436\u0435\u043D\u0438\u044F \u0438 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0441\u043E \u0441\u0441\u044B\u043B\u043A\u0430\u043C\u0438 \u0438\u0441\u043A\u043B\u044E\u0447\u0435\u043D\u044B."),
            h("p", { class: "muted" }, "\u041A\u0430\u0436\u0434\u044B\u0439 \u043F\u0435\u0440\u0435\u0432\u043E\u0434 \u0440\u0430\u0441\u0445\u043E\u0434\u0443\u0435\u0442 \u043E\u0434\u0438\u043D \u0438\u0437 30 \u0442\u0435\u043A\u0441\u0442\u043E\u0432\u044B\u0445 \u0437\u0430\u043F\u0440\u043E\u0441\u043E\u0432 \u0432 \u0441\u0443\u0442\u043A\u0438. \u041F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440 \u043C\u043E\u0436\u0435\u0442 \u0432\u0437\u0438\u043C\u0430\u0442\u044C \u043F\u043B\u0430\u0442\u0443."),
            h("button", { type: "button", class: "primary", disabled: disabled, onClick: active ? stop : start }, active ? "Остановить перевод" : "Разрешить и включить автоперевод")),
        data && h("div", null,
            h("h4", null, "\u041C\u043E\u0438 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0432 \u044D\u0442\u043E\u0439 \u0431\u0435\u0441\u0435\u0434\u0435"),
            h("p", null, "\u0423\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0438 \u0441\u043C\u043E\u0433\u0443\u0442 \u043F\u0435\u0440\u0435\u0434\u0430\u0432\u0430\u0442\u044C \u0442\u0435\u043A\u0441\u0442 \u0432\u0430\u0448\u0438\u0445 \u043D\u043E\u0432\u044B\u0445 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0439 \u0432 Mango AI \u0438 \u0435\u0433\u043E \u043F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440\u0443 \u0434\u043B\u044F \u043F\u0435\u0440\u0435\u0432\u043E\u0434\u0430. \u0420\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u0438\u0435 \u0434\u0435\u0439\u0441\u0442\u0432\u0443\u0435\u0442 \u0434\u043E \u043E\u0442\u0437\u044B\u0432\u0430. \u0423\u0436\u0435 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435 \u043E\u0442\u043E\u0437\u0432\u0430\u0442\u044C \u043D\u0435\u043B\u044C\u0437\u044F."),
            h("button", { type: "button", disabled: busy, "aria-pressed": data.consent, onClick: () => void toggle() }, data.consent ? "Запретить перевод моих сообщений" : "Разрешить перевод моих сообщений")));
}
export function useChatTranslator(id, self, disabled) {
    const locale = useLocale();
    const [pair, setPair] = useState(), [source, setSource] = useState(locale === "ru" ? "en" : "ru");
    const [target, setTarget] = useState(locale), [gateway, setGateway] = useState(false);
    const [busy, setBusy] = useState(false), [error, setError] = useState(false);
    const [answers, setAnswers] = useState({}), [warning, setWarning] = useState("");
    const active = useRef();
    const localRequest = useRef(0);
    function stop() {
        localRequest.current++;
        active.current?.abort();
        setBusy(false);
        setPair(undefined);
        setGateway(false);
        setAnswers({});
        setWarning("");
    }
    useEffect(() => {
        if (disabled)
            stop();
        return () => { localRequest.current++; active.current?.abort(); };
    }, [disabled, id, self]);
    useEffect(() => () => { pair?.translator.destroy(); pair?.detector.destroy(); }, [pair]);
    async function start() {
        if (!engines.Translator || !engines.LanguageDetector || busy || source === target || disabled)
            return;
        const request = ++localRequest.current;
        setBusy(true);
        setError(false);
        const [t, d] = await Promise.allSettled([
            engines.Translator.create({ sourceLanguage: source, targetLanguage: target }),
            engines.LanguageDetector.create()
        ]);
        if (request === localRequest.current && t.status === "fulfilled" && d.status === "fulfilled") {
            setPair({ source, translator: t.value, detector: d.value });
        }
        else {
            if (t.status === "fulfilled")
                t.value.destroy();
            if (d.status === "fulfilled")
                d.value.destroy();
            if (request === localRequest.current)
                setError(true);
        }
        if (request === localRequest.current)
            setBusy(false);
    }
    // Only new realtime events are eligible. History loading, searching or
    // rerendering a message must never start a paid request.
    useEffect(() => {
        if (disabled || !gateway || !self)
            return;
        const controller = new AbortController();
        active.current = controller;
        const seen = new Set();
        let queue = Promise.resolve();
        const remove = on("message", (m) => {
            if (controller.signal.aborted || document.hidden || m.conversation_id !== id || m.sender_id === self || m.kind !== "text" || m.encrypted || m.deleted_at || !m.body?.trim() || seen.has(m.id))
                return;
            const source = m.body;
            if (!/\p{L}/u.test(source) || /[a-z][a-z0-9+.-]*:\/\/|www\./i.test(source))
                return;
            seen.add(m.id);
            queue = queue.then(async () => {
                if (controller.signal.aborted || document.hidden)
                    return;
                try {
                    const answer = await api("POST", `/conversations/${id}/messages/${m.id}/translate`, { target, consent: true }, true, controller.signal);
                    if (!controller.signal.aborted && answer.text.trim() !== source.trim()) {
                        setAnswers(old => ({ ...old, [m.id]: { source, text: answer.text } }));
                    }
                }
                catch (e) {
                    if (controller.signal.aborted)
                        return;
                    if (e instanceof ApiError && e.status === 404) {
                        setAnswers(old => ({ ...old, [m.id]: { source, text: "Перевод недоступен. Автор мог не дать разрешения." } }));
                        return;
                    }
                    controller.abort();
                    setGateway(false);
                    setWarning(e instanceof ApiError && e.status === 429 ? "Автоперевод остановлен. Проверьте лимит ИИ." : "Mango AI недоступен. Автоперевод остановлен.");
                }
            });
        });
        return () => { controller.abort(); remove(); };
    }, [disabled, gateway, id, self, target]);
    const locked = busy || !!pair || gateway || disabled;
    const panel = h("div", { class: "chat-extensions" },
        h("label", null,
            "\u042F\u0437\u044B\u043A \u043F\u0435\u0440\u0435\u0432\u043E\u0434\u0430",
            h("select", { disabled: locked, value: target, onChange: e => { const value = e.currentTarget.value; if (value === source)
                    setSource(target); setTarget(value); setAnswers({}); setWarning(""); } }, languages.map(([code, title]) => h("option", { key: code, value: code }, title)))),
        h("section", { class: "chat-settings-card" },
            h("h3", null, "\u041D\u0430 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435"),
            !engines.Translator || !engines.LanguageDetector ? h("p", null, "\u042D\u0442\u043E\u0442 \u0431\u0440\u0430\u0443\u0437\u0435\u0440 \u043D\u0435 \u043F\u043E\u0434\u0434\u0435\u0440\u0436\u0438\u0432\u0430\u0435\u0442 \u043F\u0435\u0440\u0435\u0432\u043E\u0434 \u043D\u0430 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435. \u041F\u043E\u043F\u0440\u043E\u0431\u0443\u0439\u0442\u0435 \u0430\u043A\u0442\u0443\u0430\u043B\u044C\u043D\u0443\u044E \u0432\u0435\u0440\u0441\u0438\u044E Chrome \u0434\u043B\u044F \u043A\u043E\u043C\u043F\u044C\u044E\u0442\u0435\u0440\u0430.") : h("div", null,
                h("p", null, "\u0411\u0440\u0430\u0443\u0437\u0435\u0440 \u043F\u0435\u0440\u0435\u0432\u043E\u0434\u0438\u0442 \u0432\u0445\u043E\u0434\u044F\u0449\u0438\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u043E\u0433\u043E \u044F\u0437\u044B\u043A\u0430 \u043D\u0430 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435, \u043F\u043E\u043A\u0430 \u0447\u0430\u0442 \u043E\u0442\u043A\u0440\u044B\u0442. \u041C\u043E\u0436\u0435\u0442 \u043F\u043E\u043D\u0430\u0434\u043E\u0431\u0438\u0442\u044C\u0441\u044F \u0437\u0430\u0433\u0440\u0443\u0437\u043A\u0430 \u044F\u0437\u044B\u043A\u043E\u0432\u043E\u0439 \u043C\u043E\u0434\u0435\u043B\u0438."),
                h("label", null,
                    "\u042F\u0437\u044B\u043A \u043E\u0440\u0438\u0433\u0438\u043D\u0430\u043B\u0430",
                    h("select", { disabled: locked, value: source, onChange: e => setSource(e.currentTarget.value) }, languages.filter(([code]) => code !== target).map(([code, title]) => h("option", { key: code, value: code }, title)))),
                error && h("p", { role: "alert" }, "\u041D\u0435 \u0443\u0434\u0430\u043B\u043E\u0441\u044C \u0437\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u044C \u043F\u0435\u0440\u0435\u0432\u043E\u0434 \u0434\u043B\u044F \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u043E\u0439 \u043F\u0430\u0440\u044B \u044F\u0437\u044B\u043A\u043E\u0432."),
                h("button", { type: "button", disabled: busy || gateway || disabled, onClick: () => pair ? stop() : void start() }, busy ? "Подготовка…" : pair ? "Выключить перевод" : "Включить перевод"))),
        h(GatewaySettings, { key: id, id: id, active: gateway, disabled: busy || !!pair || disabled, start: () => { setError(false); setWarning(""); setGateway(true); }, stop: stop }));
    const banner = !disabled && (gateway || pair || warning) ? h("div", { class: "chat-translation-status", role: "status" },
        h("span", null, warning || `Автоперевод · ${gateway ? "Mango AI" : "на устройстве"} · ${target.toUpperCase()}`),
        h("button", { type: "button", class: "link", onClick: stop }, warning ? "Закрыть" : "Выключить")) : null;
    function translation(m) {
        if (disabled || !m.body || m.encrypted || m.deleted_at || m.sender_id === self || m.conversation_id !== id)
            return null;
        if (pair)
            return h(LocalTranslation, { pair: pair, body: m.body });
        const result = answers[m.id];
        return result?.source === m.body ? h("div", { class: "chat-translation" },
            h("small", null, "\u041F\u0435\u0440\u0435\u0432\u043E\u0434 \u00B7 Mango AI"),
            h("p", { dir: "auto" }, result.text)) : null;
    }
    return { panel, banner, translation };
}
function LocalTranslation({ body, pair }) {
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
        h("p", { dir: "auto" }, text)) : null;
}

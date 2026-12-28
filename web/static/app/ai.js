import { AnimateResult } from "./live-chat.js";
import { useAITextAvailable } from "./ai-availability.js";
import { translate as t, tr, useLocale } from "./i18n.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, put, post, upload } from "./api.js";
import { ErrorLine } from "./ui.js";
import { Graffiti, drawingFile } from "./graffiti.js";
import { Icon } from "./shellparts.js";
import { useChatDesign } from "./chatdialog.js";
export function AIPanel() {
    const en = useLocale() === "en";
    const [data, setData] = useState();
    const [key, setKey] = useState("");
    const [clear, setClear] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [saved, setSaved] = useState(false);
    useEffect(() => { void get("/admin/ai").then(setData).catch(setError); }, []);
    const managed = data?.managed_gateway && data.mode === "gateway";
    function change(k, v) { if (data)
        setData({ ...data, [k]: v }); setSaved(false); }
    return h("section", { class: "music-panel" },
        h("h2", null, tr("Искусственный интеллект")),
        h(ErrorLine, { error: error }),
        data && h("form", { onSubmit: async (e) => { e.preventDefault(); if (busy)
                return; setBusy(true); setError(null); setSaved(false); try {
                await put("/admin/ai", { ...data, managed_gateway: undefined, pdf_ready: undefined, doc_ready: undefined, api_key: managed ? "" : key, clear_key: clear });
                setKey("");
                setClear(false);
                setData(await get("/admin/ai"));
                setSaved(true);
            }
            catch (e) {
                setError(e);
            }
            finally {
                setBusy(false);
            } } },
            h("fieldset", { disabled: busy, style: "display:grid;gap:14px;border:0;padding:0;min-width:0" },
                data.managed_gateway && h("p", { class: "muted" }, en ? "When enabled, administrators use Mango AI for text. Keep the direct connection for other users and media. Gateway mode is for administrators only and uses a key on the server." : "При включённой генерации текстовые запросы администраторов идут через Mango AI. Для остальных пользователей и медиа сохраните прямое подключение. Режим шлюза доступен только администраторам и использует серверный ключ."),
                h("details", { class: "card" },
                    h("summary", null, t("answers.wizard")),
                    h("div", { class: "stack" },
                        h("label", null,
                            t("answers.mode"),
                            h("select", { value: data.rag_mode || "hybrid", onChange: e => change("rag_mode", e.currentTarget.value) }, ["hybrid", "keyword", "off"].map(m => h("option", { value: m }, t("answers." + m))))),
                        h("label", null,
                            h("input", { type: "checkbox", checked: !data.rag_no_files, onChange: e => change("rag_no_files", !e.currentTarget.checked) }),
                            t("answers.docs")),
                        !data.rag_no_files && h("p", null,
                            t("answers.formats"),
                            " TXT, MD, DOCX",
                            data.pdf_ready ? ", PDF" : "",
                            data.doc_ready ? ", DOC" : ""),
                        h("label", null,
                            t("answers.count"),
                            h("input", { type: "number", min: 1, max: 10, value: data.rag_limit || 6, onInput: e => change("rag_limit", Number(e.currentTarget.value)) })),
                        h("label", null,
                            h("input", { type: "checkbox", checked: data.rag_local, onChange: e => change("rag_local", e.currentTarget.checked) }),
                            t("answers.local")),
                        !data.rag_local && ["input", "output"].map(side => { const name = `rag_${side}_usd_million`; return h("label", null,
                            t("answers." + side),
                            h("input", { type: "number", min: 0, max: 100000, step: "any", value: data[name] || 0, onInput: e => change(name, Number(e.currentTarget.value)) })); }),
                        h("p", { role: "status" },
                            t(data.rag_mode === "off" ? "answers.off" : "answers.ready"),
                            " ",
                            !data.rag_local && data.rag_mode !== "off" && (!data.text_model || data.mode === "off" || (!managed && (!data.key_set || clear))) && t("answers.provider")))),
                h("label", null,
                    tr("Режим подключения"),
                    h("select", { value: data.mode, onChange: e => { const mode = e.currentTarget.value; if (mode === "gateway" && data.managed_gateway) {
                            setKey("");
                            setSaved(false);
                            setData({ ...data, mode, allow_users: false, text_model: "mango-text", auto_captions: false });
                        }
                        else
                            change("mode", mode); } },
                        h("option", { value: "off" }, tr("Выключено")),
                        h("option", { value: "direct" }, tr("Прямое подключение")),
                        h("option", { value: "gateway" }, tr("Через Mango AI")))),
                h("label", null,
                    tr("Формат провайдера"),
                    h("select", { value: data.provider, onChange: e => { const provider = e.currentTarget.value; setData({ ...data, provider, base_url: provider === "yandex" ? "https://ai.api.cloud.yandex.net/v1" : provider === "openai" ? "https://api.openai.com/v1" : data.base_url }); setSaved(false); } },
                        h("option", { value: "openai" }, "OpenAI"),
                        h("option", { value: "yandex" }, "Yandex AI Studio (Api-Key)"),
                        h("option", { value: "compatible" }, tr("Совместимый API (Bearer)")))),
                h("label", null,
                    h("input", { type: "checkbox", disabled: managed, checked: data.allow_users, onChange: e => change("allow_users", e.currentTarget.checked) }),
                    " ",
                    tr("Разрешить всем пользователям (иначе только администраторам)")),
                h("label", null,
                    tr("Адрес API (прямое подключение — HTTPS)"),
                    h("input", { type: "url", disabled: managed, required: true, maxLength: 512, value: data.base_url, onInput: e => change("base_url", e.currentTarget.value) })),
                h("label", null,
                    tr("Модель текста"),
                    h("input", { maxLength: 128, disabled: managed, value: managed ? "mango-text" : data.text_model, placeholder: tr("Идентификатор модели у провайдера"), onInput: e => change("text_model", e.currentTarget.value) })),
                h("label", null,
                    tr("Модель изображений"),
                    h("input", { maxLength: 128, value: data.image_model, placeholder: tr("Оставьте пустым, чтобы отключить генерацию стикеров"), onInput: e => change("image_model", e.currentTarget.value) })),
                h("label", null,
                    h("input", { type: "checkbox", checked: data.auto_captions ?? false, onChange: e => change("auto_captions", e.currentTarget.checked) }),
                    " ",
                    tr("Автоматически создавать субтитры новых видео")),
                h("label", null,
                    tr("Модель распознавания с временными метками"),
                    h("input", { maxLength: 128, value: data.speech_model ?? "", placeholder: tr("Модель с verbose_json и segments"), onInput: e => change("speech_model", e.currentTarget.value) })),
                h("p", { class: "muted" }, tr("Аудиодорожка новых видео передаётся настроенному провайдеру. Нужен совместимый audio/transcriptions API с временными метками. На каждые начатые 5 минут видео резервируется один запрос; максимум 6 резервов. Исправления автора сохраняются.")),
                h("label", null,
                    tr("API-ключ"),
                    h("input", { type: "password", autoComplete: "new-password", maxLength: 4096, disabled: managed || clear, value: key, placeholder: data.key_set ? tr("Сохранён — пустое поле не меняет ключ") : tr("Введите ключ провайдера"), onInput: e => { setKey(e.currentTarget.value); setSaved(false); } })),
                h("label", null,
                    h("input", { type: "checkbox", checked: clear, onChange: e => { setClear(e.currentTarget.checked); setSaved(false); } }),
                    " ",
                    tr("Удалить ключ")),
                h("p", { class: "muted" }, data.mode === "gateway" ? (en ? "30 text requests per person per day, including failed attempts. Calls may incur charges. The provider receives the selected task and text, or the AI chat question with up to ten prior exchanges. Translating new incoming messages requires both the sender’s permission and the reader’s opt-in. Links, attachments and encrypted chats are excluded from automatic translation." : "Лимит на человека — 30 текстовых запросов в сутки с учётом неудачных попыток. Запрос может быть платным. Провайдер получает выбранное задание и текст, в чате с ИИ — вопрос и до 10 последних пар сообщений. Для перевода новых входящих сообщений нужно согласие автора и читателя. Ссылки, вложения и зашифрованные чаты из автоперевода исключены.") : tr("Лимит на пользователя в сутки: 30 запросов текста (включая чат с ИИ) и 5 изображений, включая неудачные попытки. Провайдер может списывать оплату за запросы. При редактировании отправляется выбранный текст; в чате с ИИ — вопрос и до 10 последних пар сообщений этого диалога. Личная переписка с другими пользователями не передаётся.")),
                h("label", null,
                    tr("Месячный резерв, USD"),
                    h("input", { type: "number", min: "0.01", max: "1000", step: "0.01", value: data.monthly_microusd / 1000000, onInput: e => change("monthly_microusd", Math.round(Number(e.currentTarget.value) * 1000000)) })),
                h("label", null,
                    tr("Резерв на запрос, USD"),
                    h("input", { type: "number", min: "0.000001", step: "0.000001", value: data.request_microusd / 1000000, onInput: e => change("request_microusd", Math.round(Number(e.currentTarget.value) * 1000000)) })),
                h("p", { class: "muted" }, tr("Резерв ограничивает попытки, но не является счётом провайдера. Ошибки также расходуют резерв. Для Mango AI оператор задаёт доверенный SOCIAL_AI_GATEWAY_URL; здесь укажите тот же адрес и отдельный ключ приложения. Пустая модель отключает соответствующую возможность. OCR здесь не подключается.")),
                h("button", { type: "submit", class: "primary", style: "justify-self:start" }, busy ? tr("Сохранение…") : tr("Сохранить настройки ИИ")),
                h("button", { type: "button", onClick: async () => { setBusy(true); setError(null); try {
                        const r = await post("/admin/ai/test", { kind: "text" });
                        alert(r.message);
                    }
                    catch (e) {
                        setError(e);
                    }
                    finally {
                        setBusy(false);
                    } } }, tr("Проверить сохранённый текстовый API · возможен расход"))),
            saved && h("p", { role: "status" }, tr("Сохранено. Запросы провайдеру при сохранении не отправляются."))));
}
export function AIText({ text, apply, publication = false, disabled = false }) {
    const en = useLocale() === "en";
    const enabled = useAITextAvailable(), [busy, setBusy] = useState(false);
    const [brief, setBrief] = useState(""), [tone, setTone] = useState("neutral"), [size, setSize] = useState("short");
    const [reply, setReply] = useState(null), [error, setError] = useState(null);
    const inFlight = useRef(false);
    if (!enabled)
        return null;
    const limit = publication ? 10000 : 4000;
    const locked = busy || disabled;
    const actions = [
        { name: "Улучшить текст с ИИ", task: "" },
        { name: "Исправить ошибки", task: "Исправь орфографию и пунктуацию. Сохрани авторский стиль, факты и язык. Верни только исправленный текст." },
        { name: "Краткое содержание", task: "Кратко изложи основные мысли и договорённости по пунктам на языке исходного текста. Не добавляй свои выводы." },
        ...(publication ? [{ name: "Предложить заголовок", task: "Верни текст без изменений, добавив к нему один короткий точный заголовок на языке публикации." }] : []),
        { name: "Сократить", task: "Сократи текст вдвое, сохрани факты, стиль и язык. Верни только результат." },
        ...(publication ? [{ name: "Написать по теме", task: "Напиши короткую публикацию по этой теме, не придумывай факты. Верни только текст для публикации." }]
            : [{ name: "Перевести на русский", task: "Переведи текст на русский язык. Верни только перевод." }])
    ];
    async function generate(kind, prompt) {
        if (inFlight.current || locked || !prompt.trim() || [...prompt].length > 4000)
            return;
        inFlight.current = true;
        setBusy(true);
        setError(null);
        setReply(null);
        try {
            const res = await post("/ai/generate", { kind, prompt, request_id: crypto.randomUUID() });
            if (res.text.trim())
                setReply({ source: text, text: res.text });
        }
        catch (e) {
            setError(e);
        }
        finally {
            inFlight.current = false;
            setBusy(false);
        }
    }
    const briefPrompt = `Tone: ${tone}. Length: ${size === "short" ? "up to 500" : "up to 1500"} characters. Write in the language of the brief.\n\n${brief.trim()}`;
    const append = reply ? text + "\n\n" + reply.text : "";
    return h("aside", { class: publication ? "post-ai-helper" : undefined },
        h("details", { class: "chat-ai-details" },
            h("summary", null, publication ? (en ? "Draft a post with AI" : "Написать публикацию с ИИ") : tr("Помощь ИИ с текстом")),
            publication && h("div", { class: "post-ai-brief" },
                h("label", null,
                    en ? "Topic and key facts" : "Тема и основные факты",
                    h("textarea", { rows: 3, disabled: locked, value: brief, maxLength: 3500, placeholder: en ? "What should readers know?" : "О чём рассказать читателям? Укажите важные детали.", onInput: e => { setBrief(e.currentTarget.value); setReply(null); } })),
                h("div", { class: "post-ai-options" },
                    h("label", null,
                        en ? "Tone" : "Стиль",
                        h("select", { value: tone, disabled: locked, onChange: e => { setTone(e.currentTarget.value); setReply(null); } },
                            h("option", { value: "neutral" }, en ? "Neutral" : "Нейтральный"),
                            h("option", { value: "friendly" }, en ? "Friendly" : "Дружелюбный"),
                            h("option", { value: "formal" }, en ? "Formal" : "Деловой"))),
                    h("label", null,
                        en ? "Length" : "Объём",
                        h("select", { value: size, disabled: locked, onChange: e => { setSize(e.currentTarget.value); setReply(null); } },
                            h("option", { value: "short" }, en ? "Up to 500 characters" : "До 500 знаков"),
                            h("option", { value: "long" }, en ? "Up to 1500 characters" : "До 1500 знаков")))),
                h("p", { class: "muted" }, en ? "The AI provider will receive only the brief and options. Check the facts before posting." : "Провайдер ИИ получит только тему, факты и параметры. Проверьте факты перед публикацией."),
                h("button", { class: "primary", type: "button", disabled: locked || !brief.trim(), onClick: () => void generate("publication", briefPrompt) }, en ? "Create draft" : "Создать черновик")),
            (!publication || !!text.trim()) && h("div", null,
                h("p", { class: "muted" }, en ? "The actions below send the current draft, including links, and the task to the AI provider. Attachments stay here." : "Для действий ниже провайдер ИИ получит выбранное задание и текст черновика, включая ссылки. Вложения не отправляются."),
                h("div", { class: "network-line" }, actions.map(a => {
                    const prompt = a.task ? a.task + "\n\n" + text : text;
                    return h("button", { key: a.name, type: "button", class: "ghost", disabled: locked || !text.trim() || [...prompt].length > 4000, onClick: () => void generate(a.task ? "chat" : "text", prompt) }, tr(a.name));
                })),
                [...text].length > 3800 && h("small", null, en ? "The task and text can contain up to 4000 characters." : "Задание вместе с текстом может содержать до 4000 символов.")),
            busy && h("p", { role: "status" }, tr("ИИ работает…")),
            h(ErrorLine, { error: error }),
            reply && h("div", { class: "ai-draft-preview" },
                h("p", { dir: "auto", style: "white-space:pre-wrap;overflow-wrap:anywhere" }, reply.text),
                text !== reply.source && h("p", null, en ? "The draft has changed. Generate a new version." : "Черновик изменился. Запросите новый вариант."),
                reply.text.length > limit && h("p", null, en ? "The response is too long." : "Ответ длиннее допустимого размера."),
                h("button", { type: "button", class: "primary", disabled: locked || text !== reply.source || reply.text.length > limit, onClick: () => { apply(reply.text); setReply(null); } }, publication && text.trim() ? (en ? "Replace draft text" : "Заменить текст черновика") : tr("Вставить в черновик")),
                publication && text.trim() && h("button", { type: "button", class: "ghost", disabled: locked || text !== reply.source || append.length > limit, onClick: () => { apply(append); setReply(null); } }, en ? "Append" : "Добавить в конец"),
                h("button", { type: "button", class: "ghost", onClick: () => setReply(null) }, tr("Отмена")))));
}
export function AISticker({ created, onWorking, attach }) {
    useLocale();
    useChatDesign();
    const [enabled, setEnabled] = useState(null), [references, setReferences] = useState(false), [prompt, setPrompt] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const [mode, setMode] = useState("draw"), [hasDrawing, setHasDrawing] = useState(false);
    const canvas = useRef(null), drawingSource = useRef(), inFlight = useRef(false);
    const [file, setFile] = useState(), [preview, setPreview] = useState(""), [source, setSource] = useState(), [result, setResult] = useState(), [saved, setSaved] = useState(false);
    const [referenceFile, setReferenceFile] = useState(), [referencePreview, setReferencePreview] = useState(""), [reference, setReference] = useState();
    useEffect(() => { void get("/ai/status").then(x => { setEnabled(x.images); setReferences(x.image_references); }).catch(() => setEnabled(false)); }, []);
    useEffect(() => { if (!file) {
        setPreview("");
        return;
    } const url = URL.createObjectURL(file); setPreview(url); return () => URL.revokeObjectURL(url); }, [file]);
    useEffect(() => { if (!referenceFile) {
        setReferencePreview("");
        return;
    } const url = URL.createObjectURL(referenceFile); setReferencePreview(url); return () => URL.revokeObjectURL(url); }, [referenceFile]);
    const hasBase = mode === "draw" ? hasDrawing : mode === "upload" ? !!(file || source) : false;
    function validFile(selected) { if (!["image/png", "image/jpeg", "image/gif"].includes(selected.type) || selected.size > 10 * 1024 * 1024) {
        setError(new Error(tr("Выберите PNG, JPEG или GIF до 10 МБ")));
        return false;
    } setError(null); return true; }
    async function saveResult(photo) { await created(photo); setSaved(true); }
    async function generate() {
        if (inFlight.current || !prompt.trim() || (mode !== "text" && !hasBase))
            return;
        inFlight.current = true;
        setBusy(true);
        onWorking?.(true);
        setError(null);
        try {
            let base;
            if (mode === "draw" && canvas.current) {
                base = drawingSource.current;
                if (!base) {
                    base = await upload("/media", await drawingFile(canvas.current), { purpose: "sticker" });
                    drawingSource.current = base;
                }
            }
            if (mode === "upload") {
                base = source;
                if (file) {
                    base = await upload("/media", file, { purpose: "sticker" });
                    setSource(base);
                    setFile(undefined);
                }
            }
            let example = reference;
            if (base && references && referenceFile) {
                example = await upload("/media", referenceFile, { purpose: "sticker" });
                setReference(example);
                setReferenceFile(undefined);
            }
            const photo = await post("/ai/generate", { kind: "image", prompt: prompt.trim(), ...(base ? { source_media_id: base.id } : {}), ...(base && references && example ? { reference_media_id: example.id } : {}) });
            setResult(photo);
            setSaved(false);
            await saveResult(photo);
        }
        catch (e) {
            setError(e);
        }
        finally {
            inFlight.current = false;
            setBusy(false);
            onWorking?.(false);
        }
    }
    if (!enabled)
        return onWorking ? h("p", { role: "status" }, enabled === null ? tr("Проверяем доступность ИИ…") : tr("Генерация с ИИ недоступна. В разделе «Создать стикер» можно добавить текст и эмодзи.")) : null;
    return h("div", { class: "ai-sticker-editor", "aria-busy": busy },
        h("h4", null,
            h(Icon, { name: "sticker" }),
            " ",
            tr("Стикер с ИИ")),
        h("p", { class: "muted" }, tr("Нарисуйте идею, опишите изменения и при желании добавьте картинку-пример.")),
        h("div", { class: "graffiti-modes", role: "group", "aria-label": tr("Основа стикера") }, [['draw', tr("Нарисовать")], ['upload', tr("Загрузить картинку")], ['text', tr("По описанию")]].map(([value, label]) => h("button", { key: value, type: "button", "aria-pressed": mode === value, disabled: busy, onClick: () => { setMode(value); setError(null); } }, label))),
        h("div", { hidden: mode !== "draw" },
            h(Graffiti, { canvasRef: canvas, disabled: busy, changed: ink => { drawingSource.current = undefined; setHasDrawing(ink); } })),
        h("div", { hidden: mode !== "upload" },
            h("label", { class: "ai-sticker-file" },
                tr("Исходная картинка"),
                h("input", { type: "file", accept: "image/png,image/jpeg,image/gif", disabled: busy, "aria-label": tr("Изображение для изменения с ИИ"), onChange: e => { const selected = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (selected && validFile(selected)) {
                        setFile(selected);
                        setSource(undefined);
                    } } })),
            (preview || source) && h("div", { class: "ai-sticker-source" },
                h("img", { src: preview || source?.thumb_url || source?.url, alt: tr("Исходная картинка для ИИ") }),
                h("button", { type: "button", class: "ghost", disabled: busy, onClick: () => { setFile(undefined); setSource(undefined); } }, tr("Убрать исходную картинку")))),
        h("label", { class: "graffiti-description" },
            mode === "text" ? tr("Стикер с ИИ: опишите картинку") : tr("Что улучшить с ИИ?"),
            h("textarea", { maxLength: 1000, disabled: busy, value: prompt, placeholder: mode === "text" ? tr("Например: весёлый кот машет лапой") : tr("Например: сохрани мой рисунок, сделай линии аккуратнее, а цвета — как на примере"), onInput: e => setPrompt(e.currentTarget.value) })),
        mode !== "text" && h("div", { class: "graffiti-reference" },
            h("label", { class: "ai-sticker-file" },
                h(Icon, { name: "photo" }),
                " ",
                tr("Картинка-пример"),
                " ",
                h("span", { class: "muted" }, tr("· необязательно")),
                h("input", { type: "file", accept: "image/png,image/jpeg,image/gif", disabled: busy || !references, "aria-label": tr("Картинка-пример для ИИ"), onChange: e => { const selected = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (selected && validFile(selected)) {
                        setReferenceFile(selected);
                        setReference(undefined);
                    } } })),
            references ? h("p", { class: "muted" }, tr("Пример задаёт стиль и детали, а основой остаётся ваш рисунок или исходная картинка.")) : h("p", { class: "muted" }, tr("Выбранная модель ИИ не поддерживает отдельный пример. Можно улучшить исходник по описанию.")),
            (referencePreview || reference) && h("div", { class: "ai-sticker-source" },
                h("img", { src: referencePreview || reference?.thumb_url || reference?.url, alt: tr("Картинка-пример для ИИ") }),
                h("button", { type: "button", disabled: busy, onClick: () => { setReferenceFile(undefined); setReference(undefined); } }, tr("Убрать пример")))),
        h("p", { class: "muted" },
            mode !== "text" ? tr("Исходник, описание и выбранный пример будут отправлены провайдеру ИИ.") : tr("Описание будет отправлено провайдеру ИИ."),
            " ",
            tr("Результат сохранится в стикерах. Каждый новый вариант использует лимит ИИ.")),
        h("button", { class: "primary graffiti-generate", type: "button", disabled: busy || !prompt.trim() || (mode !== "text" && !hasBase), onClick: () => void generate() }, busy ? tr("Создаём вариант…") : mode !== "text" ? tr("Улучшить с ИИ") : result ? tr("Создать ещё вариант") : tr("Создать с ИИ")),
        h(ErrorLine, { error: error }),
        result && h("div", { class: "ai-sticker-result" },
            h("img", { src: result.url, alt: tr("Созданный стикер") }),
            h("div", null,
                h("h5", null, tr("Результат ИИ")),
                attach && h(AnimateResult, { key: result.id, photo: result, disabled: busy, attach: attach }),
                saved ? h("p", { role: "status" }, tr("Сохранён в «Моих стикерах»")) : h("button", { type: "button", class: "ghost", disabled: busy, onClick: async () => { setBusy(true); onWorking?.(true); setError(null); try {
                        await saveResult(result);
                    }
                    catch (e) {
                        setError(e);
                    }
                    finally {
                        setBusy(false);
                        onWorking?.(false);
                    } } }, tr("Сохранить стикер")),
                h("button", { class: "ghost", type: "button", disabled: busy, onClick: () => { setSource(result); setFile(undefined); setMode("upload"); setPrompt(""); } }, tr("Изменить этот результат")),
                hasDrawing && h("p", { class: "muted" }, tr("Ваш рисунок сохранён на вкладке «Нарисовать» до закрытия окна.")))));
}

import { h, Fragment } from '../vendor/preact/index.js';
import { useEffect, useRef, useState } from '../vendor/preact/hooks.js';
import { ApiError, get, post } from './api.js';
import { ErrorLine } from './ui.js';
const suggestions = [
    { title: 'Публикация', prompt: 'Помоги подготовить публикацию для SocialNet. Сначала уточни тему и аудиторию, затем предложи черновик без выдуманных фактов.' },
    { title: 'Подпись к фото или клипу', prompt: 'Помоги написать подпись к фото или клипу. Сначала попроси меня описать содержание: само изображение или видео тебе не передаётся.' },
    { title: 'Анкета и заявка', prompt: 'Помоги составить короткую анкету или форму заявки. Сначала уточни её цель и аудиторию, затем предложи вопросы и отметь, какие необязательны. Не запрашивай лишние персональные данные.' },
    { title: 'Вопросы подписчикам', prompt: 'Предложи пять доброжелательных вопросов подписчикам для обсуждения. Сначала уточни тему сообщества. Не проси раскрывать личные данные.' },
    { title: 'Эмодзи-статус', prompt: 'Помоги придумать короткий статус с одним эмодзи. Сначала уточни настроение или тему. Предложи пять вариантов, ничего не публикуй.' },
    { title: 'Общие интересы', prompt: 'Помоги придумать темы для общения по интересам, которые я сам перечислю. Сначала попроси список интересов. Не делай выводов о людях и не утверждай, что изучил их профили.' },
];
function contextFor(messages) {
    const result = [];
    let count = 0;
    for (let i = messages.length - 2; i >= 0 && result.length < 20; i -= 2) {
        const pair = messages.slice(i, i + 2), size = pair.reduce((n, m) => n + Array.from(m.content).length, 0);
        if (count + size > 24000 || pair.some(m => Array.from(m.content).length > 12000))
            break;
        result.unshift(...pair);
        count += size;
    }
    return result;
}
export function AIChatEntry() {
    const [visible, setVisible] = useState(false);
    useEffect(() => { let active = true; void get('/ai/status').then(x => { if (active)
        setVisible(x.text); }, () => { }); return () => { active = false; }; }, []);
    return visible ? h("a", { class: "ai-chat-entry", href: "/assistant" },
        h("span", { class: "ai-chat-mark", "aria-hidden": "true" }, "\u2726"),
        h("span", null,
            h("strong", null, "\u0418\u0418-\u0430\u0441\u0441\u0438\u0441\u0442\u0435\u043D\u0442"),
            h("small", null, "\u041E\u0442\u0434\u0435\u043B\u044C\u043D\u044B\u0439 \u0447\u0430\u0442 \u0434\u043B\u044F \u0432\u043E\u043F\u0440\u043E\u0441\u043E\u0432, \u0438\u0434\u0435\u0439 \u0438 \u0442\u0435\u043A\u0441\u0442\u043E\u0432")),
        h("span", { "aria-hidden": "true" }, "\u2192")) : null;
}
export function AIChatPage() {
    const [ready, setReady] = useState(null), [messages, setMessages] = useState([]), [draft, setDraft] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(null), [clear, setClear] = useState(false);
    const active = useRef(true), sending = useRef(false), end = useRef(null);
    async function check() { setError(null); setReady(null); try {
        const status = await get('/ai/status');
        if (active.current)
            setReady(status.text);
    }
    catch (e) {
        if (active.current) {
            setReady(false);
            setError(e);
        }
    } }
    useEffect(() => { active.current = true; void check(); return () => { active.current = false; }; }, []);
    useEffect(() => { if (messages.length || busy)
        end.current?.scrollIntoView({ block: 'nearest' }); }, [messages.length, busy]);
    function choose(prompt) { if (draft.trim() && draft !== prompt && !confirm('Заменить ваш черновик выбранным примером запроса?'))
        return; setDraft(prompt); }
    async function send() {
        const prompt = draft.trim();
        if (!ready || sending.current || !prompt)
            return;
        sending.current = true;
        setBusy(true);
        setError(null);
        try {
            const reply = await post('/ai/generate', { kind: 'chat', prompt, history: contextFor(messages) });
            if (!reply.text?.trim())
                throw new ApiError(502, 'ai_empty', 'ИИ вернул пустой ответ. Попробуйте ещё раз.');
            if (active.current) {
                setMessages([...messages, { role: 'user', content: prompt }, { role: 'assistant', content: reply.text }]);
                setDraft('');
            }
        }
        catch (e) {
            if (active.current) {
                const labels = { quota: 'Дневной лимит ИИ исчерпан. Попробуйте завтра.', disabled: 'ИИ пока не подключён или доступ отключён администратором.', provider_error: 'Провайдер ИИ не ответил. Ваш текст сохранён — попробуйте отправить его позже.' };
                setError(e instanceof ApiError && labels[e.code] ? new ApiError(e.status, 'ai_chat_' + e.code, labels[e.code]) : e);
            }
        }
        finally {
            sending.current = false;
            if (active.current)
                setBusy(false);
        }
    }
    if (ready !== true)
        return h("section", { class: "ai-chat ai-chat-status", "aria-label": "\u0418\u0418-\u0430\u0441\u0441\u0438\u0441\u0442\u0435\u043D\u0442" },
            h("h1", null, "\u0418\u0418-\u0430\u0441\u0441\u0438\u0441\u0442\u0435\u043D\u0442"),
            ready === null ? h("p", { role: "status" }, "\u041F\u0440\u043E\u0432\u0435\u0440\u044F\u0435\u043C \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u0435\u2026") : h(Fragment, null,
                h(ErrorLine, { error: error }),
                !error && h("p", null, "\u0418\u0418-\u0430\u0441\u0441\u0438\u0441\u0442\u0435\u043D\u0442 \u043F\u043E\u043A\u0430 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D. \u0410\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440 \u0434\u043E\u043B\u0436\u0435\u043D \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u043F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440\u0430 \u0438 \u0440\u0430\u0437\u0440\u0435\u0448\u0438\u0442\u044C \u0434\u043E\u0441\u0442\u0443\u043F."),
                h("button", { type: "button", class: "primary", onClick: () => void check() }, "\u041F\u0440\u043E\u0432\u0435\u0440\u0438\u0442\u044C \u0441\u043D\u043E\u0432\u0430")),
            h("a", { href: "/im" }, "\u041A \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F\u043C"));
    return h("section", { class: "ai-chat", "aria-label": "\u0427\u0430\u0442 \u0441 \u0418\u0418" },
        h("header", { class: "ai-chat-header" },
            h("div", null,
                h("span", { class: "ai-chat-mark", "aria-hidden": "true" }, "\u2726"),
                h("div", null,
                    h("h1", null, "\u0418\u0418-\u0430\u0441\u0441\u0438\u0441\u0442\u0435\u043D\u0442"),
                    h("p", { class: "muted" }, "\u0418\u0434\u0435\u0438, \u043E\u0442\u0432\u0435\u0442\u044B \u0438 \u043F\u043E\u043C\u043E\u0449\u044C \u0441 \u0442\u0435\u043A\u0441\u0442\u0430\u043C\u0438"))),
            h("button", { type: "button", class: "ghost", disabled: busy || !messages.length, onClick: () => setClear(true) }, "\u041D\u043E\u0432\u044B\u0439 \u0434\u0438\u0430\u043B\u043E\u0433")),
        h("p", { class: "ai-chat-notice" }, "\u041F\u0440\u043E\u0432\u0430\u0439\u0434\u0435\u0440\u0443 \u0418\u0418 \u043F\u0435\u0440\u0435\u0434\u0430\u044E\u0442\u0441\u044F \u0432\u0430\u0448 \u0432\u043E\u043F\u0440\u043E\u0441 \u0438 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u044D\u0442\u043E\u0433\u043E \u0434\u0438\u0430\u043B\u043E\u0433\u0430. \u0418\u0441\u0442\u043E\u0440\u0438\u044F \u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u043F\u043E\u043A\u0430 \u043E\u0442\u043A\u0440\u044B\u0442 \u044D\u0442\u043E\u0442 \u044D\u043A\u0440\u0430\u043D. \u041E\u0442\u0432\u0435\u0442\u044B \u043C\u043E\u0433\u0443\u0442 \u0441\u043E\u0434\u0435\u0440\u0436\u0430\u0442\u044C \u043E\u0448\u0438\u0431\u043A\u0438."),
        h(ErrorLine, { error: error }),
        ready && messages.length === 0 && h("div", { class: "ai-chat-empty" },
            h("h2", null, "\u0421 \u0447\u0435\u0433\u043E \u043D\u0430\u0447\u043D\u0451\u043C?"),
            h("p", null, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0437\u0430\u0434\u0430\u0447\u0443, \u0443\u0442\u043E\u0447\u043D\u0438\u0442\u0435 \u0437\u0430\u043F\u0440\u043E\u0441 \u0438 \u043E\u0442\u043F\u0440\u0430\u0432\u044C\u0442\u0435 \u0435\u0433\u043E. \u0410\u0441\u0441\u0438\u0441\u0442\u0435\u043D\u0442 \u043F\u043E\u0434\u0433\u043E\u0442\u043E\u0432\u0438\u0442 \u0442\u0435\u043A\u0441\u0442; \u0441\u043E\u0437\u0434\u0430\u043D\u0438\u0435 \u0444\u043E\u0440\u043C\u044B \u0438\u043B\u0438 \u043F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044F \u0432\u044B\u043F\u043E\u043B\u043D\u044F\u044E\u0442\u0441\u044F \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E."),
            h("div", { class: "ai-chat-suggestions" }, suggestions.map(item => h("button", { key: item.title, type: "button", disabled: busy, onClick: () => choose(item.prompt) }, item.title)))),
        h("div", { class: "ai-chat-messages", role: "log", "aria-label": "\u0414\u0438\u0430\u043B\u043E\u0433 \u0441 \u0418\u0418", "aria-live": "polite" },
            messages.map((m, i) => h("article", { key: i, class: `ai-chat-message ai-chat-${m.role}` },
                h("strong", null, m.role === 'user' ? 'Вы' : 'ИИ-ассистент'),
                h("p", null, m.content))),
            busy && h("div", { class: "ai-chat-message", role: "status" }, "\u0413\u043E\u0442\u043E\u0432\u043B\u044E \u043E\u0442\u0432\u0435\u0442\u2026"),
            h("div", { ref: end })),
        clear && h("div", { class: "ai-chat-confirm", role: "alert" },
            h("p", null, "\u041D\u0430\u0447\u0430\u0442\u044C \u043D\u043E\u0432\u044B\u0439 \u0434\u0438\u0430\u043B\u043E\u0433? \u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u043D\u0430 \u044D\u0442\u043E\u043C \u044D\u043A\u0440\u0430\u043D\u0435 \u0431\u0443\u0434\u0443\u0442 \u0443\u0434\u0430\u043B\u0435\u043D\u044B."),
            h("button", { type: "button", onClick: () => { setMessages([]); setDraft(''); setClear(false); setError(null); } }, "\u041D\u0430\u0447\u0430\u0442\u044C \u043D\u043E\u0432\u044B\u0439 \u0434\u0438\u0430\u043B\u043E\u0433"),
            h("button", { type: "button", onClick: () => setClear(false) }, "\u041E\u0442\u043C\u0435\u043D\u0430")),
        h("form", { class: "ai-chat-compose", onSubmit: e => { e.preventDefault(); void send(); } },
            h("label", { class: "sr-only", for: "ai-prompt" }, "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435 \u0418\u0418"),
            h("textarea", { id: "ai-prompt", rows: 3, maxLength: 4000, value: draft, disabled: !ready || busy, placeholder: "\u041D\u0430\u043F\u0438\u0448\u0438\u0442\u0435 \u0418\u0418-\u0430\u0441\u0441\u0438\u0441\u0442\u0435\u043D\u0442\u0443\u2026", onInput: e => setDraft(e.currentTarget.value), onKeyDown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                } } }),
            h("div", null,
                h("small", { class: "muted" },
                    draft.length,
                    "/4000 \u00B7 Shift+Enter \u2014 \u043D\u043E\u0432\u0430\u044F \u0441\u0442\u0440\u043E\u043A\u0430"),
                h("button", { class: "primary", disabled: !ready || busy || !draft.trim() }, busy ? 'Ожидаем ответ…' : 'Отправить'))));
}

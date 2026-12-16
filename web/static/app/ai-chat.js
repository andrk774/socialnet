import { h, Fragment } from '../vendor/preact/index.js';
import { useEffect, useRef, useState } from '../vendor/preact/hooks.js';
import { ApiError, get, post } from './api.js';
import { ErrorLine } from './ui.js';
import { deviceCapability, deviceReply, installed } from './ai-device.js';
import { offlineReply, offlineTasks } from './ai-offline.js';
import { PhotoPanel } from './ai-photo-panel.js';
import { MangoVoice } from './ai-voice.js';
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
    const [cloud, setCloud] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        if (navigator.onLine)
            void get('/ai/status', controller.signal).then(x => { if (!controller.signal.aborted)
                setCloud(x.text); }, () => { });
        return () => controller.abort();
    }, []);
    return h("a", { class: cloud ? 'ai-chat-entry' : 'ai-device-entry', href: cloud ? '/assistant' : '/assistant?mode=device' },
        h("span", { class: "ai-chat-mark", "aria-hidden": "true" }, "\u2726"),
        h("span", null,
            h("strong", null, "\u041C\u0430\u043D\u0433\u043E \u00B7 \u0418\u0418-\u0430\u0441\u0441\u0438\u0441\u0442\u0435\u043D\u0442"),
            h("small", null, cloud ? 'Вопросы, идеи и тексты' : 'Команды и работа с текстом на устройстве')),
        h("span", { "aria-hidden": "true" }, "\u2192"));
}
const empty = () => ({ draft: '', messages: [] });
export function AIChatPage({ offlineOnly = false } = {}) {
    const [network, setNetwork] = useState(navigator.onLine);
    const [cloud, setCloud] = useState('idle');
    const [mode, setMode] = useState(() => offlineOnly || !navigator.onLine || new URLSearchParams(location.search).get('mode') === 'device' ? 'commands' : 'cloud');
    const [device, setDevice] = useState('unavailable'), [vision, setVision] = useState('unavailable');
    // Keep all three contexts and drafts distinct, in memory, for this screen only.
    const [dialogs, setDialogs] = useState(() => ({ cloud: empty(), browser: empty(), commands: empty() }));
    const { draft, messages } = dialogs[mode];
    const [busy, setBusy] = useState(false), [listening, setListening] = useState(false);
    const [photoVersion, setPhotoVersion] = useState(0);
    const [error, setError] = useState(null), [clear, setClear] = useState(false);
    const request = useRef(), probe = useRef();
    const end = useRef(null), input = useRef(null);
    const local = mode !== 'cloud', locked = busy || listening || clear;
    const enabled = local || (!offlineOnly && cloud === 'ready' && network);
    function update(next) {
        setDialogs(prev => ({ ...prev, [mode]: { ...prev[mode], ...next } }));
    }
    async function check() {
        if (offlineOnly || !navigator.onLine)
            return;
        probe.current?.abort();
        const controller = new AbortController();
        probe.current = controller;
        setCloud('checking');
        try {
            const status = await get('/ai/status', controller.signal);
            if (controller.signal.aborted)
                return;
            setCloud(status.text ? 'ready' : 'disabled');
            if (!status.text)
                setMode(current => current === 'cloud' ? 'commands' : current);
        }
        catch {
            if (!controller.signal.aborted) {
                setCloud('error');
                setMode(current => current === 'cloud' ? 'commands' : current);
            }
        }
    }
    useEffect(() => {
        let alive = true;
        const networkChanged = () => setNetwork(navigator.onLine);
        window.addEventListener('online', networkChanged);
        window.addEventListener('offline', networkChanged);
        if (mode === 'cloud')
            void check();
        void deviceCapability(false).then(value => { if (alive)
            setDevice(value); });
        void deviceCapability(true).then(value => { if (alive)
            setVision(value); });
        return () => {
            alive = false;
            request.current?.abort();
            probe.current?.abort();
            window.removeEventListener('online', networkChanged);
            window.removeEventListener('offline', networkChanged);
        };
    }, []);
    useEffect(() => { if (messages.length || busy)
        end.current?.scrollIntoView({ block: 'nearest' }); }, [mode, messages.length, busy]);
    function select(next) {
        if (locked || next === mode)
            return;
        if (next === 'cloud' && cloud !== 'ready')
            void check();
        setMode(next);
        setError(null);
    }
    function choose(prompt) {
        if (draft.trim() && draft !== prompt && !confirm('Заменить ваш черновик выбранным примером запроса?'))
            return;
        update({ draft: prompt });
        input.current?.focus();
    }
    function dictate(text) {
        const next = draft.trim() ? draft + ' ' + text : text;
        if (next.length > 4000) {
            setError(new ApiError(400, 'ai_length', 'Слишком длинная диктовка. В сообщении может быть до 4000 знаков.'));
            return;
        }
        setError(null);
        update({ draft: next });
        input.current?.focus();
    }
    async function send() {
        const prompt = draft.trim();
        if (!enabled || locked || request.current || !prompt || prompt.length > 4000 || (!local && !navigator.onLine))
            return;
        const task = new AbortController();
        request.current = task;
        setBusy(true);
        setError(null);
        try {
            let text;
            if (mode === 'commands')
                text = offlineReply(prompt);
            else if (mode === 'browser') {
                if (!installed(device))
                    throw new Error('Unavailable');
                text = await deviceReply(device, task.signal, contextFor(messages), prompt);
            }
            else {
                const reply = await post('/ai/generate', { kind: 'chat', prompt, history: contextFor(messages) });
                if (!reply.text?.trim())
                    throw new ApiError(502, 'ai_empty', 'ИИ вернул пустой ответ. Попробуйте ещё раз.');
                text = reply.text;
            }
            if (!task.signal.aborted)
                update({ messages: [...messages, { role: 'user', content: prompt }, { role: 'assistant', content: text }], draft: '' });
        }
        catch (e) {
            if (task.signal.aborted)
                return;
            const labels = { quota: 'Дневной лимит ИИ исчерпан. Попробуйте завтра.', disabled: 'ИИ пока не подключён или доступ отключён администратором.', provider_error: 'Провайдер ИИ не ответил. Ваш текст сохранён — попробуйте отправить его позже.' };
            if (local)
                setError(new ApiError(400, 'ai_local', 'Не удалось обработать запрос на устройстве. Попробуйте более короткий текст или новый диалог. В облако ничего не отправлено.'));
            else
                setError(e instanceof ApiError && labels[e.code] ? new ApiError(e.status, 'ai_chat_' + e.code, labels[e.code]) : e);
        }
        finally {
            if (request.current === task) {
                request.current = undefined;
                if (!task.signal.aborted)
                    setBusy(false);
            }
        }
    }
    const tasks = mode === 'commands' ? offlineTasks : mode === 'browser' && device === 'en' ? [
        { title: 'Публикация', prompt: 'Draft a short social post using only these facts: ' },
        { title: 'Краткое содержание', prompt: 'Summarize the following text in three sentences: ' }
    ] : suggestions;
    const english = mode === 'browser' && device === 'en';
    return h("section", { class: "ai-chat", "aria-label": "\u0427\u0430\u0442 \u0441 \u0418\u0418" },
        h("header", { class: "ai-chat-header" },
            h("div", null,
                h("span", { class: "ai-chat-mark", "aria-hidden": "true" }, "\u2726"),
                h("div", null,
                    h("h1", null, "\u0418\u0418-\u0430\u0441\u0441\u0438\u0441\u0442\u0435\u043D\u0442"),
                    h("p", { class: "muted" }, "\u041C\u0430\u043D\u0433\u043E \u00B7 SocialNet"))),
            (!!messages.length) && h("button", { type: "button", class: "ghost", disabled: locked, onClick: () => setClear(true) }, "\u041D\u043E\u0432\u044B\u0439 \u0434\u0438\u0430\u043B\u043E\u0433")),
        h("div", { class: "ai-device-modes", role: "group", "aria-label": "\u041C\u043E\u0434\u0435\u043B\u044C \u041C\u0430\u043D\u0433\u043E" },
            h("button", { type: "button", disabled: locked, "aria-pressed": mode === 'commands', onClick: () => select('commands') }, "\u041D\u0430 \u0443\u0441\u0442\u0440\u043E\u0439\u0441\u0442\u0432\u0435"),
            installed(device) && h("button", { type: "button", disabled: locked, "aria-pressed": mode === 'browser', onClick: () => select('browser') }, "\u041C\u043E\u0434\u0435\u043B\u044C \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0430"),
            !offlineOnly && h("button", { type: "button", disabled: locked || !network || cloud === 'checking', "aria-pressed": !local, onClick: () => select('cloud') }, "\u041E\u0431\u043B\u0430\u043A\u043E")),
        (offlineOnly || !network || cloud === 'disabled' || cloud === 'error' || cloud === 'checking') && h("div", { class: "ai-chat-status", role: "status" }, offlineOnly || !network ? 'Автономный режим. Облако недоступно.' : cloud === 'checking' ? 'Проверяем подключение к облаку…' : cloud === 'disabled' ? 'Облачный ИИ не подключён или доступ ограничен.' : 'Не удалось проверить доступ к облаку.'),
        enabled && h(Fragment, null,
            h("p", { class: "ai-chat-notice" },
                !local ? 'После отправки провайдер ИИ получит ваш вопрос и до 10 последних пар сообщений облачного диалога.' :
                    mode === 'browser' ? 'Текст остаётся на устройстве. Установленная языковая модель браузера отвечает ' + (english ? 'на английском.' : 'на русском.') :
                        'Компактная модель Манго распознаёт команды без сети. Тексты составляются по шаблонам. ' + (!installed(device) ? (device === 'missing' ? 'Языковая модель браузера не установлена.' : 'Браузер не предоставляет локальную языковую модель.') : ''),
                ' ',
                "\u0423 \u043A\u0430\u0436\u0434\u043E\u0439 \u043C\u043E\u0434\u0435\u043B\u0438 \u0441\u0432\u043E\u0439 \u0434\u0438\u0430\u043B\u043E\u0433 \u0434\u043E \u0437\u0430\u043A\u0440\u044B\u0442\u0438\u044F \u044D\u043A\u0440\u0430\u043D\u0430. \u041F\u0440\u043E\u0432\u0435\u0440\u044F\u0439\u0442\u0435 \u043E\u0442\u0432\u0435\u0442\u044B."),
            local && h(PhotoPanel, { key: mode + photoVersion, vision: vision }),
            !messages.length && h("div", { class: "ai-chat-empty" },
                h("h2", null, "\u0421 \u0447\u0435\u0433\u043E \u043D\u0430\u0447\u043D\u0451\u043C?"),
                h("p", null, mode === 'commands' ? 'Выберите команду и добавьте текст после двоеточия.' : 'Выберите задачу, уточните запрос и отправьте его. Манго ничего не публикует.'),
                h("div", { class: tasks === suggestions ? 'ai-chat-suggestions' : 'ai-chat-suggestions ai-device-tasks' }, tasks.map(item => h("button", { key: item.title, type: "button", disabled: locked, onClick: () => choose(item.prompt) }, item.title))))),
        h("div", { class: "ai-chat-messages", role: "log", "aria-label": "\u0414\u0438\u0430\u043B\u043E\u0433 \u0441 \u0418\u0418", "aria-live": "polite" },
            messages.map((m, i) => h("article", { key: i, class: `ai-chat-message ai-chat-${m.role}` },
                h("strong", null, m.role === 'user' ? 'Вы' : 'Манго'),
                h("p", { dir: "auto" }, m.content))),
            busy && h("div", { class: "ai-chat-message", role: "status" },
                "\u0413\u043E\u0442\u043E\u0432\u043B\u044E \u043E\u0442\u0432\u0435\u0442\u2026",
                local && h("button", { type: "button", onClick: () => { request.current?.abort(); request.current = undefined; setBusy(false); } }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C")),
            h("div", { ref: end })),
        h(ErrorLine, { error: error }),
        clear && h("div", { class: "ai-chat-confirm", role: "alert" },
            h("p", null, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0438 \u0447\u0435\u0440\u043D\u043E\u0432\u0438\u043A \u0432\u044B\u0431\u0440\u0430\u043D\u043D\u043E\u0439 \u043C\u043E\u0434\u0435\u043B\u0438?"),
            h("button", { type: "button", onClick: () => { update(empty()); setClear(false); setError(null); setPhotoVersion(v => v + 1); } }, "\u041D\u0430\u0447\u0430\u0442\u044C \u043D\u043E\u0432\u044B\u0439 \u0434\u0438\u0430\u043B\u043E\u0433"),
            h("button", { type: "button", onClick: () => setClear(false) }, "\u041E\u0442\u043C\u0435\u043D\u0430")),
        enabled && h(MangoVoice, { key: mode, busy: busy || clear, locked: listening, lock: setListening, append: dictate, answer: messages.at(-1)?.content, language: english ? 'en-US' : 'ru-RU' }),
        (enabled || messages.length > 0 || draft) && h("form", { class: "ai-chat-compose", onSubmit: e => { e.preventDefault(); void send(); } },
            h("label", { class: "sr-only", for: "ai-prompt" }, "\u0421\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435 \u0418\u0418"),
            h("textarea", { id: "ai-prompt", ref: input, rows: 3, autoComplete: "off", spellcheck: false, maxLength: 4000, value: draft, disabled: !enabled || locked, placeholder: mode === 'commands' ? 'Например, «Хештеги: утро в горах»' : english ? 'Ask Mango in English…' : 'Напишите Манго…', onInput: e => update({ draft: e.currentTarget.value }), onKeyDown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
                    e.preventDefault();
                    e.currentTarget.form?.requestSubmit();
                } } }),
            h("div", null,
                h("small", { class: "muted" },
                    draft.length,
                    "/4000 \u00B7 ",
                    local ? 'На устройстве' : 'Провайдер ИИ',
                    " \u00B7 Shift+Enter \u2014 \u043D\u043E\u0432\u0430\u044F \u0441\u0442\u0440\u043E\u043A\u0430"),
                h("button", { class: "primary", disabled: !enabled || locked || !draft.trim() }, busy ? 'Ожидаем ответ…' : local ? 'Выполнить' : 'Отправить'))),
        offlineOnly && h("a", { href: "/offline" }, "\u041A \u0441\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u043C \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u0430\u043C"));
}

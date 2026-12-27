import { SupportContext, contextFor } from "./supportcontext.js";
import { h } from '../vendor/preact/index.js';
import { useEffect, useRef, useState } from '../vendor/preact/hooks.js';
import { get, post, put } from './api.js';
import { ErrorLine, useLoad } from './ui.js';
const labels = { queued: 'Ожидает передачи', retry: 'Повторим передачу', blocked: 'Нужно повторить вручную', done: 'Задача и файлы созданы' };
const encode = (file) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(new Error('Не удалось прочитать файл')); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.readAsDataURL(file); });
export function FormsPage() {
    const params = new URLSearchParams(location.search);
    const id = params.get('submission');
    if (id)
        return h(Question, { key: id, id: id });
    const article = params.get('article') || '';
    const community = params.get('community') || '';
    const ad = params.get('ad') || '';
    const subject = /^[A-Z]{2}-[0-9]{1,5}$/.test(article) ? 'Вопрос по статье ' + article :
        /^[1-9][0-9]{0,15}$/.test(community) ? 'Вопрос в поддержку · сообщество №' + community :
            /^[1-9][0-9]{0,15}$/.test(ad) ? 'Заявка по тестовой кампании №' + ad : '';
    return h(NewForm, { key: subject, subject: subject, article: article });
}
function Question({ id }) {
    const url = '/forms/submissions/' + encodeURIComponent(id);
    const data = useLoad(() => get(url), [id]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const item = data.data;
    async function answer(e) {
        e.preventDefault();
        if (busy)
            return;
        const value = String(new FormData(e.currentTarget).get("answer") || "").trim();
        if (!value || !confirm("Передать ответ автору обращения?"))
            return;
        setBusy(true);
        setError(null);
        try {
            await put(url + "/answer", { answer: value });
            data.reload();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("section", { class: "library-panel" },
        h("a", { href: "/forms" }, "\u2190 \u041C\u043E\u0438 \u0437\u0430\u044F\u0432\u043A\u0438"),
        h(ErrorLine, { error: data.error ?? error }),
        item && h("div", { class: "stack" },
            h("h1", null, item.title),
            h("p", { style: { whiteSpace: "pre-wrap", overflowWrap: "anywhere" } }, item.text),
            item.context && h("div", { style: { overflowWrap: "anywhere" } },
                h("p", null, item.context.build),
                item.context.article && h("p", null,
                    h("a", { href: "/help?article=" + encodeURIComponent(item.context.article) },
                        "\u0421\u0442\u0430\u0442\u044C\u044F ",
                        item.context.article)),
                item.context.link && h("p", null,
                    "\u0410\u0434\u0440\u0435\u0441 \u043E\u0442 \u043F\u043E\u043B\u044C\u0437\u043E\u0432\u0430\u0442\u0435\u043B\u044F \u00B7 ",
                    item.context.link)),
            h("small", null, labels[item.status]),
            item.result && h("a", { href: item.result.folder_url, target: "_blank", rel: "noopener noreferrer" }, "\u041F\u0440\u043E\u0432\u0435\u0440\u0438\u0442\u044C \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B \u0432 CloudBox \u2197"),
            item.from_vk ? h("p", null, "\u0417\u0430\u044F\u0432\u043A\u0430 \u0438\u0437 VK. \u041E\u0442\u0432\u0435\u0442 \u0438\u0437 SocialNet \u0432\u043E \u0412\u041A\u043E\u043D\u0442\u0430\u043A\u0442\u0435 \u043D\u0435 \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u044F\u0435\u0442\u0441\u044F.") : item.answer ? h("div", null,
                h("strong", null, "\u041E\u0442\u0432\u0435\u0442 \u0441\u043E\u0442\u0440\u0443\u0434\u043D\u0438\u043A\u0430"),
                h("p", { style: { whiteSpace: "pre-wrap", overflowWrap: "anywhere" } }, item.answer)) :
                item.operator ? h("form", { onSubmit: answer },
                    h("label", null,
                        "\u041E\u0442\u0432\u0435\u0442 \u0430\u0432\u0442\u043E\u0440\u0443",
                        h("textarea", { name: "answer", rows: 5, maxLength: 4000, required: true })),
                    h("button", { class: "primary", disabled: busy }, "\u041E\u0442\u0432\u0435\u0442\u0438\u0442\u044C")) : h("p", null, "\u041E\u0442\u0432\u0435\u0442 \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u0437\u0434\u0435\u0441\u044C."),
            h("button", { class: "ghost", onClick: data.reload }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C")));
}
function NewForm({ subject, article }) {
    const [data, setData] = useState(null), [error, setError] = useState(null), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
    const id = useRef(crypto.randomUUID()), live = useRef(true);
    const load = async () => { try {
        const next = await get('/forms');
        if (live.current)
            setData(next);
    }
    catch (e) {
        if (live.current)
            setError(e);
    } };
    useEffect(() => { live.current = true; void load(); const timer = setInterval(() => void load(), 10000); return () => { live.current = false; clearInterval(timer); }; }, []);
    const send = async (e) => {
        e.preventDefault();
        if (busy)
            return;
        const form = e.currentTarget;
        const f = new FormData(form);
        setBusy(true);
        setError(null);
        setNotice('');
        try {
            const files = f.getAll('files').filter((x) => x instanceof File && x.name !== '');
            if (files.length > 5 || files.reduce((n, x) => n + x.size, 0) > 4 * 1024 * 1024 || files.some(x => x.size === 0) || new Set(files.map(x => x.name)).size !== files.length)
                throw new Error('Выберите до 5 непустых файлов с разными именами, суммарно до 4 МиБ.');
            const request = { id: id.current, context: contextFor(form), title: String(f.get('title') || ''), text: String(f.get('text') || ''), consent: f.has('consent'), files: await Promise.all(files.map(async (x) => ({ name: x.name, data: await encode(x) }))) };
            await post('/forms/submissions', request);
            if (!live.current)
                return;
            id.current = crypto.randomUUID();
            form.reset();
            setNotice('Заявка сохранена. Статус передачи появится ниже.');
            await load();
        }
        catch (e) {
            if (live.current)
                setError(e);
        }
        finally {
            if (live.current)
                setBusy(false);
        }
    };
    return h("section", { class: "discover forms-page" },
        h("header", { class: "discover-hero" },
            h("div", null,
                h("span", { class: "discover-eyebrow" }, "SOCIALNET \u00B7 \u0417\u0410\u042F\u0412\u041A\u0418"),
                h("h1", null, "\u041E\u0442 \u0438\u0434\u0435\u0438 \u043A \u0434\u0435\u043B\u0443"),
                h("p", null, "\u041E\u0442\u043F\u0440\u0430\u0432\u044C\u0442\u0435 \u0437\u0430\u043F\u0440\u043E\u0441 \u0438 \u043C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B. \u041F\u043E\u043B\u0443\u0447\u0430\u0442\u0435\u043B\u044C \u0443\u0432\u0438\u0434\u0438\u0442 \u0437\u0430\u0434\u0430\u0447\u0443 \u0432 Messenger, \u0430 \u0444\u0430\u0439\u043B\u044B \u2014 \u0432 CloudBox."))),
        h(ErrorLine, { error: error }),
        h("p", { role: "status" }, notice),
        data && !data.enabled ? h("p", { class: "discover-note" }, "\u041F\u0440\u0438\u0451\u043C \u0437\u0430\u044F\u0432\u043E\u043A \u043F\u043E\u043A\u0430 \u043D\u0435\u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D. \u0421\u043E\u0445\u0440\u0430\u043D\u0451\u043D\u043D\u044B\u0435 \u0437\u0430\u044F\u0432\u043A\u0438 \u043E\u0441\u0442\u0430\u044E\u0442\u0441\u044F \u0432 \u0441\u043F\u0438\u0441\u043A\u0435.") : null,
        h("form", { class: "discover-editor", onSubmit: send },
            h("fieldset", { disabled: busy || !data?.enabled },
                h("label", null,
                    "\u0422\u0435\u043C\u0430 \u0437\u0430\u044F\u0432\u043A\u0438",
                    h("input", { name: "title", defaultValue: subject, required: true, maxLength: 160, placeholder: "\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440, \u043F\u043E\u0434\u0433\u043E\u0442\u043E\u0432\u0438\u0442\u044C \u0430\u0444\u0438\u0448\u0443 \u043C\u0435\u0440\u043E\u043F\u0440\u0438\u044F\u0442\u0438\u044F" })),
                h("label", null,
                    "\u0427\u0442\u043E \u043D\u0443\u0436\u043D\u043E \u0441\u0434\u0435\u043B\u0430\u0442\u044C",
                    h("textarea", { name: "text", required: true, maxLength: 4000, rows: 5, placeholder: "\u041E\u043F\u0438\u0448\u0438\u0442\u0435 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442, \u0441\u0440\u043E\u043A\u0438 \u0438 \u0432\u0430\u0436\u043D\u044B\u0435 \u0434\u0435\u0442\u0430\u043B\u0438" })),
                h(SupportContext, { article: article }),
                h("label", null,
                    "\u041C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B",
                    h("input", { name: "files", type: "file", multiple: true }),
                    h("small", null, "\u0414\u043E 5 \u0444\u0430\u0439\u043B\u043E\u0432, \u0441\u0443\u043C\u043C\u0430\u0440\u043D\u043E \u0434\u043E 4 \u041C\u0438\u0411.")),
                h("label", { class: "discover-check" },
                    h("input", { name: "consent", type: "checkbox", required: true }),
                    "\u041F\u0435\u0440\u0435\u0434\u0430\u0442\u044C \u0442\u0435\u043A\u0441\u0442 \u0441\u043E\u0442\u0440\u0443\u0434\u043D\u0438\u043A\u0443 \u043F\u043E\u0434\u0434\u0435\u0440\u0436\u043A\u0438 \u0432 Messenger \u0438 \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u044B\u0435 \u043A\u043E\u043F\u0438\u0438 \u0444\u0430\u0439\u043B\u043E\u0432 \u0432 CloudBox. \u041A\u043E\u043F\u0438\u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u044F\u0442\u0441\u044F \u0443 \u043F\u043E\u043B\u0443\u0447\u0430\u0442\u0435\u043B\u044F."),
                h("button", { class: "primary", type: "submit" }, busy ? 'Сохраняем…' : 'Отправить заявку'))),
        h("h2", null, data?.operator ? 'Входящие и мои заявки' : 'Мои заявки'),
        !data ? h("p", null, "\u0417\u0430\u0433\u0440\u0443\u0436\u0430\u0435\u043C \u0437\u0430\u044F\u0432\u043A\u0438\u2026") : data.items.length === 0 ? h("p", null, "\u0417\u0434\u0435\u0441\u044C \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u043D\u044B\u0435 \u0437\u0430\u044F\u0432\u043A\u0438 \u0438 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 \u0438\u0445 \u043F\u0435\u0440\u0435\u0434\u0430\u0447\u0438.") : h("div", { class: "discover-grid" }, data.items.map(item => h("article", { class: "discover-card", key: item.id },
            h("div", { class: "discover-card-body" },
                h("h3", null,
                    h("a", { href: `/forms?submission=${item.id}` }, item.title)),
                item.answered_at && h("strong", null, "\u0415\u0441\u0442\u044C \u043E\u0442\u0432\u0435\u0442"),
                h("p", null,
                    h("strong", null, labels[item.status])),
                h("time", { dateTime: item.created_at }, new Date(item.created_at).toLocaleString('ru')),
                item.last_error && h("p", null, item.last_error),
                item.result && h("p", null,
                    h("a", { href: item.result.messenger_url, target: "_blank", rel: "noopener" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C Messenger"),
                    " \u00B7 ",
                    h("a", { href: item.result.folder_url, target: "_blank", rel: "noopener" }, "\u0424\u0430\u0439\u043B\u044B \u0432 CloudBox")),
                (item.status === 'retry' || item.status === 'blocked') && h("button", { disabled: busy, onClick: async () => { setBusy(true); setError(null); try {
                        await post('/forms/submissions/' + item.id + '/retry');
                        await load();
                    }
                    catch (e) {
                        setError(e);
                    }
                    finally {
                        setBusy(false);
                    } } }, "\u041F\u043E\u0432\u0442\u043E\u0440\u0438\u0442\u044C \u043F\u0435\u0440\u0435\u0434\u0430\u0447\u0443"))))));
}

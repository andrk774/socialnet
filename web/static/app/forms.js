import { h } from '../vendor/preact/index.js';
import { useEffect, useRef, useState } from '../vendor/preact/hooks.js';
import { get, post } from './api.js';
import { ErrorLine } from './ui.js';
const labels = { queued: 'Ожидает передачи', retry: 'Повторим передачу', blocked: 'Нужно повторить вручную', done: 'Задача и файлы созданы' };
const encode = (file) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(new Error('Не удалось прочитать файл')); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.readAsDataURL(file); });
export function FormsPage() {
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
            const request = { id: id.current, title: String(f.get('title') || ''), text: String(f.get('text') || ''), consent: f.has('consent'), files: await Promise.all(files.map(async (x) => ({ name: x.name, data: await encode(x) }))) };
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
                    h("input", { name: "title", required: true, maxLength: 160, placeholder: "\u041D\u0430\u043F\u0440\u0438\u043C\u0435\u0440, \u043F\u043E\u0434\u0433\u043E\u0442\u043E\u0432\u0438\u0442\u044C \u0430\u0444\u0438\u0448\u0443 \u043C\u0435\u0440\u043E\u043F\u0440\u0438\u044F\u0442\u0438\u044F" })),
                h("label", null,
                    "\u0427\u0442\u043E \u043D\u0443\u0436\u043D\u043E \u0441\u0434\u0435\u043B\u0430\u0442\u044C",
                    h("textarea", { name: "text", required: true, maxLength: 4000, rows: 5, placeholder: "\u041E\u043F\u0438\u0448\u0438\u0442\u0435 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442, \u0441\u0440\u043E\u043A\u0438 \u0438 \u0432\u0430\u0436\u043D\u044B\u0435 \u0434\u0435\u0442\u0430\u043B\u0438" })),
                h("label", null,
                    "\u041C\u0430\u0442\u0435\u0440\u0438\u0430\u043B\u044B",
                    h("input", { name: "files", type: "file", multiple: true }),
                    h("small", null, "\u0414\u043E 5 \u0444\u0430\u0439\u043B\u043E\u0432, \u0441\u0443\u043C\u043C\u0430\u0440\u043D\u043E \u0434\u043E 4 \u041C\u0438\u0411.")),
                h("label", { class: "discover-check" },
                    h("input", { name: "consent", type: "checkbox", required: true }),
                    "\u041F\u0435\u0440\u0435\u0434\u0430\u0442\u044C \u0442\u0435\u043A\u0441\u0442 \u0438 \u0444\u0430\u0439\u043B\u044B \u043F\u043E\u043B\u0443\u0447\u0430\u0442\u0435\u043B\u044E \u0437\u0430\u044F\u0432\u043A\u0438 \u0432 Messenger \u0438 CloudBox. \u042D\u0442\u043E \u0437\u0430\u044F\u0432\u043A\u0430 \u0434\u043B\u044F \u043E\u0431\u0440\u0430\u0431\u043E\u0442\u043A\u0438, \u0430 \u043D\u0435 \u0437\u0430\u0448\u0438\u0444\u0440\u043E\u0432\u0430\u043D\u043D\u0430\u044F \u043F\u0435\u0440\u0435\u043F\u0438\u0441\u043A\u0430."),
                h("button", { class: "primary", type: "submit" }, busy ? 'Сохраняем…' : 'Отправить заявку'))),
        h("h2", null, data?.operator ? 'Входящие и мои заявки' : 'Мои заявки'),
        !data ? h("p", null, "\u0417\u0430\u0433\u0440\u0443\u0436\u0430\u0435\u043C \u0437\u0430\u044F\u0432\u043A\u0438\u2026") : data.items.length === 0 ? h("p", null, "\u0417\u0434\u0435\u0441\u044C \u043F\u043E\u044F\u0432\u044F\u0442\u0441\u044F \u043E\u0442\u043F\u0440\u0430\u0432\u043B\u0435\u043D\u043D\u044B\u0435 \u0437\u0430\u044F\u0432\u043A\u0438 \u0438 \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 \u0438\u0445 \u043F\u0435\u0440\u0435\u0434\u0430\u0447\u0438.") : h("div", { class: "discover-grid" }, data.items.map(item => h("article", { class: "discover-card", key: item.id },
            h("div", { class: "discover-card-body" },
                h("h3", null, item.title),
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

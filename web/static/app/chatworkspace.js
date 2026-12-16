import { h, Fragment } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, put, post } from "./api.js";
import { ChatDialog } from "./chatdialog.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
export function BusinessPanel({ insert }) {
    const [open, setOpen] = useState(false);
    return h(Fragment, null,
        h("button", { type: "button", class: "chip", onClick: () => setOpen(true) }, insert ? "Шаблоны" : "Для бизнеса"),
        open && h(ChatDialog, { title: "\u0428\u0430\u0431\u043B\u043E\u043D\u044B \u0438 \u0430\u0432\u0442\u043E\u043E\u0442\u0432\u0435\u0442", close: () => setOpen(false) },
            h(BusinessSettings, { insert: insert ? text => { insert(text); setOpen(false); } : undefined })));
}
export function BusinessSettings({ insert }) {
    const path = "/messages/business";
    const result = useLoad(() => get(path), []);
    const [busy, setBusy] = useState(false), [saved, setSaved] = useState(false), [error, setError] = useState(null);
    const data = result.data;
    if (!data)
        return result.error ? h(ErrorLine, { error: result.error }) : h(Loading, null);
    function update(value) { setSaved(false); result.set(value); }
    return h("form", { class: "chat-extensions", onSubmit: async (e) => {
            e.preventDefault();
            if (busy)
                return;
            setBusy(true);
            setError(null);
            try {
                result.set(await put(path, data));
                setSaved(true);
            }
            catch (err) {
                setError(err);
            }
            finally {
                setBusy(false);
            }
        } },
        h("section", { class: "chat-settings-card" },
            h("h3", null, "\u0411\u044B\u0441\u0442\u0440\u044B\u0435 \u043E\u0442\u0432\u0435\u0442\u044B"),
            data.templates.map((text, i) => h("div", { key: i, class: "chat-template" },
                h("textarea", { "aria-label": `Шаблон ${i + 1}`, value: text, maxLength: 1000, required: true, disabled: busy, onInput: e => update({ ...data, templates: data.templates.map((v, j) => i === j ? e.currentTarget.value : v) }) }),
                insert && h("button", { type: "button", disabled: !text.trim() || busy, onClick: () => insert(text) }, "\u0412\u0441\u0442\u0430\u0432\u0438\u0442\u044C \u0432 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435"),
                h("button", { type: "button", disabled: busy, onClick: () => update({ ...data, templates: data.templates.filter((_, j) => i !== j) }) }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C"))),
            h("button", { type: "button", disabled: busy || data.templates.length >= 12, onClick: () => update({ ...data, templates: [...data.templates, ""] }) }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u0448\u0430\u0431\u043B\u043E\u043D")),
        h("section", { class: "chat-settings-card" },
            h("label", null,
                "\u0410\u0432\u0442\u043E\u043E\u0442\u0432\u0435\u0442 \u0432 \u043B\u0438\u0447\u043D\u044B\u0445 \u0434\u0438\u0430\u043B\u043E\u0433\u0430\u0445",
                h("textarea", { maxLength: 1000, disabled: busy, placeholder: "\u0421\u043F\u0430\u0441\u0438\u0431\u043E \u0437\u0430 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435! \u041C\u044B \u043E\u0442\u0432\u0435\u0442\u0438\u043C \u0432 \u0440\u0430\u0431\u043E\u0447\u0435\u0435 \u0432\u0440\u0435\u043C\u044F.", value: data.auto_reply, onInput: e => update({ ...data, auto_reply: e.currentTarget.value }) })),
            h("p", { class: "muted" }, "\u041F\u043E\u0441\u043B\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u044F \u044D\u0442\u043E\u0442 \u0442\u0435\u043A\u0441\u0442 \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u0441\u044F \u0432 \u043E\u0442\u0432\u0435\u0442 \u043D\u0430 \u0432\u0445\u043E\u0434\u044F\u0449\u0435\u0435 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u0435 \u043A\u0430\u0436\u0434\u043E\u043C\u0443 \u0441\u043E\u0431\u0435\u0441\u0435\u0434\u043D\u0438\u043A\u0443 \u043D\u0435 \u0447\u0430\u0449\u0435 \u0440\u0430\u0437\u0430 \u0432 \u0441\u0443\u0442\u043A\u0438. \u0414\u0438\u0430\u043B\u043E\u0433\u0438 \u0441\u043E \u0441\u043A\u0432\u043E\u0437\u043D\u044B\u043C \u0448\u0438\u0444\u0440\u043E\u0432\u0430\u043D\u0438\u0435\u043C \u0438\u0441\u043A\u043B\u044E\u0447\u0435\u043D\u044B. \u041E\u0447\u0438\u0441\u0442\u0438\u0442\u0435 \u043F\u043E\u043B\u0435 \u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0435, \u0447\u0442\u043E\u0431\u044B \u0432\u044B\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u0430\u0432\u0442\u043E\u043E\u0442\u0432\u0435\u0442.")),
        h(ErrorLine, { error: error }),
        saved && h("p", { role: "status" }, "\u041D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u044B"),
        h("button", { class: "primary", disabled: busy || data.templates.some(t => !t.trim()) }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u044C \u043D\u0430\u0441\u0442\u0440\u043E\u0439\u043A\u0438"));
}
export function ChannelPanel({ id, owner, changed }) {
    const path = `/conversations/${id}/channel`;
    const result = useLoad(() => get(path), [id]);
    const [error, setError] = useState(null), [busy, setBusy] = useState(false);
    const data = result.data;
    if (!data)
        return result.error ? h(ErrorLine, { error: result.error }) : h(Loading, null);
    return h("section", { class: "chat-settings-card" },
        h("h3", null, data.enabled ? "Статистика канала" : "Режим канала"),
        h("p", null, "\u0412 \u043A\u0430\u043D\u0430\u043B\u0435 \u043F\u0443\u0431\u043B\u0438\u043A\u0443\u044E\u0442 \u0432\u043B\u0430\u0434\u0435\u043B\u0435\u0446 \u0438 \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440\u044B. \u041F\u043E\u0434\u043F\u0438\u0441\u0447\u0438\u043A\u0438 \u043C\u043E\u0433\u0443\u0442 \u0447\u0438\u0442\u0430\u0442\u044C \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F \u0438 \u0441\u0442\u0430\u0432\u0438\u0442\u044C \u0440\u0435\u0430\u043A\u0446\u0438\u0438."),
        data.enabled && h(Fragment, null,
            h("dl", { class: "chat-stats" }, [["Подписчики", data.subscribers], ["Новые подписки", data.new_subscribers], ["Публикации", data.posts], ["Охват", data.reach], ["Просмотры", data.views], ["Реакции", data.reactions]].map(([k, v]) => h("div", { key: k },
                h("dt", null, k),
                h("dd", null, v)))),
            h("p", { class: "muted" }, "\u0417\u0430 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 30 \u0434\u043D\u0435\u0439 \u0441 \u043C\u043E\u043C\u0435\u043D\u0442\u0430 \u0432\u043A\u043B\u044E\u0447\u0435\u043D\u0438\u044F \u043A\u0430\u043D\u0430\u043B\u0430. \u041F\u043E\u0434\u043F\u0438\u0441\u0447\u0438\u043A\u0438 \u2014 \u0442\u0435\u043A\u0443\u0449\u0438\u0435 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0438 \u0431\u0435\u0437 \u0430\u0434\u043C\u0438\u043D\u0438\u0441\u0442\u0440\u0430\u0442\u043E\u0440\u043E\u0432. \u041F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u044B \u043E\u0446\u0435\u043D\u0435\u043D\u044B \u043F\u043E \u043E\u0442\u043C\u0435\u0442\u043A\u0430\u043C \u043E \u043F\u0440\u043E\u0447\u0442\u0435\u043D\u0438\u0438, \u043E\u0445\u0432\u0430\u0442 \u0443\u0447\u0438\u0442\u044B\u0432\u0430\u0435\u0442 \u043A\u0430\u0436\u0434\u043E\u0433\u043E \u0447\u0438\u0442\u0430\u0442\u0435\u043B\u044F \u043E\u0434\u0438\u043D \u0440\u0430\u0437."),
            h("button", { type: "button", onClick: result.reload }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C")),
        h(ErrorLine, { error: error }),
        owner && h("button", { type: "button", disabled: busy, onClick: async () => {
                if (!confirm(data.enabled ? "Вернуться к обычной беседе? При повторном включении статистика начнётся заново." : "Включить канал? Публиковать смогут только администраторы. Отложенные сообщения остальных участников не будут отправлены в режиме канала."))
                    return;
                setBusy(true);
                setError(null);
                try {
                    await put(path, { enabled: !data.enabled });
                    result.reload();
                    changed();
                }
                catch (e) {
                    setError(e);
                }
                finally {
                    setBusy(false);
                }
            } }, data.enabled ? "Вернуться к беседе" : "Включить канал"));
}
export function VoiceTranscript({ voice, id, mid, own }) {
    const [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const [text, setText] = useState(""), [notice, setNotice] = useState("");
    async function run(task) {
        if (busy)
            return;
        setBusy(true);
        setError(null);
        setNotice("");
        try {
            await task();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    function consent(allowed) {
        if (allowed && !confirm("Разрешить получателям передавать эту запись в Mango AI для расшифровки?"))
            return;
        void run(async () => { await put(`/voice/${voice}/transcription-consent`, { allowed }); setNotice(allowed ? "Расшифровка разрешена" : "Разрешение отозвано"); });
    }
    return h("details", { class: "chat-transcript" },
        h("summary", null, "\u0420\u0430\u0441\u0448\u0438\u0444\u0440\u043E\u0432\u043A\u0430 \u0441 Mango AI"),
        h("p", null, "\u042D\u0442\u0430 \u0437\u0430\u043F\u0438\u0441\u044C \u0431\u0443\u0434\u0435\u0442 \u043F\u0435\u0440\u0435\u0434\u0430\u043D\u0430 \u0432 Mango AI. \u0420\u0430\u0441\u0445\u043E\u0434\u0443\u0435\u0442\u0441\u044F \u0437\u0430\u043F\u0440\u043E\u0441 \u0418\u0418. \u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 \u0443\u0432\u0438\u0434\u0438\u0442\u0435 \u0442\u043E\u043B\u044C\u043A\u043E \u0432\u044B."),
        own && h("div", null,
            h("button", { type: "button", class: "link", disabled: busy, onClick: () => consent(true) }, "\u0420\u0430\u0437\u0440\u0435\u0448\u0438\u0442\u044C \u043F\u043E\u043B\u0443\u0447\u0430\u0442\u0435\u043B\u044F\u043C"),
            h("button", { type: "button", class: "link", disabled: busy, onClick: () => consent(false) }, "\u041E\u0442\u043E\u0437\u0432\u0430\u0442\u044C \u0440\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u0438\u0435")),
        notice && h("p", { role: "status" }, notice),
        h(ErrorLine, { error: error }),
        text ? h("p", null, text) : h("button", { type: "button", disabled: busy, onClick: () => void run(async () => {
                const result = await post(`/conversations/${id}/messages/${mid}/transcribe`, { voice_id: voice, consent: true });
                setText(result.text);
            }) }, busy ? "Распознаём…" : "Передать запись и расшифровать"));
}
export function ChatMiniApps({ select }) {
    const apps = useLoad(() => get("/app-directory?view=catalog&kind=miniapp"), []);
    return h("div", { class: "chat-choice-list" },
        h(ErrorLine, { error: apps.error }),
        !apps.data && !apps.error && h(Loading, null),
        apps.data?.items.length === 0 && h("p", null, "\u0412 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0435 \u043F\u043E\u043A\u0430 \u043D\u0435\u0442 \u043C\u0438\u043D\u0438-\u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0439."),
        apps.data?.items.map(app => h("button", { key: app.id, type: "button", onClick: () => select(`Мини-приложение: ${app.name}\n/mini-apps/${app.id}`) }, app.name)));
}

import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post, put, del } from "./api.js";
import { ErrorLine, useLoad } from "./ui.js";
export function useChannels(id) {
    const path = `/communities/${id}/channels`;
    const data = useLoad(() => get(path), [path]);
    return { ...data, path, items: data.data?.items || [] };
}
export function InterestChannels({ channels, open, onChange }) {
    const [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const [title, setTitle] = useState(""), [badge, setBadge] = useState("");
    const { items, path, data } = channels;
    async function perform(fn) {
        if (busy)
            return;
        setError(null);
        setBusy(true);
        try {
            await fn();
            channels.reload();
            onChange?.();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    if (!data || (!items.length && !data.admin))
        return null;
    return h("aside", { class: "interest-channels" },
        h("h3", null, "\u041A\u0430\u043D\u0430\u043B\u044B \u043F\u043E \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u0430\u043C"),
        data.member && h("p", null, "\u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u043A\u0430\u043D\u0430\u043B\u044B \u0434\u043B\u044F \u0441\u0432\u043E\u0435\u0439 \u043B\u0435\u043D\u0442\u044B. \u0420\u043E\u043B\u044C \u043F\u043E \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u0430\u043C \u0432\u0438\u0434\u043D\u0430 \u0432 \u043E\u0431\u0441\u0443\u0436\u0434\u0435\u043D\u0438\u044F\u0445 \u0438 \u043D\u0435 \u043C\u0435\u043D\u044F\u0435\u0442 \u043F\u0440\u0430\u0432\u0430 \u0434\u043E\u0441\u0442\u0443\u043F\u0430."),
        h(ErrorLine, { error: error }),
        items.map(c => h("div", { class: "interest-line", key: c.id },
            h("button", { class: "link", type: "button", onClick: () => open(c.id) },
                "# ",
                c.title),
            data.member && h("button", { class: "chip", type: "button", disabled: busy, "aria-pressed": c.subscribed, onClick: () => void perform(async () => { await put(path + "/" + c.id, { subscribed: !c.subscribed }); }) },
                c.subscribed ? "✓ " : "＋ ",
                c.badge),
            data.admin && h("button", { class: "link", type: "button", disabled: busy, "aria-label": "Удалить канал " + c.title, onClick: () => {
                    if (confirm("Удалить канал? Темы и ответы останутся в общих обсуждениях."))
                        void perform(async () => { await del(path + "/" + c.id); });
                } }, "\u00D7"))),
        data.admin && h("details", null,
            h("summary", null, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u043A\u0430\u043D\u0430\u043B"),
            h("form", { class: "interest-form", onSubmit: e => {
                    e.preventDefault();
                    void perform(async () => {
                        await post(path, { title, badge });
                        setTitle("");
                        setBadge("");
                    });
                } },
                h("label", null,
                    "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u043A\u0430\u043D\u0430\u043B\u0430",
                    h("input", { maxLength: 48, required: true, value: title, placeholder: "\u041A\u043D\u0438\u0436\u043D\u044B\u0439 \u043A\u043B\u0443\u0431", onInput: e => setTitle(e.currentTarget.value) })),
                h("label", null,
                    "\u0420\u043E\u043B\u044C \u043F\u043E \u0438\u043D\u0442\u0435\u0440\u0435\u0441\u0430\u043C",
                    h("input", { maxLength: 32, required: true, value: badge, placeholder: "\u0427\u0438\u0442\u0430\u0442\u0435\u043B\u044C", onInput: e => setBadge(e.currentTarget.value) })),
                h("button", { class: "primary", disabled: busy || !title.trim() || !badge.trim() }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u043A\u0430\u043D\u0430\u043B"))));
}
export function WelcomeChannels({ id, open }) {
    const channels = useChannels(id);
    return h(InterestChannels, { channels: channels, open: open });
}

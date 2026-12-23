import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { del, get, put, post } from "./api.js";
import { ErrorLine, useLoad } from "./ui.js";
import { calendarEvent } from "./calendar-event.js";
function localDate(iso) {
    const t = new Date(iso);
    return new Date(t.getTime() - 60000 * t.getTimezoneOffset()).toISOString().slice(0, 16);
}
function exportEvent(plan) {
    if (!plan.event_at)
        return;
    const body = calendarEvent({ category: "album", id: plan.id, title: plan.title, starts_at: plan.event_at, ends_at: new Date(Date.parse(plan.event_at) + 3600000).toISOString() }, location.hostname).replace("UID:booking-", "UID:family-");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([body], { type: "text/calendar;charset=utf-8" }));
    a.download = "family-" + plan.id + ".ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export function FamilyPlans({ plans, path, reload }) {
    const [event, setEvent] = useState(false), [draft, setDraft] = useState(""), [date, setDate] = useState("");
    const [edit, setEdit] = useState(null), [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const list = plans.filter(x => !!x.event_at === event), left = plans.filter(x => !x.event_at && !x.done).length;
    function fill(item) {
        setEdit(item);
        setDraft(item?.title || "");
        setDate(item?.event_at ? localDate(item.event_at) : "");
        setError(null);
    }
    async function mutate(action, item) {
        if (busy)
            return;
        setBusy(true);
        setError(null);
        try {
            const change = action === "add" || action === "edit";
            if (change && event && (!date || !Number.isFinite(Date.parse(date)) || localDate(date) !== date))
                throw Error("Выберите корректное местное время.");
            await post(path + "/plans", { action, id: item?.id, revision: item?.revision, ...(change ? { title: draft.trim(), event_at: event ? new Date(date).toISOString() : null } : { done: !item?.done }) });
            if (change || edit?.id === item?.id)
                fill(null);
            reload();
        }
        catch (e) {
            setError(e);
            reload();
        }
        finally {
            setBusy(false);
        }
    }
    return h("details", { class: "card", "data-family": "plans" },
        h("summary", null,
            h("b", null, "\u0421\u0435\u043C\u0435\u0439\u043D\u044B\u0435 \u043F\u043B\u0430\u043D\u044B"),
            " \u00B7 \u041A\u0443\u043F\u0438\u0442\u044C ",
            left,
            " \u00B7 \u0412\u0441\u0442\u0440\u0435\u0447\u0438 ",
            plans.filter(x => x.event_at).length),
        h("p", { class: "muted" }, "\u0414\u043E\u0441\u0442\u0443\u043F \u0435\u0441\u0442\u044C \u0443 \u0432\u043B\u0430\u0434\u0435\u043B\u044C\u0446\u0430 \u0438 \u0432\u0441\u0435\u0445 \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u043E\u0432 \u0430\u043B\u044C\u0431\u043E\u043C\u0430, \u0432\u043A\u043B\u044E\u0447\u0430\u044F \u043D\u043E\u0432\u044B\u0445. \u041F\u043E\u043A\u0443\u043F\u043A\u0438 \u043C\u043E\u0436\u0435\u0442 \u043E\u0442\u043C\u0435\u0447\u0430\u0442\u044C \u043A\u0430\u0436\u0434\u044B\u0439. \u0422\u0435\u043A\u0441\u0442 \u043C\u0435\u043D\u044F\u0435\u0442 \u0430\u0432\u0442\u043E\u0440 \u0438\u043B\u0438 \u0432\u043B\u0430\u0434\u0435\u043B\u0435\u0446."),
        h("fieldset", { disabled: busy, style: { minWidth: 0, border: 0, padding: 0 } },
            h("div", { class: "discover-actions" },
                ["Покупки", "Календарь"].map((label, i) => h("button", { type: "button", "aria-pressed": event === !!i, onClick: () => { if (event !== !!i && (!draft || confirm("Сбросить черновик?"))) {
                        fill(null);
                        setEvent(!!i);
                    } } }, label)),
                h("button", { type: "button", onClick: reload }, "\u041E\u0431\u043D\u043E\u0432\u0438\u0442\u044C")),
            h("form", { onSubmit: e => { e.preventDefault(); void mutate(edit ? "edit" : "add", edit); } },
                h("label", null,
                    event ? "Название встречи" : "Что купить",
                    h("input", { required: true, maxLength: 160, value: draft, placeholder: event ? "Семейный обед" : "Молоко, 2 л", onInput: e => setDraft(e.currentTarget.value) })),
                event && h("label", null,
                    "\u041C\u0435\u0441\u0442\u043D\u043E\u0435 \u0432\u0440\u0435\u043C\u044F",
                    h("input", { required: true, type: "datetime-local", value: date, onInput: e => setDate(e.currentTarget.value) })),
                h("button", { class: "primary", disabled: !draft.trim() || (event && !date) }, edit ? "Сохранить" : event ? "Добавить встречу" : "Добавить покупку"),
                edit && h("button", { type: "button", onClick: () => fill(null) }, "\u041E\u0442\u043C\u0435\u043D\u0438\u0442\u044C")),
            h(ErrorLine, { error: error }),
            !list.length && h("p", null, event ? "Встреч пока нет." : "Список покупок пуст."),
            list.map(p => h("article", { key: p.id, style: { overflowWrap: "anywhere" } },
                p.event_at ? h("div", null,
                    h("time", { dateTime: p.event_at }, new Date(p.event_at).toLocaleString("ru", { dateStyle: "long", timeStyle: "short" })),
                    h("h3", null, p.title),
                    h("button", { type: "button", onClick: () => exportEvent(p) }, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C ICS \u00B7 1 \u0447\u0430\u0441")) :
                    h("label", null,
                        h("input", { type: "checkbox", checked: p.done, onChange: e => { e.currentTarget.checked = p.done; void mutate("check", p); } }),
                        p.done ? h("s", null, p.title) : p.title),
                p.editable && h("div", { class: "discover-actions" },
                    h("button", { type: "button", onClick: () => { if (!draft || confirm("Заменить черновик?"))
                            fill(p); } }, "\u0418\u0437\u043C\u0435\u043D\u0438\u0442\u044C"),
                    h("button", { type: "button", onClick: () => { if (confirm("Удалить запись для всей семьи?"))
                            void mutate("remove", p); } }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C"))))));
}
function ReviewBody({ path }) {
    const result = useLoad(() => get(path), [path]);
    const [busy, setBusy] = useState(false), [error, setError] = useState(null);
    const rows = result.data?.items || [], mine = rows.find(x => x.mine);
    async function submit(f) {
        if (busy)
            return;
        setBusy(true);
        setError(null);
        try {
            if (f)
                await put(path, { body: String(f.get("body")).trim(), rating: Number(f.get("rating")) });
            else
                await del(path);
            result.reload();
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        }
    }
    return h("div", null,
        h(ErrorLine, { error: error || result.error }),
        result.data?.eligible && h("form", { key: mine?.updated_at || "new", onSubmit: e => { e.preventDefault(); void submit(new FormData(e.currentTarget)); } },
            h("p", null, "\u041F\u043E\u0441\u043B\u0435 \u0437\u0430\u0432\u0435\u0440\u0448\u0435\u043D\u0438\u044F \u0437\u0430\u043A\u0430\u0437\u0430 \u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D \u043E\u0434\u0438\u043D \u043E\u0442\u043A\u0440\u044B\u0442\u044B\u0439 \u043E\u0442\u0437\u044B\u0432. \u041D\u0435 \u0443\u043A\u0430\u0437\u044B\u0432\u0430\u0439\u0442\u0435 \u043B\u0438\u0447\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435."),
            h("label", null,
                "\u041E\u0446\u0435\u043D\u043A\u0430",
                h("select", { name: "rating", value: mine?.rating || 5 }, [5, 4, 3, 2, 1].map(v => h("option", { value: v },
                    v,
                    " \u0438\u0437 5")))),
            h("label", null,
                "\u0412\u0430\u0448\u0435 \u043C\u043D\u0435\u043D\u0438\u0435",
                h("textarea", { name: "body", required: true, maxLength: 800, defaultValue: mine?.body || "" })),
            h("button", { disabled: busy }, mine ? "Обновить отзыв" : "Опубликовать отзыв"),
            mine && h("button", { type: "button", disabled: busy, onClick: () => { if (confirm("Удалить ваш отзыв?"))
                    void submit(null); } }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C \u043E\u0442\u0437\u044B\u0432")),
        result.data && h("p", null, rows.length ? "По показанным отзывам · " + (rows.reduce((sum, x) => sum + x.rating, 0) / rows.length).toFixed(1) + " из 5 · " + rows.length : "Оценок пока нет."),
        rows.map(row => h("div", { style: { overflowWrap: "anywhere" } },
            h("strong", null,
                row.mine ? "Ваш отзыв" : "Проверенная покупка",
                " \u00B7 ",
                row.rating,
                "/5"),
            h("p", null, row.body),
            h("small", null, new Date(row.updated_at).toLocaleDateString("ru")))));
}
export function ProductOpinions({ id }) {
    const [open, setOpen] = useState(false);
    return h("details", { "data-market": "feedback", onToggle: e => setOpen(e.currentTarget.open) },
        h("summary", null, "\u041E\u0442\u0437\u044B\u0432\u044B \u043F\u043E\u043A\u0443\u043F\u0430\u0442\u0435\u043B\u0435\u0439"),
        open && h(ReviewBody, { key: id, path: "/market/products/" + id + "/feedback" }));
}

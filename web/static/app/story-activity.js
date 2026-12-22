import { h } from "../vendor/preact/index.js";
import { useState, useEffect } from "../vendor/preact/hooks.js";
export class StoryInputError extends Error {
}
export const noActivity = { kind: "", options: "", date: "" };
const types = ["", "Вопрос", "Викторина", "До события", "Музыкальное задание", "Опрос"];
export function pollChoices(a) {
    if (a.kind !== "Опрос")
        return undefined;
    const choices = a.options.split("|").map(o => o.trim());
    if (choices.length < 2 || choices.length > 5 || choices.some(o => !o || Array.from(o).length > 60))
        throw new StoryInputError("Укажите от двух до пяти вариантов длиной до 60 символов каждый");
    if (new Set(choices.map(o => o.toLowerCase())).size !== choices.length)
        throw new StoryInputError("Варианты должны отличаться");
    return choices;
}
export function makeCaption(text, a) {
    if (!a.kind)
        return text;
    if (!text.trim())
        throw new StoryInputError("Добавьте вопрос или описание");
    if (a.kind === "Опрос")
        return text.trim();
    let suffix = "";
    if (a.kind === types[2]) {
        const choices = a.options.split("|").map(o => o.trim()).filter(Boolean);
        if (choices.length < 2 || choices.length > 5)
            throw new StoryInputError("Укажите от двух до пяти вариантов");
        suffix = "\n" + choices.join(" | ");
    }
    else if (a.kind === types[3]) {
        const time = Date.parse(a.date);
        if (!(time > Date.now()))
            throw new StoryInputError("Выберите будущее время");
        suffix = "\n" + new Date(time).toISOString();
    }
    const caption = a.kind + " · " + text.trim() + suffix;
    if (caption.length > 200)
        throw new StoryInputError("Сократите подпись и варианты до 200 символов");
    return caption;
}
export function StoryActivity({ value: a, change }) {
    return h("fieldset", null,
        h("label", null,
            "\u0410\u043A\u0442\u0438\u0432\u043D\u043E\u0441\u0442\u044C",
            h("select", { value: a.kind, onChange: e => change({ ...noActivity, kind: e.currentTarget.value }) }, types.map(t => h("option", { value: t, key: t }, t || "Только подпись")))),
        (a.kind === types[2] || a.kind === "Опрос") && h("label", null,
            "\u0412\u0430\u0440\u0438\u0430\u043D\u0442\u044B \u0447\u0435\u0440\u0435\u0437 |",
            h("input", { required: true, maxLength: 160, value: a.options, onInput: e => change({ ...a, options: e.currentTarget.value }) })),
        a.kind === types[3] && h("label", null,
            "\u0412\u0440\u0435\u043C\u044F \u0441\u043E\u0431\u044B\u0442\u0438\u044F",
            h("input", { required: true, type: "datetime-local", value: a.date, onInput: e => change({ ...a, date: e.currentTarget.value }) })),
        a.kind && a.kind !== "Опрос" && a.kind !== types[3] && h("small", null, "\u041E\u0442\u0432\u0435\u0442\u044B \u043F\u0440\u0438\u0434\u0443\u0442 \u0432\u0430\u043C \u0432 \u0441\u043E\u043E\u0431\u0449\u0435\u043D\u0438\u044F\u0445"),
        a.kind === "Опрос" && h("small", null, "\u041E\u0442 2 \u0434\u043E 5 \u0432\u0430\u0440\u0438\u0430\u043D\u0442\u043E\u0432. \u0412 \u0438\u0441\u0442\u043E\u0440\u0438\u0438 \u0432\u0438\u0434\u043D\u044B \u0442\u043E\u043B\u044C\u043A\u043E \u0438\u0442\u043E\u0433\u0438 \u0433\u043E\u043B\u043E\u0441\u043E\u0432\u0430\u043D\u0438\u044F."));
}
export function StoryPrompt({ caption, answer }) {
    const [title, options = ""] = caption.split("\n"), kind = title.split(" · ")[0];
    const [now, tick] = useState(Date.now());
    const countdown = kind === types[3] && Number.isFinite(Date.parse(options));
    useEffect(() => { if (countdown) {
        const t = setInterval(() => tick(Date.now()), 1000);
        return () => clearInterval(t);
    } return; }, [countdown]);
    if (countdown) {
        const left = Math.ceil((Date.parse(options) - now) / 1000);
        return h("p", { class: "story-caption" },
            title,
            " \u00B7 ",
            left > 0 ? Math.floor(left / 3600) + " ч " + Math.floor(left % 3600 / 60) + " мин " + left % 60 + " с" : "Событие началось");
    }
    const choices = kind === types[2] ? options.split(" | ").slice(0, 5) : kind === types[1] ? ["Мой ответ"] : kind === types[4] ? ["Мой трек"] : [];
    return h("div", { class: "story-caption" },
        choices.length && answer ? title : caption,
        answer && choices.map((s, i) => h("button", { key: i, type: "button", onClick: () => answer(s + (options ? "" : ": ")) }, s)));
}

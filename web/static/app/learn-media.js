import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { me } from "./session.js";
import { changeLearn } from "./learn-model.js";
export function LearnMedia({ source, lines, seek }) {
    const [open, setOpen] = useState(false);
    if (!lines.length)
        return null;
    return h("details", { class: "ml-media", onToggle: e => setOpen(e.currentTarget.open) },
        h("summary", null,
            "\u0423\u0447\u0438\u0442\u044C \u0441\u043B\u043E\u0432\u0430 \u043F\u043E ",
            source),
        open && h(Cloze, { lines: lines, seek: seek }));
}
function Cloze({ lines, seek }) {
    const [i, next] = useState(0);
    const [answer, choose] = useState("");
    const [status, say] = useState("");
    const choices = lines.slice(0, 1000).flatMap(line => {
        const text = line.text.trim();
        const words = text.match(/[a-zA-Z]+(?:['’-][a-zA-Z]+)*/g)?.filter(w => w.length >= 3 && w.length <= 40);
        return text.length <= 180 && words?.length ? [{ ...line, text, words }] : [];
    });
    if (!choices.length)
        return h("p", null, "\u0414\u043B\u044F \u0442\u0440\u0435\u043D\u0438\u0440\u043E\u0432\u043A\u0438 \u043D\u0443\u0436\u043D\u044B \u0441\u0442\u0440\u043E\u043A\u0438 \u0441 \u0430\u043D\u0433\u043B\u0438\u0439\u0441\u043A\u0438\u043C\u0438 \u0441\u043B\u043E\u0432\u0430\u043C\u0438.");
    const row = choices[i % choices.length], word = row.words[Math.floor(i / choices.length) % row.words.length];
    const words = Array.from(new Set([word, ...row.words, "today", "listen", "again"])).slice(0, 3).sort();
    return h("div", { class: "ml-practice" },
        h("small", null,
            "\u0412\u0441\u0442\u0430\u0432\u044C\u0442\u0435 \u0441\u043B\u043E\u0432\u043E \u00B7 ",
            i % choices.length + 1,
            " \u0438\u0437 ",
            choices.length),
        h("strong", { lang: "en" }, answer ? row.text : row.text.replace(word, "_____")),
        h("div", null, words.map(w => h("button", { type: "button", class: "ghost", key: w, disabled: !!answer, onClick: () => choose(w) }, w))),
        seek && typeof row.from === "number" && h("button", { type: "button", class: "ghost", onClick: () => seek(row.from) }, "\u041F\u043E\u0441\u043B\u0443\u0448\u0430\u0442\u044C \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442"),
        answer && h("div", null,
            h("p", { role: "status" }, word === answer ? "Верно!" : "Пропущено слово " + word),
            h("button", { type: "button", class: "ghost", onClick: () => {
                    const owner = me()?.id;
                    say(owner ? changeLearn(owner, { kind: "word", value: word }) || "Добавлено в словарь" : "Войдите в SocialNet для сохранения");
                } },
                "\u0412 \u0441\u043B\u043E\u0432\u0430\u0440\u044C \u00B7 ",
                word),
            h("button", { type: "button", class: "ghost", onClick: () => { choose(""); say(""); next(i + 1); } }, "\u0414\u0430\u043B\u044C\u0448\u0435"),
            h("small", { role: "status" }, status)),
        h("a", { href: "/learn" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C Mango Learn"));
}

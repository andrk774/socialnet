import { h, Fragment } from "../vendor/preact/index.js";
import { useState, useEffect } from "../vendor/preact/hooks.js";
import { api } from "./api.js";
import { engineering, english } from "./learn-courses.js";
import { changeLearn, due, notice, readLearn, refreshLearn, shift, streak, today } from "./learn-model.js";
function Books() {
    return h("svg", { viewBox: "0 0 180 150", "aria-hidden": "true", class: "ml-art" },
        h("circle", { cx: "91", cy: "78", r: "65", fill: "#fff", opacity: ".11" }),
        h("path", { fill: "#ffce68", d: "M137 9l5 13 13 5-13 5-5 13-5-13-13-5 13-5zM31 34l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" }),
        h("path", { fill: "none", stroke: "#98f5d5", "stroke-width": "2", "stroke-dasharray": "3 5", d: "M23 98C-10 70 66 35 118 42s78 32 36 50" }),
        h("g", { stroke: "#123c3a", "stroke-linejoin": "round", "stroke-width": "3" },
            h("path", { fill: "#57dabb", d: "M20 80l72 24 67-27-3 29-65 29-72-24z" }),
            h("path", { fill: "#fff2cb", d: "M22 90l69 23 65-26v11l-65 29-69-23z" }),
            h("path", { fill: "#ffbe57", d: "M18 76q35-4 73 21 25-23 69-24l4 12-73 29-76-26z" }),
            h("path", { fill: "#fff8e8", d: "M22 50q40-1 69 30 24-30 66-34l2 33q-35 2-68 28-36-26-70-25z" }),
            h("path", { fill: "none", d: "M91 80v27m-57-45q24 2 42 17M34 72q16 2 26 8m49-3q19-14 36-17m-31 25q14-10 27-12" })),
        h("path", { fill: "#79e4c0", d: "M91 68Q62 60 59 31q33 3 32 37M92 54q-2-33 24-43 5 28-24 43" }));
}
function Tutor({ item, choice }) {
    const [text, setText] = useState(""), [busy, setBusy] = useState(false);
    const [controller] = useState(() => new AbortController());
    useEffect(() => () => controller.abort(), [controller]);
    async function ask() {
        if (busy)
            return;
        setBusy(true);
        const prompt = ["Объясни по-русски в двух предложениях и дай один новый пример.",
            "Задание: " + item.prompt, "Выбранный вариант: " + choice, "Верный вариант: " + item.answer, "Основа: " + item.why].join("\n");
        const timeout = setTimeout(() => controller.abort(), 20000);
        try {
            const reply = await api("POST", "/ai/generate", { kind: "chat", prompt }, true, controller.signal);
            if (!reply.text?.trim())
                throw new Error();
            setText(reply.text.trim().slice(0, 1200));
        }
        catch {
            setText("ИИ сейчас недоступен. Пояснение к заданию приведено выше.");
        }
        finally {
            clearTimeout(timeout);
            setBusy(false);
        }
    }
    return h("div", { class: "ml-tutor" }, text ? h("p", { role: "status" }, text) : h(Fragment, null,
        h("button", { type: "button", class: "ml-soft", disabled: busy, onClick: ask }, busy ? "Ожидаем ответ…" : "Попросить пример у ИИ"),
        h("small", null, "\u041F\u043E \u043D\u0430\u0436\u0430\u0442\u0438\u044E \u0441\u0435\u0440\u0432\u0438\u0441 \u0418\u0418 \u043F\u043E\u043B\u0443\u0447\u0438\u0442 \u044D\u0442\u043E \u0437\u0430\u0434\u0430\u043D\u0438\u0435, \u0432\u0430\u0448 \u0432\u0430\u0440\u0438\u0430\u043D\u0442 \u0438 \u0440\u0430\u0437\u0431\u043E\u0440. \u0412\u043E\u0437\u043C\u043E\u0436\u0435\u043D \u0440\u0430\u0441\u0445\u043E\u0434 \u043B\u0438\u043C\u0438\u0442\u0430.")));
}
function Quiz({ lesson, owner, end }) {
    const [step, setStep] = useState(0), [answers, record] = useState([]);
    const [error, setError] = useState("");
    const item = lesson.items[step], choice = answers[step];
    const score = answers.filter((a, i) => lesson.items[i].answer === a).length;
    const [positions] = useState(() => lesson.items.map(() => Math.floor(Math.random() * 3)));
    const [speaking, speak] = useState(false);
    useEffect(() => () => { if (speaking)
        window.speechSynthesis?.cancel(); }, [speaking, step]);
    const options = item ? [...item.others] : [];
    if (item)
        options.splice(positions[step], 0, item.answer);
    function advance() {
        if (step === lesson.items.length - 1) {
            const msg = changeLearn(owner, { kind: "lesson", key: lesson.id, day: today(), score });
            if (msg) {
                setError(msg);
                return;
            }
        }
        speak(false);
        setStep(step + 1);
    }
    return h("section", { class: "ml-card ml-quiz" },
        h("div", { class: "ml-row" },
            h("button", { class: "ml-link", onClick: end }, "\u2039 \u041A \u043A\u0443\u0440\u0441\u0430\u043C"),
            h("small", null, item ? "Задание " + (step + 1) + " из 3" : "Урок завершён")),
        h("progress", { "aria-label": "\u041E\u0442\u0432\u0435\u0442\u044B", max: 3, value: answers.length }),
        item ? h("div", { key: step },
            h("h2", null, lesson.title),
            h("p", null, lesson.intro),
            h("h3", null, item.prompt),
            item.phrase && "speechSynthesis" in window && h("button", { class: "ml-soft", lang: "ru", disabled: speaking, onClick: () => {
                    const line = new SpeechSynthesisUtterance(item.phrase);
                    line.lang = "en-US";
                    line.rate = .86;
                    line.onend = line.onerror = () => speak(false);
                    speak(true);
                    speechSynthesis.speak(line);
                } }, speaking ? "Слушайте…" : "Послушать фразу"),
            h("div", { class: "ml-options" }, options.map(o => h("button", { key: o, disabled: !!choice, class: !choice ? "" : o === item.answer ? "correct" : o === choice ? "wrong" : "", onClick: () => record([...answers, o]) }, o))),
            choice && h("div", { class: "ml-feedback" },
                h("div", { role: "status" },
                    h("strong", null, choice === item.answer ? "Верно!" : "Правильный ответ — " + item.answer),
                    h("p", null, item.why)),
                item.phrase && h("button", { class: "ml-link", onClick: () => setError(changeLearn(owner, { kind: "word", value: item.phrase }) || "Фраза в словаре") }, "+ \u0424\u0440\u0430\u0437\u0443 \u0432 \u0441\u043B\u043E\u0432\u0430\u0440\u044C"),
                h(Tutor, { item: item, choice: choice }),
                h("button", { class: "ml-primary", onClick: () => { setError(""); advance(); } }, step === 2 ? "Завершить урок" : "Дальше →")),
            error && h("p", { role: "status" }, error)) : h(Fragment, null,
            h("h2", null,
                "\u0420\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442 \u00B7 ",
                score,
                " \u0438\u0437 3"),
            score === 3 ? h("p", null, "\u0412\u0441\u0435 \u043E\u0442\u0432\u0435\u0442\u044B \u0432\u0435\u0440\u043D\u044B. \u0423\u0440\u043E\u043A \u043F\u043E\u044F\u0432\u0438\u0442\u0441\u044F \u0432 \u043F\u043E\u0432\u0442\u043E\u0440\u0435\u043D\u0438\u0438 \u043F\u043E \u0440\u0430\u0441\u043F\u0438\u0441\u0430\u043D\u0438\u044E.") : h(Fragment, null,
                h("p", null, "\u0420\u0430\u0437\u0431\u0435\u0440\u0438\u0442\u0435 \u043E\u0448\u0438\u0431\u043A\u0438. \u0423\u0440\u043E\u043A \u0443\u0436\u0435 \u0434\u043E\u0441\u0442\u0443\u043F\u0435\u043D \u0434\u043B\u044F \u043F\u043E\u0432\u0442\u043E\u0440\u0435\u043D\u0438\u044F."),
                lesson.items.map((it, i) => it.answer !== answers[i] && h("p", { key: i },
                    h("b", null, it.prompt),
                    h("br", null),
                    it.answer,
                    ". ",
                    it.why))),
            h("button", { class: "ml-primary", onClick: end }, "\u041A \u043A\u0443\u0440\u0441\u0430\u043C")));
}
function Lab() {
    const [term, setTerm] = useState("бэкап"), [expanded, expand] = useState(false);
    const [member, role] = useState(false);
    const [pick, decide] = useState(""), [reversed, swap] = useState(false);
    const docs = [
        ["Резервная копия хранится семь дней.", "резервная копия", "бэкап"],
        ["Версии файла доступны тридцать дней.", "версии", "история версий"],
        ["Премии согласует директор.", "премии", "бонусы"]
    ];
    const correct = docs[1][0];
    const evidence = [docs[0][0], correct];
    if (reversed)
        evidence.reverse();
    const allowed = docs.filter((_, i) => i < 2 || member);
    const hits = allowed.filter(([, literal, synonym]) => term === literal || (expanded && term === synonym));
    return h("section", { class: "ml-card ml-lab" },
        h("h2", null, "\u041B\u0430\u0431\u043E\u0440\u0430\u0442\u043E\u0440\u0438\u044F \u043F\u043E\u0438\u0441\u043A\u0430"),
        h("p", null, "\u041C\u0438\u043D\u0438\u0430\u0442\u044E\u0440\u043D\u044B\u0439 \u043F\u0440\u0438\u043C\u0435\u0440 \u0441 \u0432\u044B\u043C\u044B\u0448\u043B\u0435\u043D\u043D\u044B\u043C\u0438 \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u0430\u043C\u0438. \u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u00AB\u0431\u044D\u043A\u0430\u043F\u00BB \u0438 \u0432\u043A\u043B\u044E\u0447\u0438\u0442\u0435 \u0441\u043B\u043E\u0432\u0430\u0440\u044C. \u0417\u0430\u0442\u0435\u043C \u043F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0437\u0430\u043F\u0440\u043E\u0441 \u00AB\u0431\u043E\u043D\u0443\u0441\u044B\u00BB \u043E\u0442 \u043B\u0438\u0446\u0430 \u0433\u043E\u0441\u0442\u044F \u0438 \u0441\u043E\u0442\u0440\u0443\u0434\u043D\u0438\u043A\u0430."),
        h("label", null,
            "\u0417\u0430\u043F\u0440\u043E\u0441",
            h("select", { value: term, onChange: e => setTerm(e.currentTarget.value) }, docs.flatMap(d => d.slice(1)).map(v => h("option", { key: v }, v)))),
        h("label", null,
            h("input", { type: "checkbox", checked: expanded, onChange: e => expand(e.currentTarget.checked) }),
            " \u0423\u0447\u0438\u0442\u044B\u0432\u0430\u0442\u044C \u0441\u0438\u043D\u043E\u043D\u0438\u043C\u044B"),
        h("label", null,
            h("input", { type: "checkbox", checked: member, onChange: e => role(e.currentTarget.checked) }),
            " \u0420\u043E\u043B\u044C \u0441\u043E\u0442\u0440\u0443\u0434\u043D\u0438\u043A\u0430 \u043E\u0442\u0434\u0435\u043B\u0430 \u043A\u0430\u0434\u0440\u043E\u0432"),
        h("div", { role: "status", class: "ml-feedback" },
            h("b", null,
                "\u0420\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u043E \u0434\u043E\u043A\u0443\u043C\u0435\u043D\u0442\u043E\u0432 \u00B7 ",
                allowed.length),
            hits.length ? hits.map(([t]) => h("p", { key: t }, t)) : h("p", null, "\u041F\u043E\u0434\u0445\u043E\u0434\u044F\u0449\u0438\u0445 \u0438\u0441\u0442\u043E\u0447\u043D\u0438\u043A\u043E\u0432 \u043D\u0435\u0442. \u041E\u0441\u043D\u043E\u0432\u0430\u043D\u0438\u0439 \u0434\u043B\u044F \u043E\u0442\u0432\u0435\u0442\u0430 \u043D\u0435\u0434\u043E\u0441\u0442\u0430\u0442\u043E\u0447\u043D\u043E.")),
        h("small", null, "\u0417\u0434\u0435\u0441\u044C \u0441\u0440\u0430\u0432\u043D\u0438\u0432\u0430\u044E\u0442\u0441\u044F \u0444\u0440\u0430\u0437\u044B \u0438 \u0438\u0445 \u0441\u0438\u043D\u043E\u043D\u0438\u043C\u044B. \u041D\u0430\u0441\u0442\u043E\u044F\u0449\u0438\u0435 \u043F\u0440\u0430\u0432\u0430 \u0434\u043E\u0441\u0442\u0443\u043F\u0430 \u043F\u0440\u043E\u0432\u0435\u0440\u044F\u0435\u0442 \u0441\u0435\u0440\u0432\u0435\u0440. \u0417\u0430\u043F\u0440\u043E\u0441\u044B \u0438\u0437 \u043F\u0440\u0438\u043C\u0435\u0440\u0430 \u043E\u0441\u0442\u0430\u044E\u0442\u0441\u044F \u0432 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435."),
        h("h3", null, "\u041C\u043E\u0436\u043D\u043E \u043B\u0438 \u0434\u043E\u0432\u0435\u0440\u044F\u0442\u044C \u043F\u0435\u0440\u0432\u043E\u0439 \u0446\u0438\u0442\u0430\u0442\u0435?"),
        h("p", null, "\u0421\u043A\u043E\u043B\u044C\u043A\u043E \u0434\u043D\u0435\u0439 \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u0432\u0435\u0440\u0441\u0438\u0438 \u0444\u0430\u0439\u043B\u0430? \u0412\u044B\u0431\u0435\u0440\u0438\u0442\u0435 \u0444\u0440\u0430\u0437\u0443, \u043A\u043E\u0442\u043E\u0440\u0430\u044F \u043E\u0442\u0432\u0435\u0447\u0430\u0435\u0442 \u043D\u0430 \u0432\u043E\u043F\u0440\u043E\u0441."),
        h("div", { class: "ml-options" }, evidence.map(t => h("button", { key: t, class: pick === t ? (t === correct ? "correct" : "wrong") : "", onClick: () => decide(t) }, t))),
        h("button", { class: "ml-soft", onClick: () => { swap(!reversed); decide(""); } }, "\u041F\u043E\u043C\u0435\u043D\u044F\u0442\u044C \u043F\u043E\u0440\u044F\u0434\u043E\u043A"),
        pick && h("p", { role: "status" }, pick === correct ? "Верно. В этой фразе указан срок для версий файла." : "Это подлинная цитата о резервной копии. Вопрос был о версиях файла."),
        h("details", null,
            h("summary", null, "\u0427\u0442\u043E \u043F\u043E\u043A\u0430\u0437\u0430\u043B \u043B\u043E\u043A\u0430\u043B\u044C\u043D\u044B\u0439 \u043E\u043F\u044B\u0442 \u0441 \u043C\u043E\u0434\u0435\u043B\u044C\u044E"),
            h("p", null, "\u0412 \u043B\u043E\u043A\u0430\u043B\u044C\u043D\u043E\u043C \u043E\u043F\u044B\u0442\u0435 Qwen2.5 Coder 0.5B \u0432\u044B\u0431\u0438\u0440\u0430\u043B\u0430 \u043D\u043E\u043C\u0435\u0440 \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442\u0430. \u0412 \u0442\u0440\u0451\u0445 \u0432\u043E\u043F\u0440\u043E\u0441\u0430\u0445 \u0441 \u0434\u0432\u0443\u043C\u044F \u0432\u0430\u0440\u0438\u0430\u043D\u0442\u0430\u043C\u0438 \u043E\u043D\u0430 \u0434\u0430\u043B\u0430 \u0442\u0440\u0438 \u043F\u0440\u0430\u0432\u0438\u043B\u044C\u043D\u044B\u0445 \u043E\u0442\u0432\u0435\u0442\u0430. \u041F\u043E\u0441\u043B\u0435 \u043F\u0435\u0440\u0435\u0441\u0442\u0430\u043D\u043E\u0432\u043A\u0438 \u0444\u0440\u0430\u0433\u043C\u0435\u043D\u0442\u043E\u0432 \u0432\u0441\u0435 \u0442\u0440\u0438 \u043E\u0442\u0432\u0435\u0442\u0430 \u043E\u043A\u0430\u0437\u0430\u043B\u0438\u0441\u044C \u043E\u0448\u0438\u0431\u043E\u0447\u043D\u044B\u043C\u0438."),
            h("p", null, "\u041F\u0440\u043E\u0432\u0435\u0440\u044F\u0439\u0442\u0435 \u0441\u043C\u044B\u0441\u043B \u0446\u0438\u0442\u0430\u0442\u044B \u0438 \u043C\u0435\u043D\u044F\u0439\u0442\u0435 \u043F\u043E\u0440\u044F\u0434\u043E\u043A \u0438\u0441\u0442\u043E\u0447\u043D\u0438\u043A\u043E\u0432 \u043F\u0440\u0438 \u043E\u0446\u0435\u043D\u043A\u0435. \u042D\u0442\u043E \u0440\u0435\u0437\u0443\u043B\u044C\u0442\u0430\u0442\u044B \u043D\u0435\u0431\u043E\u043B\u044C\u0448\u043E\u0433\u043E \u043E\u043F\u044B\u0442\u0430 \u0441 \u0432\u044B\u043C\u044B\u0448\u043B\u0435\u043D\u043D\u044B\u043C\u0438 \u0434\u0430\u043D\u043D\u044B\u043C\u0438.")));
}
function Vocabulary({ owner, words }) {
    const [value, edit] = useState(""), [msg, say] = useState("");
    return h("section", { class: "ml-card" },
        h("h2", null,
            "\u041C\u043E\u0439 \u0441\u043B\u043E\u0432\u0430\u0440\u044C \u00B7 ",
            words.length,
            " \u0438\u0437 300"),
        h("p", null, "\u0421\u043E\u0445\u0440\u0430\u043D\u044F\u0439\u0442\u0435 \u0441\u043B\u043E\u0432\u0430 \u0438\u0437 \u043F\u0435\u0441\u0435\u043D, \u0441\u0443\u0431\u0442\u0438\u0442\u0440\u043E\u0432 \u0438\u043B\u0438 \u0434\u043E\u0431\u0430\u0432\u043B\u044F\u0439\u0442\u0435 \u0441\u0432\u043E\u0438 \u0444\u0440\u0430\u0437\u044B. \u0421\u043B\u043E\u0432\u0430\u0440\u044C \u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F \u0432 \u043F\u0440\u043E\u0444\u0438\u043B\u0435 \u0438 \u0432 \u044D\u0442\u043E\u043C \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435."),
        h("form", { class: "ml-row", onSubmit: e => {
                e.preventDefault();
                const result = changeLearn(owner, { kind: "word", value: value.trim() });
                say(result || "Добавлено");
                if (!result)
                    edit("");
            } },
            h("input", { maxLength: 80, "aria-label": "\u0421\u043B\u043E\u0432\u043E \u0438\u043B\u0438 \u0444\u0440\u0430\u0437\u0430", placeholder: "\u0421\u043B\u043E\u0432\u043E \u0438\u043B\u0438 \u0444\u0440\u0430\u0437\u0430", value: value, onInput: e => edit(e.currentTarget.value) }),
            h("button", { class: "ml-primary", disabled: !value.trim() }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C")),
        h("small", { role: "status" }, msg),
        words.map(w => h("div", { key: w, class: "ml-word" },
            h("span", null, w),
            h("button", { class: "ml-link", "aria-label": "Удалить " + w, onClick: () => say(changeLearn(owner, { kind: "remove", value: w }) || "Удалено") }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C"))),
        h("div", { class: "ml-row" },
            h("a", { href: "/music" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043C\u0443\u0437\u044B\u043A\u0443"),
            h("a", { href: "/videos" }, "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u0432\u0438\u0434\u0435\u043E")));
}
const tabs = ["AI Engineer", "Английский", "Лаборатория", "Словарь"];
export function LearnPage({ userId }) {
    const [tab, select] = useState(0), [lesson, start] = useState(null);
    const [data, setData] = useState(() => readLearn(userId));
    const [message, say] = useState("");
    useEffect(() => {
        function update() { setData(readLearn(userId)); }
        function refresh() { refreshLearn(userId); }
        window.addEventListener(notice, update);
        window.addEventListener("online", refresh);
        window.addEventListener("storage", update);
        window.addEventListener("focus", refresh);
        refresh();
        return () => {
            window.removeEventListener(notice, update);
            window.removeEventListener("online", refresh);
            window.removeEventListener("storage", update);
            window.removeEventListener("focus", refresh);
        };
    }, [userId]);
    const p = data.profile, course = tab === 1 ? english : engineering;
    const complete = course.filter(l => p.lessons[l.id]?.best === 3).length;
    const repeat = course.filter(l => p.lessons[l.id] && due(p.lessons[l.id]));
    const next = repeat[0] ?? course.find(l => !p.lessons[l.id]) ?? course[0];
    const days = streak(p.days), own = p.days.filter(d => d >= shift(today(), -6) && d <= today()).length;
    const total = own + data.friendDays;
    const badges = [p.days.length > 0 && "Первый урок", days >= 3 && "Три дня подряд", p.words.length >= 5 && "Пять слов",
        engineering.every(l => p.lessons[l.id]?.best === 3) && "Знаток RAG", english.every(l => p.lessons[l.id]?.best === 3) && "Английский старт"].filter(Boolean);
    function open(l) { start(l); window.scrollTo(0, 0); }
    return h("div", { class: "ml" },
        h("div", { class: "ml-row ml-head" },
            h("h1", null, "Mango Learn"),
            h("span", null,
                "\u0421\u0435\u0440\u0438\u044F \u00B7 ",
                days,
                " \u0434\u043D.")),
        lesson ? h(Quiz, { lesson: lesson, owner: userId, end: () => open(null) }) : h(Fragment, null,
            h("div", { class: "ml-tabs" }, tabs.map((t, i) => h("button", { key: t, "aria-pressed": tab === i, onClick: () => select(i) }, t))),
            tab === 3 ? h(Vocabulary, { owner: userId, words: p.words }) : tab === 2 ? h(Lab, null) : h(Fragment, null,
                h("section", { class: "ml-hero" },
                    h(Books, null),
                    h("small", null, tab === 0 ? "AI ENGINEER  /  RAG И LLM" : "АНГЛИЙСКИЙ  /  A1"),
                    h("h2", null, next.title),
                    h("p", null, "3 \u0437\u0430\u0434\u0430\u043D\u0438\u044F \u00B7 \u043E\u043A\u043E\u043B\u043E 3 \u043C\u0438\u043D\u0443\u0442"),
                    h("button", { class: "ml-primary", onClick: () => open(next) },
                        repeat.length ? "Повторить урок" : complete === course.length ? "Пройти ещё раз" : complete ? "Продолжить" : "Начать урок",
                        " \u2192")),
                h("section", { class: "ml-card" },
                    h("div", { class: "ml-row" },
                        h("h2", null, "\u041F\u0440\u043E\u0433\u0440\u0430\u043C\u043C\u0430 \u043A\u0443\u0440\u0441\u0430"),
                        h("b", null,
                            complete,
                            " \u0438\u0437 ",
                            course.length)),
                    h("progress", { max: course.length, value: complete, "aria-label": "\u041E\u0441\u0432\u043E\u0435\u043D\u043E \u0443\u0440\u043E\u043A\u043E\u0432" }),
                    course.map((l, i) => {
                        const r = p.lessons[l.id];
                        return h("button", { class: "ml-unit", key: l.id, onClick: () => open(l) },
                            h("span", { class: r?.best === 3 ? "done" : "" }, r?.best === 3 ? "✓" : String(i + 1).padStart(2, "0")),
                            h("span", null,
                                l.title,
                                h("small", null, r ? ("Лучший результат " + r.best + "/3" + (due(r) ? " · Повторить" : "")) : "3 задания")),
                            h("b", null, "\u203A"));
                    }))),
            h("section", { class: "ml-card" },
                h("h2", null, "\u0412\u043C\u0435\u0441\u0442\u0435 \u0441 \u0434\u0440\u0443\u0437\u044C\u044F\u043C\u0438"),
                h("p", null, "\u041D\u0430\u0431\u0435\u0440\u0438\u0442\u0435 10 \u0443\u0447\u0435\u0431\u043D\u044B\u0445 \u0434\u043D\u0435\u0439 \u0437\u0430 \u043F\u043E\u0441\u043B\u0435\u0434\u043D\u0438\u0435 7 \u0434\u043D\u0435\u0439. \u0423 \u043A\u0430\u0436\u0434\u043E\u0433\u043E \u0443\u0447\u0430\u0441\u0442\u043D\u0438\u043A\u0430 \u0437\u0430\u0441\u0447\u0438\u0442\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u043E\u0434\u0438\u043D \u0434\u0435\u043D\u044C \u0432 \u0441\u0443\u0442\u043A\u0438 \u043F\u043E UTC."),
                h("label", { class: "ml-toggle" },
                    h("input", { type: "checkbox", checked: p.team, onChange: e => say(changeLearn(userId, { kind: "team", value: e.currentTarget.checked })) }),
                    "\u0423\u0447\u0438\u0442\u044B\u0432\u0430\u0442\u044C \u043C\u043E\u0438 \u0434\u043D\u0438 \u0432 \u043E\u0431\u0449\u0435\u0439 \u0441\u0443\u043C\u043C\u0435 \u0432\u0437\u0430\u0438\u043C\u043D\u044B\u0445 \u0434\u0440\u0443\u0437\u0435\u0439"),
                p.team && h("p", null,
                    h("b", null, total >= 10 ? "Цель достигнута!" : total + " из 10"),
                    " \u00B7 \u0412\u0430\u0448 \u0432\u043A\u043B\u0430\u0434 ",
                    own,
                    " \u00B7 \u0414\u0440\u0443\u0437\u044C\u044F ",
                    data.friendDays),
                message && h("small", { role: "alert" }, message),
                h("h3", null, "\u0414\u043E\u0441\u0442\u0438\u0436\u0435\u043D\u0438\u044F"),
                h("div", { class: "ml-badges" }, badges.length ? badges.map(b => h("span", { key: String(b) },
                    "\u2726 ",
                    b)) : h("small", null, "\u0417\u0430\u0432\u0435\u0440\u0448\u0438\u0442\u0435 \u0443\u0440\u043E\u043A, \u0447\u0442\u043E\u0431\u044B \u043F\u043E\u043B\u0443\u0447\u0438\u0442\u044C \u043F\u0435\u0440\u0432\u044B\u0439 \u0437\u043D\u0430\u0447\u043E\u043A.")))),
        h("div", { class: "ml-row ml-sync" },
            h("small", { role: "status" }, data.message),
            h("button", { class: "ml-link", onClick: () => refreshLearn(userId) }, "\u0421\u0438\u043D\u0445\u0440\u043E\u043D\u0438\u0437\u0438\u0440\u043E\u0432\u0430\u0442\u044C")));
}

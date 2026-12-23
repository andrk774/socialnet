import { h, Fragment } from "../vendor/preact/index.js";
import { useState, useRef, useEffect } from "../vendor/preact/hooks.js";
import { builderPrompt, generateDraft, projectType, examplePlan } from "./assistant-builder.js";
import { useAITextAvailable } from "./ai-availability.js";
import { get, post } from "./api.js";
import { ErrorLine, useLoad } from "./ui.js";
import { MiniRuntime } from "./miniruntime.js";
import { AppPreviews, PreviewFileUpload } from "./apppreviews.js";
import { codeBytes, defaultHostingLimits } from "./hostedpackage.js";
const css = `*{box-sizing:border-box}body{margin:0;padding:24px;font:17px system-ui;background:#f1f5fa;color:#18283d}main{max-width:480px;margin:auto;background:white;padding:24px;border-radius:20px}input,button{font:inherit;padding:12px;margin:6px 0;border-radius:10px;border:1px solid #b8c8dd}input{width:100%}button{background:#1677ef;color:white;cursor:pointer}output{display:block;font-size:24px;padding:18px 0}`;
const templates = {
    ui: { name: "Расходы вместе · React + UI", kind: "miniapp", category: "Инструменты", code: { html: "", css: "", js: "" }, packageUrl: "/static/downloads/ui-pilot.json" },
    calculator: { name: "Калькулятор", kind: "miniapp", category: "Инструменты", code: { css, html: '<main><h1>Калькулятор</h1><label>Первое число<input id="a" type="number" value="12"></label><label>Второе число<input id="b" type="number" value="3"></label><div><button data-op="+">+</button> <button data-op="-">−</button> <button data-op="*">×</button> <button data-op="/">÷</button></div><output id="result" aria-live="polite">Выберите действие</output></main>', js: `document.querySelectorAll('[data-op]').forEach(button=>button.onclick=()=>{const x=document.getElementById('a'),y=document.getElementById('b'),out=document.getElementById('result');if(!x.value||!y.value){out.textContent='Введите оба числа';return}const a=Number(x.value),b=Number(y.value),op=button.dataset.op;if(op==='/'&&b===0){out.textContent='На ноль делить нельзя';return}const result=op==='+'?a+b:op==='-'?a-b:op==='*'?a*b:a/b;out.textContent=Number.isFinite(result)?String(result):'Число вне диапазона'});` } },
    game: { name: "Угадай число", kind: "game", category: "Головоломки", code: { css, html: '<main><h1>Угадай число</h1><p>Загадано число от 1 до 100.</p><form id="game"><label>Ваш вариант<input id="guess" type="number" min="1" max="100" required></label><button>Проверить</button> <button id="reset" type="button">Новая игра</button></form><output id="result" aria-live="polite">Удачи!</output></main>', js: `let target=1+Math.floor(Math.random()*100),tries=0;const out=document.getElementById('result');document.getElementById('game').onsubmit=e=>{e.preventDefault();const value=Number(document.getElementById('guess').value);if(!Number.isInteger(value)||value<1||value>100){out.textContent='Введите целое число от 1 до 100';return}tries++;out.textContent=value===target?'Победа! Попыток: '+tries:value<target?'Загаданное число больше':'Загаданное число меньше'};document.getElementById('reset').onclick=()=>{target=1+Math.floor(Math.random()*100);tries=0;document.getElementById('guess').value='';out.textContent='Загадано новое число'};` } },
    blank: { name: "Моё приложение", kind: "miniapp", category: "Другое", code: { css, html: '<main><h1>Моё приложение</h1><p id="message">HTML, CSS и JavaScript работают здесь.</p><button id="hello">Нажмите</button></main>', js: `document.getElementById('hello').onclick=()=>{document.getElementById('message').textContent='Привет из вашего приложения!'};` } }
};
export function HostedCreate({ onCreated, onCancel }) {
    const [template, setTemplate] = useState("calculator"), [name, setName] = useState("Калькулятор"), [busy, setBusy] = useState(false), [error, setError] = useState(null), [uploaded, setUploaded] = useState(null);
    const aiAvailable = useAITextAvailable();
    const [describe, setDescribe] = useState(false), [prompt, setPrompt] = useState(""), [generated, setGenerated] = useState(null);
    const [building, setBuilding] = useState(false), [problem, setProblem] = useState("");
    const request = useRef(0);
    const [fromExample, setFromExample] = useState(false);
    const [imported, setImported] = useState(false);
    const samplePlan = examplePlan(prompt);
    function downloadPlan() {
        if (!reviewed)
            return;
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([JSON.stringify(reviewed.plan, null, 2)], { type: "application/json" }));
        link.download = "Mango-Mini-App.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    }
    async function importPlan(file) {
        if (building || busy || generated && !confirm("Заменить текущий проект данными из файла?"))
            return;
        const id = ++request.current;
        setBuilding(true);
        setProblem("");
        try {
            if (file.size > 48000)
                throw Error();
            const draft = generateDraft(await file.text());
            if (id !== request.current)
                return;
            setPrompt("");
            loadDraft(draft, false);
            setImported(true);
        }
        catch {
            if (id === request.current)
                setProblem("Проверьте формат JSON и поля проекта. Нужны название, тип и не менее трёх разных элементов.");
        }
        finally {
            if (id === request.current)
                setBuilding(false);
        }
    }
    function moveEntry(index, offset) {
        const next = entries.slice();
        const item = next.splice(index, 1)[0];
        if (offset)
            next.splice(index + offset, 0, item);
        setEntries(next);
    }
    function loadDraft(draft, example) {
        setGenerated(draft);
        setEntries(draft.plan.items);
        setName(draft.plan.title);
        setImported(false);
        setFromExample(example);
        setProblem("");
        setError(null);
    }
    const [entries, setEntries] = useState([]);
    function editItem(index, part, text) {
        if (!generated)
            return;
        const updated = entries.slice();
        if (generated.plan.type === "quiz" || generated.plan.type === "learn") {
            const fields = updated[index].split("|");
            fields[part] = text.replace(/\|/g, "");
            updated[index] = fields.join("|");
        }
        else
            updated[index] = text;
        setEntries(updated);
    }
    let reviewed = null;
    if (describe && generated) {
        try {
            reviewed = generateDraft(JSON.stringify({ title: name.trim(), type: generated.plan.type, items: entries }));
        }
        catch { /* Keep partially edited values until each field is valid. */ }
    }
    useEffect(() => () => { request.current++; }, []);
    function switchMode(value) {
        request.current++;
        setDescribe(value);
        setBuilding(false);
        setProblem("");
        setError(null);
        setName(value ? generated?.plan.title || "" : uploaded ? "Моё приложение" : templates[template].name);
    }
    async function build() {
        if (!aiAvailable || building || busy || prompt.trim().length < 4)
            return;
        const id = ++request.current;
        setBuilding(true);
        setProblem("");
        setError(null);
        try {
            const result = await post("/ai/generate", { kind: "chat", prompt: builderPrompt(prompt) });
            if (request.current !== id)
                return;
            const draft = generateDraft(result.text);
            if (draft.plan.type !== projectType(prompt))
                throw Error("invalid type");
            loadDraft(draft, false);
        }
        catch (e) {
            if (request.current === id)
                setProblem(e instanceof SyntaxError || (e instanceof Error && /^(invalid |duplicates)/.test(e.message))
                    ? "ИИ вернул неполный проект или повторы. Уточните тему и попробуйте ещё раз."
                    : "Не удалось создать проект. Проверьте доступ к ИИ или выберите обычный шаблон.");
        }
        finally {
            if (request.current === id)
                setBuilding(false);
        }
    }
    return h("form", { class: "stack", onSubmit: async (e) => { e.preventDefault(); if (busy || building || (describe && !reviewed))
            return; setBusy(true); setError(null); try {
            const t = templates[template];
            let code = describe ? reviewed.code : uploaded || t.code;
            if (!describe && !uploaded && t.packageUrl) {
                const response = await fetch(t.packageUrl);
                if (!response.ok)
                    throw new Error("Не удалось загрузить шаблон. Попробуйте ещё раз.");
                code = await response.json();
            }
            const app = await post("/app-directory/hosted", { name: name.trim(), kind: describe ? generated.kind : t.kind, category: describe ? generated.category : t.category, hosted_code: code });
            onCreated(app.id);
        }
        catch (e) {
            setError(e);
        }
        finally {
            setBusy(false);
        } } },
        h("h1", null, "\u041F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u0441\u043E \u0441\u0432\u043E\u0438\u043C JavaScript"),
        h("p", null, "\u041A\u043E\u0434 \u0445\u0440\u0430\u043D\u0438\u0442\u0441\u044F \u0432 SocialNet. \u0421\u0432\u043E\u0439 \u0441\u0435\u0440\u0432\u0435\u0440 \u0438 \u0430\u0434\u0440\u0435\u0441 \u0441\u0430\u0439\u0442\u0430 \u043D\u0435 \u043D\u0443\u0436\u043D\u044B. \u041D\u0430\u0447\u043D\u0438\u0442\u0435 \u0441 \u0448\u0430\u0431\u043B\u043E\u043D\u0430, \u0438\u0437\u043C\u0435\u043D\u0438\u0442\u0435 \u043A\u043E\u0434 \u0438 \u043E\u043F\u0443\u0431\u043B\u0438\u043A\u0443\u0439\u0442\u0435 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u0432 \u043A\u0430\u0442\u0430\u043B\u043E\u0433\u0435."),
        h(ErrorLine, { error: error }),
        h("div", { class: "row", role: "group", "aria-label": "\u0421\u043F\u043E\u0441\u043E\u0431 \u0441\u043E\u0437\u0434\u0430\u043D\u0438\u044F" },
            h("button", { type: "button", disabled: busy, "aria-pressed": !describe, class: !describe ? "primary" : "", onClick: () => { if (describe)
                    switchMode(false); } }, "\u0428\u0430\u0431\u043B\u043E\u043D \u0438\u043B\u0438 \u0444\u0430\u0439\u043B\u044B"),
            h("button", { type: "button", disabled: busy, "aria-pressed": describe, class: describe ? "primary" : "", onClick: () => { if (!describe)
                    switchMode(true); } }, "\u0421\u043E\u0437\u0434\u0430\u0442\u044C \u0441 \u0418\u0418")),
        describe ? h("section", { class: "stack" },
            h("h2", null, "\u041F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u0435 \u043F\u043E \u043E\u043F\u0438\u0441\u0430\u043D\u0438\u044E"),
            h("p", null, "\u041E\u043F\u0438\u0448\u0438\u0442\u0435 \u0447\u0435\u043A-\u043B\u0438\u0441\u0442, \u0438\u0433\u0440\u0443 \u043D\u0430 \u043F\u0430\u043C\u044F\u0442\u044C, \u0443\u0447\u0435\u0431\u043D\u044B\u0435 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0438 \u0438\u043B\u0438 \u0432\u0438\u043A\u0442\u043E\u0440\u0438\u043D\u0443. \u0410\u0441\u0441\u0438\u0441\u0442\u0435\u043D\u0442\u0443 \u043E\u0442\u043F\u0440\u0430\u0432\u0438\u0442\u0441\u044F \u0442\u043E\u043B\u044C\u043A\u043E \u044D\u0442\u043E \u043E\u043F\u0438\u0441\u0430\u043D\u0438\u0435. \u041D\u0435 \u0432\u0432\u043E\u0434\u0438\u0442\u0435 \u043B\u0438\u0447\u043D\u044B\u0435 \u0434\u0430\u043D\u043D\u044B\u0435."),
            h("div", { class: "row" }, ["Чек-лист для поездки на озеро", "Игра на память с планетами", "Викторина о животных", "Учебные карточки для поездки"].map(sample => h("button", { type: "button", disabled: busy || building, onClick: () => { setPrompt(sample); setGenerated(null); setName(""); setProblem(""); } }, sample))),
            h("label", null,
                "\u041E\u043F\u0438\u0441\u0430\u043D\u0438\u0435 \u043F\u0440\u043E\u0435\u043A\u0442\u0430",
                h("textarea", { value: prompt, rows: 4, maxLength: 700, disabled: busy || building, onInput: e => {
                        setPrompt(e.currentTarget.value);
                        setGenerated(null);
                        setName("");
                        setProblem("");
                    } })),
            !aiAvailable && h("p", { role: "status" }, "\u0414\u043B\u044F \u0433\u0435\u043D\u0435\u0440\u0430\u0446\u0438\u0438 \u043D\u0443\u0436\u0435\u043D \u0434\u043E\u0441\u0442\u0443\u043F \u043A \u0442\u0435\u043A\u0441\u0442\u043E\u0432\u043E\u043C\u0443 \u0418\u0418 SocialNet. \u041E\u0431\u044B\u0447\u043D\u044B\u0435 \u0448\u0430\u0431\u043B\u043E\u043D\u044B \u0434\u043E\u0441\u0442\u0443\u043F\u043D\u044B \u0431\u0435\u0437 \u043D\u0435\u0433\u043E."),
            h("button", { type: "button", class: "primary", disabled: !aiAvailable || busy || building || prompt.trim().length < 4, onClick: build }, building ? "Готовим проект…" : generated && !fromExample ? "Другой вариант" : "Собрать по описанию"),
            h("label", null,
                "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u043B\u0430\u043D \u0438\u0437 \u0444\u0430\u0439\u043B\u0430 JSON",
                h("input", { type: "file", accept: ".json,application/json", disabled: busy || building, onChange: e => {
                        const file = e.currentTarget.files?.[0];
                        e.currentTarget.value = "";
                        if (file)
                            void importPlan(file);
                    } })),
            problem && h("p", { role: "alert" }, problem),
            (!generated || problem) && h("button", { type: "button", disabled: busy || building, onClick: () => loadDraft(generateDraft(JSON.stringify(samplePlan)), true) },
                "\u041E\u0442\u043A\u0440\u044B\u0442\u044C \u043F\u0440\u0438\u043C\u0435\u0440 \u00AB",
                samplePlan.title,
                "\u00BB \u0431\u0435\u0437 \u0418\u0418"),
            generated && h("section", { class: "stack" },
                h("h3", null, name || "Ваш проект"),
                h("p", { role: "status" }, imported ? "План открыт на устройстве. Внешний код из файла не используется." : fromExample ? "Загружен готовый пример. Описание не отправлялось при его выборе." : "Проект подготовлен с помощью ИИ."),
                h("p", null, { list: "Чек-лист с отметками и прогрессом", pairs: "Игра на память с подсчётом ходов", quiz: "Викторина с перемешиванием ответов", learn: "Учебные карточки с повторением" }[generated.plan.type]),
                h("ol", null, entries.map((item, i) => h("li", { key: i },
                    generated.plan.type === "learn" ?
                        h("fieldset", { class: "stack" },
                            h("legend", null,
                                "\u041A\u0430\u0440\u0442\u043E\u0447\u043A\u0430 ",
                                i + 1),
                            item.split("|").map((field, j) => h("label", { key: j },
                                j ? "Объяснение" : "Термин",
                                h("input", { value: field, maxLength: j ? 130 : 60, disabled: busy || building, required: true, onInput: e => editItem(i, j, e.currentTarget.value) }))))
                        : generated.plan.type === "quiz"
                            ? h("fieldset", { class: "stack" },
                                h("legend", null,
                                    "\u0412\u043E\u043F\u0440\u043E\u0441 ",
                                    i + 1),
                                item.split("|").map((field, j) => h("label", { key: j },
                                    ["Вопрос", "Верный ответ", "Вариант 2", "Вариант 3"][j],
                                    h("input", { value: field, maxLength: j === 0 ? 160 : 60, disabled: busy || building, required: true, onInput: e => editItem(i, j, e.currentTarget.value) }))))
                            : h("label", null,
                                generated.plan.type === "pairs" ? "Карточка" : "Пункт",
                                " ",
                                i + 1,
                                h("input", { value: item, maxLength: generated.plan.type === "pairs" ? 18 : 130, disabled: busy || building, required: true, onInput: e => editItem(i, 0, e.currentTarget.value) })),
                    h("div", { class: "row" },
                        h("button", { type: "button", disabled: busy || building || !i, "aria-label": "Выше · " + (i + 1), onClick: () => moveEntry(i, -1) }, "\u2191"),
                        h("button", { type: "button", disabled: busy || building || i === entries.length - 1, "aria-label": "Ниже · " + (i + 1), onClick: () => moveEntry(i, 1) }, "\u2193"),
                        h("button", { type: "button", disabled: busy || building || entries.length <= 3, "aria-label": "Удалить · " + (i + 1), onClick: () => moveEntry(i, 0) }, "\u0423\u0434\u0430\u043B\u0438\u0442\u044C"))))),
                h("div", { class: "row" },
                    h("button", { type: "button", disabled: busy || building || entries.length >= (generated.plan.type === "list" ? 10 : 8), onClick: () => setEntries([...entries, generated.plan.type === "quiz" ? "|||" : generated.plan.type === "learn" ? "|" : ""]) }, "\u0414\u043E\u0431\u0430\u0432\u0438\u0442\u044C \u044D\u043B\u0435\u043C\u0435\u043D\u0442"),
                    h("button", { type: "button", disabled: busy || building || !reviewed, onClick: downloadPlan }, "\u0421\u043A\u0430\u0447\u0430\u0442\u044C \u043F\u043B\u0430\u043D JSON")),
                !reviewed && h("p", { role: "alert" }, "\u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u043D\u0430\u0437\u0432\u0430\u043D\u0438\u0435 \u0438 \u0437\u0430\u043F\u043E\u043B\u043D\u0438\u0442\u0435 \u0432\u0441\u0435 \u043F\u043E\u043B\u044F. \u0423\u0431\u0435\u0440\u0438\u0442\u0435 \u043F\u043E\u0432\u0442\u043E\u0440\u044B \u0438 \u0443\u0433\u043B\u043E\u0432\u044B\u0435 \u0441\u043A\u043E\u0431\u043A\u0438. \u0412\u0430\u0440\u0438\u0430\u043D\u0442\u044B \u043E\u0442\u0432\u0435\u0442\u0430 \u0434\u043E\u043B\u0436\u043D\u044B \u0440\u0430\u0437\u043B\u0438\u0447\u0430\u0442\u044C\u0441\u044F."),
                h("p", { class: "hint" }, "\u041F\u0440\u043E\u0432\u0435\u0440\u044C\u0442\u0435 \u0444\u0430\u043A\u0442\u044B. \u041F\u043E\u0441\u043B\u0435 \u0441\u043E\u0445\u0440\u0430\u043D\u0435\u043D\u0438\u044F \u0447\u0435\u0440\u043D\u043E\u0432\u0438\u043A \u043C\u043E\u0436\u043D\u043E \u0437\u0430\u043F\u0443\u0441\u0442\u0438\u0442\u044C \u0438 \u043E\u0442\u0440\u0435\u0434\u0430\u043A\u0442\u0438\u0440\u043E\u0432\u0430\u0442\u044C. \u041F\u0443\u0431\u043B\u0438\u043A\u0430\u0446\u0438\u044F \u0432\u044B\u043F\u043E\u043B\u043D\u044F\u0435\u0442\u0441\u044F \u043E\u0442\u0434\u0435\u043B\u044C\u043D\u043E."))) : h(Fragment, null,
            h("label", null,
                "\u0428\u0430\u0431\u043B\u043E\u043D",
                h("select", { value: template, onChange: e => { setTemplate(e.currentTarget.value); setName(templates[e.currentTarget.value].name); setUploaded(null); } }, Object.entries(templates).map(([id, t]) => h("option", { value: id }, t.name)))),
            h(PreviewFileUpload, { onLoaded: code => { setUploaded(code); setName("Моё приложение"); } }),
            uploaded && h(Fragment, null,
                h("p", { role: "status" }, "\u0411\u0443\u0434\u0435\u0442 \u0441\u043E\u0437\u0434\u0430\u043D \u0447\u0435\u0440\u043D\u043E\u0432\u0438\u043A \u0438\u0437 \u0432\u0430\u0448\u0438\u0445 \u0444\u0430\u0439\u043B\u043E\u0432 \u0432\u043C\u0435\u0441\u0442\u043E \u0448\u0430\u0431\u043B\u043E\u043D\u0430."),
                h("label", null,
                    "\u041D\u0430\u0447\u0430\u043B\u044C\u043D\u0430\u044F \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0430",
                    h("select", { value: uploaded.entry, onChange: e => setUploaded({ ...uploaded, entry: e.currentTarget.value }) }, uploaded.files?.filter(f => /\.html?$/i.test(f.name)).map(f => h("option", { value: f.name }, f.name)))))),
        (!describe || generated) && h("label", null,
            "\u041D\u0430\u0437\u0432\u0430\u043D\u0438\u0435",
            h("input", { disabled: busy || building, required: true, minLength: 3, maxLength: 34, value: name, onInput: e => setName(e.currentTarget.value) })),
        h("p", { class: "hint" }, "\u041F\u043E\u0434\u0445\u043E\u0434\u0438\u0442 \u0434\u043B\u044F \u0438\u0433\u0440, \u043A\u0430\u043B\u044C\u043A\u0443\u043B\u044F\u0442\u043E\u0440\u043E\u0432 \u0438 \u0438\u043D\u0441\u0442\u0440\u0443\u043C\u0435\u043D\u0442\u043E\u0432 \u0432 \u0431\u0440\u0430\u0443\u0437\u0435\u0440\u0435. \u041C\u043E\u0436\u043D\u043E \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0430\u0442\u044C \u0432\u043D\u0435\u0448\u043D\u0438\u0435 \u0431\u0438\u0431\u043B\u0438\u043E\u0442\u0435\u043A\u0438 \u0438 API \u043F\u043E HTTPS. \u0421\u0435\u0440\u0432\u0435\u0440\u043D\u044B\u0439 \u043A\u043E\u0434 \u043D\u0435 \u0432\u044B\u043F\u043E\u043B\u043D\u044F\u0435\u0442\u0441\u044F. \u0414\u043E\u0441\u0442\u0443\u043F \u043A \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0443, cookies, \u043A\u0430\u043C\u0435\u0440\u0435 \u0438 \u043C\u0438\u043A\u0440\u043E\u0444\u043E\u043D\u0443 \u043D\u0435 \u043F\u0440\u0435\u0434\u043E\u0441\u0442\u0430\u0432\u043B\u044F\u0435\u0442\u0441\u044F. \u0421\u043E\u0441\u0442\u043E\u044F\u043D\u0438\u0435 \u0438\u0433\u0440\u044B \u0441\u0431\u0440\u0430\u0441\u044B\u0432\u0430\u0435\u0442\u0441\u044F \u043F\u0440\u0438 \u0437\u0430\u043A\u0440\u044B\u0442\u0438\u0438."),
        h("div", { class: "row" },
            h("button", { class: "primary", disabled: busy || building || (describe && !reviewed) || name.trim().length < 3 }, busy ? "Создаём…" : "Создать черновик"),
            h("button", { type: "button", onClick: onCancel }, "\u041E\u0442\u043C\u0435\u043D\u0430")));
}
export function HostedEditor({ code, onChange, id, revision, name }) {
    const [tab, setTab] = useState("html"), [fileName, setFileName] = useState(""), [preview, setPreview] = useState(false);
    const limits = useLoad(() => get("/app-directory/hosting-limits"), []);
    const bytes = codeBytes(code), limit = (limits.data || defaultHostingLimits).max_bytes;
    const file = code.files?.find(f => f.name === fileName) || code.files?.find(f => f.name === code.entry) || code.files?.[0];
    return h("section", { class: "stack" },
        h("h2", null, "\u041A\u043E\u0434 \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044F"),
        h(PreviewFileUpload, { onLoaded: onChange }),
        h(ErrorLine, { error: limits.error }),
        file ? h(Fragment, null,
            h("label", null,
                "\u0424\u0430\u0439\u043B \u0434\u043B\u044F \u0440\u0435\u0434\u0430\u043A\u0442\u0438\u0440\u043E\u0432\u0430\u043D\u0438\u044F",
                h("select", { value: file.name, onChange: e => setFileName(e.currentTarget.value) }, code.files?.map(f => h("option", { value: f.name }, f.name)))),
            h("label", null,
                "\u041D\u0430\u0447\u0430\u043B\u044C\u043D\u0430\u044F \u0441\u0442\u0440\u0430\u043D\u0438\u0446\u0430",
                h("select", { value: code.entry, onChange: e => onChange({ ...code, entry: e.currentTarget.value }) }, code.files?.filter(f => /\.html?$/i.test(f.name)).map(f => h("option", { value: f.name }, f.name)))),
            h("label", null,
                file.name,
                h("textarea", { class: "hosted-code-editor", rows: 16, spellcheck: false, value: file.content, onInput: e => { const content = e.currentTarget.value; onChange({ ...code, files: code.files?.map(f => f.name === file.name ? { ...f, content } : f) }); } }))) : h(Fragment, null,
            h("div", { class: "row", role: "group", "aria-label": "\u042F\u0437\u044B\u043A \u0440\u0435\u0434\u0430\u043A\u0442\u043E\u0440\u0430" }, ["html", "css", "js"].map(t => h("button", { type: "button", "aria-pressed": tab === t, onClick: () => setTab(t) }, t.toUpperCase()))),
            h("label", null,
                tab.toUpperCase(),
                h("textarea", { class: "hosted-code-editor", rows: 16, spellcheck: false, value: code[tab], onInput: e => onChange({ ...code, [tab]: e.currentTarget.value }) }))),
        h("p", { role: "status" },
            Math.ceil(bytes / 1024),
            " \u041A\u0438\u0411 \u00B7 \u043B\u0438\u043C\u0438\u0442 \u0441\u0435\u0440\u0432\u0435\u0440\u0430 ",
            Math.floor(limit / 1048576),
            " \u041C\u0438\u0411",
            bytes > limit ? " — уменьшите пакет перед сохранением" : ""),
        h("p", { class: "hint" }, "\u0421\u043E\u0445\u0440\u0430\u043D\u0438\u0442\u0435 \u043A\u0430\u0440\u0442\u043E\u0447\u043A\u0443 \u0434\u043B\u044F \u043E\u0431\u043D\u043E\u0432\u043B\u0435\u043D\u0438\u044F \u0432\u0441\u0442\u0440\u043E\u0435\u043D\u043D\u043E\u0433\u043E \u043F\u0440\u0435\u0434\u043F\u0440\u043E\u0441\u043C\u043E\u0442\u0440\u0430. \u0424\u0430\u0439\u043B\u044B \u043F\u0430\u043A\u0435\u0442\u0430 \u043F\u043E\u0434\u043A\u043B\u044E\u0447\u0430\u044E\u0442\u0441\u044F \u043F\u043E \u0443\u043A\u0430\u0437\u0430\u043D\u043D\u044B\u043C \u0432 HTML \u043F\u0443\u0442\u044F\u043C. HTTPS-\u0431\u0438\u0431\u043B\u0438\u043E\u0442\u0435\u043A\u0438, \u0448\u0440\u0438\u0444\u0442\u044B, \u0438\u0437\u043E\u0431\u0440\u0430\u0436\u0435\u043D\u0438\u044F \u0438 API \u0440\u0430\u0437\u0440\u0435\u0448\u0435\u043D\u044B; \u0441\u0435\u0442\u0435\u0432\u044B\u0435 API \u043F\u043E\u0434\u0447\u0438\u043D\u044F\u044E\u0442\u0441\u044F CORS. Cookies \u0438 \u0434\u0430\u043D\u043D\u044B\u0435 \u0430\u043A\u043A\u0430\u0443\u043D\u0442\u0430 SocialNet \u043F\u0440\u0438\u043B\u043E\u0436\u0435\u043D\u0438\u044E \u043D\u0435 \u043F\u0435\u0440\u0435\u0434\u0430\u044E\u0442\u0441\u044F."),
        h("button", { type: "button", onClick: () => setPreview(!preview) }, preview ? "Скрыть предпросмотр" : "Предпросмотр сохранённой версии"),
        preview && h(MiniRuntime, { key: revision, url: `/app-directory/${id}/launch`, name: name, hosted: true }),
        h(AppPreviews, { id: id, code: code }));
}

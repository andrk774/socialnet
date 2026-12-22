export function projectType(description) {
    if (/словар|учебн.{0,10}карточ|термин|flashcard|выучить/i.test(description))
        return "learn";
    if (/викторин|quiz|квиз|тест/i.test(description))
        return "quiz";
    if (/чек[- ]?лист|список|list/i.test(description))
        return "list";
    return /памят|карточ|пары|игр|pairs|memory/i.test(description) ? "pairs" : "list";
}
export function builderPrompt(description) {
    const type = projectType(description);
    const instructions = {
        learn: "Подготовь пять учебных карточек. Строка для каждой карточки в формате термин|объяснение, до 60 и 130 знаков соответственно.",
        list: "Составь чек-лист из пяти разных коротких действий, каждое до 130 символов.",
        pairs: "Придумай ровно пять разных слов по теме, до 18 символов каждое. Для игры на память я сам создам пары. Не повторяй слова.",
        quiz: 'Придумай три разных вопроса по теме с проверяемыми ответами. В каждом элементе обязательно напиши сам вопрос и три ответа через знак |, первый верный. Формат каждой строки "вопрос|верный ответ|неверный ответ|неверный ответ".'
    };
    return [
        description.trim(),
        instructions[type],
        'Ответь по-русски только JSON. Название до 34 символов. Поле items — массив разных строк.',
        '{"title":"Название","type":"' + type + '","items":["...","...","..."]}'
    ].join("\n");
}
// Editable examples are a separate user choice. They never impersonate an AI reply.
export function examplePlan(description) {
    const type = projectType(description);
    if (type === "learn")
        return { title: "Английский в поездке", type, items: [
                "Ticket|Билет", "Platform|Платформа", "Luggage|Багаж", "Exit|Выход", "Departure|Отправление"
            ] };
    if (type === "quiz") {
        if (/арифмет|сложени|математ/i.test(description)) {
            return { title: "Устный счёт", type, items: [2, 4, 7, 9, 11].map((a, i) => {
                    const b = i + 3, answer = a + b;
                    return [a + " + " + b + " = ?", answer, answer - 1, answer + 2].join("|");
                }) };
        }
        return { title: "Мир животных", type, items: [
                "Кто относится к млекопитающим?|Дельфин|Акула|Тунец",
                "Сколько ног у паука?|Восемь|Шесть|Десять",
                "Как называют детёныша лошади?|Жеребёнок|Телёнок|Ягнёнок",
                "Какая из этих птиц не летает?|Пингвин|Сокол|Скворец"
            ] };
    }
    if (type === "pairs")
        return { title: "Планеты", type, items: ["Меркурий", "Венера", "Земля", "Марс", "Юпитер", "Сатурн"] };
    return { title: "Поездка на озеро", type, items: ["Проверить прогноз погоды", "Скачать карту местности", "Взять питьевую воду", "Зарядить телефон", "Собрать аптечку"] };
}
function clean(value, min, max) {
    if (typeof value !== "string" || /[<>\u0000-\u001f\u007f]/u.test(value))
        throw Error("invalid value");
    const text = value.trim();
    if (text.length < min || text.length > max)
        throw Error("invalid length");
    return text;
}
function distinct(values) {
    if (new Set(values.map(value => value.normalize("NFKC").replace(/\s+/g, " ").toLocaleLowerCase("ru"))).size !== values.length)
        throw Error("duplicates");
}
export function readPlan(reply) {
    if (typeof reply !== "string" || reply.length > 12000)
        throw Error("invalid response");
    const raw = JSON.parse(reply.trim().replace(/^\x60{3}(?:json)?\s*/i, "").replace(/\s*\x60{3}$/, ""));
    if (!raw || typeof raw !== "object")
        throw Error("invalid response");
    const title = clean(raw.title, 3, 34);
    const type = raw.type;
    if (!["list", "pairs", "quiz", "learn"].includes(type) || !Array.isArray(raw.items) ||
        raw.items.length < 3 || raw.items.length > (type === "list" ? 10 : 8))
        throw Error("invalid project");
    const items = raw.items.map((item) => {
        if (type === "learn") {
            const fields = clean(item, 3, 191).split("|");
            if (fields.length !== 2)
                throw Error("invalid flashcard");
            return [clean(fields[0], 1, 60), clean(fields[1], 1, 130)].join("|");
        }
        if (type !== "quiz")
            return clean(item, 1, type === "pairs" ? 18 : 130);
        const parts = clean(item, 7, 340).split("|").map((v, i) => clean(v, 1, i === 0 ? 160 : 60));
        if (parts.length !== 4)
            throw Error("invalid quiz");
        distinct(parts.slice(1));
        return parts.join("|");
    });
    distinct(items.map(item => type === "quiz" || type === "learn" ? item.split("|")[0] : item));
    return { title, type, items };
}
// Only data is model-generated. Runtime code is fixed and writes plain text
// into its own sandbox. The draft does not need network, accounts or cookies.
const base = String.raw `(()=>{
"use strict";
const field=document.querySelector("article"),status=document.querySelector("output"),reset=document.querySelector("#reset");
const make=(tag,text,host=field)=>{
 const row=document.createElement(tag);
 row.textContent=text;
 host.append(row);
 return row;
};
const mix=values=>{
 const copy=[...values];
 for(let i=copy.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1));
  [copy[i],copy[j]]=[copy[j],copy[i]];
 }
 return copy;
};
let pending;
function start(){
 document.querySelector("h1").textContent=plan.title;
 clearTimeout(pending);
 field.replaceChildren();
 reset.textContent="Начать заново";
`;
const runtime = {
    learn: `
 const deck=mix(plan.items);
 let learned=0;
 function draw(){
  field.replaceChildren();
  status.textContent="Выучено "+learned+" из "+plan.items.length;
  if(!deck.length){make("h2","Все карточки пройдены");return}
  const current=deck.shift(),[term,answer]=current.split("|");
  make("h2",term);
  const flip=make("button","Показать ответ");
  flip.onclick=()=>{
   flip.remove();
   make("p",answer);
   make("button","Повторить позже").onclick=()=>{deck.push(current);draw()};
   make("button","Знаю").onclick=()=>{learned++;draw()};
   field.querySelector("button").focus();
  };
 }
 draw();
`,
    list: `
 let done=0;
 const progress=()=>{status.textContent=done===plan.items.length?"Готово! Все дела выполнены":"Выполнено "+done+" из "+plan.items.length};
 for(const item of plan.items){
  const row=make("label","");
  const check=make("input","",row);
  check.type="checkbox";
  make("span",item,row);
  check.onchange=()=>{done+=check.checked?1:-1;progress()};
 }
 progress();
`,
    pairs: `
 let first=null,matches=0,moves=0,locked=false;
 const progress=()=>{status.textContent=(matches===plan.items.length?"Победа! ":"")+"Пар "+matches+" из "+plan.items.length+" · Ходов "+moves};
 const deck=mix([...plan.items,...plan.items]);
 deck.forEach((value,i)=>{
  const button=make("button","?");
  const cover=el=>{el.textContent="?";el.removeAttribute("data-open");el.setAttribute("aria-label","Карточка "+el.dataset.id)};
  button.dataset.id=String(i+1);cover(button);
  button.onclick=()=>{
   if(locked||button===first||button.disabled)return;
   button.removeAttribute("aria-label");button.textContent=value;button.dataset.open="yes";
   if(!first){first=button;return}
   const previous=first;first=null;moves++;
   if(previous.textContent===value){
    previous.disabled=true;button.disabled=true;matches++;
   }else{
    locked=true;
    pending=setTimeout(()=>{cover(previous);cover(button);locked=false},900);
   }
   progress();
  }
 });
 progress();
`,
    quiz: `
 let question=0,score=0;
 const questions=mix(plan.items);
 function next(){
  field.replaceChildren();
  if(question===questions.length){
   status.textContent="Верно "+score+" из "+questions.length;
   make("h2","Викторина завершена");return;
  }
  const [title,correct,...wrong]=questions[question].split("|");
  status.textContent="Вопрос "+(question+1)+" из "+questions.length;
  make("h2",title);
  for(const answer of mix([correct,...wrong])){
   const choice=make("button",answer);
   choice.onclick=()=>{
    field.querySelectorAll("button").forEach(btn=>{btn.disabled=true;if(btn.textContent===correct)btn.dataset.open="yes"});
    if(answer===correct)score++;
    status.textContent=answer===correct?"Верно!":"Правильный ответ — "+correct;
    question++;
    make("button",question===questions.length?"Итог":"Дальше").onclick=next;
   };
  }
 }
 next();
`
};
const style = `
*{box-sizing:border-box}body{margin:0;background:#f2f5f6;color:#182d38;font:16px/1.45 system-ui,sans-serif}
main{max-width:590px;margin:0 auto;padding:clamp(16px,5vw,32px);overflow-wrap:anywhere}
header{background:#143e43;color:white;border-radius:24px;padding:22px}
small{color:#adedd7;letter-spacing:.08em;font-weight:650}
h1{font-size:clamp(23px,5vw,34px);margin:10px 0}h2{font-size:20px;line-height:1.35}
article{display:grid;gap:10px;margin-block:20px}
label,button{background:white;font:inherit;color:inherit;border:1px solid #cbd9dc;border-radius:14px;min-height:52px;padding:14px;cursor:pointer}
label{display:flex;align-items:center;gap:14px}input{width:22px;height:22px;accent-color:#08695d;flex:none}
input:checked+span{text-decoration:line-through;color:#52716d}
button{font-weight:600}button:focus-visible,input:focus-visible{outline:3px solid #2873e2;outline-offset:2px}
button[data-open]{background:#bdf4dc;color:#124d3c;border-color:#59b491}
.pairs{grid-template-columns:repeat(auto-fit,minmax(92px,1fr))}
.pairs button{min-height:86px;overflow-wrap:anywhere}
#reset{display:block;background:none;margin:auto;color:#0c6254}
@media(prefers-color-scheme:dark){body{background:#11212b;color:#ecf5f5}button,label{background:#1c3541;border-color:#40606b}#reset,input:checked+span{color:#9adbc6}}
`;
export function generateDraft(reply) {
    const plan = readPlan(reply);
    const data = JSON.stringify(plan).replace(/</g, "\\u003c");
    const code = {
        html: '<main><header><small>' + ({ list: "МОЙ СПИСОК", pairs: "НАЙДИТЕ ПАРЫ", quiz: "ВИКТОРИНА", learn: "УЧЕБНЫЕ КАРТОЧКИ" })[plan.type] +
            '</small><h1></h1><output aria-live="polite"></output></header><article class="' + plan.type + '"></article><button id="reset"></button></main>',
        css: style,
        js: base + "\n" + runtime[plan.type] + "\n}\nconst plan=" + data + ";reset.onclick=start;start();})();"
    };
    return { plan, kind: plan.type === "list" || plan.type === "learn" ? "miniapp" : "game", category: plan.type === "list" || plan.type === "learn" ? "Инструменты" : "Головоломки", code };
}

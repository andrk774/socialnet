import {h,Fragment} from "../vendor/preact/index.js";
import {useState,useRef,useEffect} from "../vendor/preact/hooks.js";
import {builderPrompt,generateDraft,projectType,examplePlan} from "./assistant-builder.js";
import type {GeneratedDraft} from "./assistant-builder.js";
import {useAITextAvailable} from "./ai-availability.js";
import {get,post} from "./api.js";
import {ErrorLine,useLoad} from "./ui.js";
import {MiniRuntime} from "./miniruntime.js";
import {AppPreviews,PreviewFileUpload} from "./apppreviews.js";

import {codeBytes,defaultHostingLimits} from "./hostedpackage.js";
import type {HostedCode,HostingLimits} from "./hostedpackage.js";
export type {HostedCode} from "./hostedpackage.js";
const css=`*{box-sizing:border-box}body{margin:0;padding:24px;font:17px system-ui;background:#f1f5fa;color:#18283d}main{max-width:480px;margin:auto;background:white;padding:24px;border-radius:20px}input,button{font:inherit;padding:12px;margin:6px 0;border-radius:10px;border:1px solid #b8c8dd}input{width:100%}button{background:#1677ef;color:white;cursor:pointer}output{display:block;font-size:24px;padding:18px 0}`;
const templates:Record<string,{name:string;kind:string;category:string;code:HostedCode;packageUrl?:string}>={
 ui:{name:"Расходы вместе · React + UI",kind:"miniapp",category:"Инструменты",code:{html:"",css:"",js:""},packageUrl:"/static/downloads/ui-pilot.json"},
 calculator:{name:"Калькулятор",kind:"miniapp",category:"Инструменты",code:{css,html:'<main><h1>Калькулятор</h1><label>Первое число<input id="a" type="number" value="12"></label><label>Второе число<input id="b" type="number" value="3"></label><div><button data-op="+">+</button> <button data-op="-">−</button> <button data-op="*">×</button> <button data-op="/">÷</button></div><output id="result" aria-live="polite">Выберите действие</output></main>',js:`document.querySelectorAll('[data-op]').forEach(button=>button.onclick=()=>{const x=document.getElementById('a'),y=document.getElementById('b'),out=document.getElementById('result');if(!x.value||!y.value){out.textContent='Введите оба числа';return}const a=Number(x.value),b=Number(y.value),op=button.dataset.op;if(op==='/'&&b===0){out.textContent='На ноль делить нельзя';return}const result=op==='+'?a+b:op==='-'?a-b:op==='*'?a*b:a/b;out.textContent=Number.isFinite(result)?String(result):'Число вне диапазона'});`}},
 game:{name:"Угадай число",kind:"game",category:"Головоломки",code:{css,html:'<main><h1>Угадай число</h1><p>Загадано число от 1 до 100.</p><form id="game"><label>Ваш вариант<input id="guess" type="number" min="1" max="100" required></label><button>Проверить</button> <button id="reset" type="button">Новая игра</button></form><output id="result" aria-live="polite">Удачи!</output></main>',js:`let target=1+Math.floor(Math.random()*100),tries=0;const out=document.getElementById('result');document.getElementById('game').onsubmit=e=>{e.preventDefault();const value=Number(document.getElementById('guess').value);if(!Number.isInteger(value)||value<1||value>100){out.textContent='Введите целое число от 1 до 100';return}tries++;out.textContent=value===target?'Победа! Попыток: '+tries:value<target?'Загаданное число больше':'Загаданное число меньше'};document.getElementById('reset').onclick=()=>{target=1+Math.floor(Math.random()*100);tries=0;document.getElementById('guess').value='';out.textContent='Загадано новое число'};`}},
 blank:{name:"Моё приложение",kind:"miniapp",category:"Другое",code:{css,html:'<main><h1>Моё приложение</h1><p id="message">HTML, CSS и JavaScript работают здесь.</p><button id="hello">Нажмите</button></main>',js:`document.getElementById('hello').onclick=()=>{document.getElementById('message').textContent='Привет из вашего приложения!'};`}}
};

export function HostedCreate({onCreated,onCancel}:{onCreated:(id:number)=>void;onCancel:()=>void}) {
 const [template,setTemplate]=useState("calculator"),[name,setName]=useState("Калькулятор"),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[uploaded,setUploaded]=useState<HostedCode|null>(null);
 const aiAvailable=useAITextAvailable();
 const [describe,setDescribe]=useState(false),[prompt,setPrompt]=useState(""),[generated,setGenerated]=useState<GeneratedDraft|null>(null);
 const [building,setBuilding]=useState(false),[problem,setProblem]=useState("");
 const request=useRef(0);
 const [fromExample,setFromExample]=useState(false);
 const [imported,setImported]=useState(false);
 const samplePlan=examplePlan(prompt);
 function downloadPlan(){
  if(!reviewed)return;
  const link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob([JSON.stringify(reviewed.plan,null,2)],{type:"application/json"}));
  link.download="Mango-Mini-App.json";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
 }
 async function importPlan(file:File){
  if(building||busy||generated&&!confirm("Заменить текущий проект данными из файла?"))return;
  const id=++request.current;
  setBuilding(true);setProblem("");
  try{
   if(file.size>48000)throw Error();
   const draft=generateDraft(await file.text());
   if(id!==request.current)return;
   setPrompt("");loadDraft(draft,false);setImported(true);
  }catch{if(id===request.current)setProblem("Проверьте формат JSON и поля проекта. Нужны название, тип и не менее трёх разных элементов.")}
  finally{if(id===request.current)setBuilding(false)}
 }
 function moveEntry(index:number,offset:number){
  const next=entries.slice();
  const item=next.splice(index,1)[0];
  if(offset)next.splice(index+offset,0,item);
  setEntries(next);
 }
 function loadDraft(draft:GeneratedDraft,example:boolean){
  setGenerated(draft);setEntries(draft.plan.items);setName(draft.plan.title);
  setImported(false);setFromExample(example);setProblem("");setError(null);
 }
 const [entries,setEntries]=useState<string[]>([]);
 function editItem(index:number,part:number,text:string){
  if(!generated)return;
  const updated=entries.slice();
  if(generated.plan.type==="quiz"||generated.plan.type==="learn"){
   const fields=updated[index].split("|");
   fields[part]=text.replace(/\|/g,"");
   updated[index]=fields.join("|");
  }else updated[index]=text;
  setEntries(updated);
 }
 let reviewed:GeneratedDraft|null=null;
 if(describe&&generated){
  try{reviewed=generateDraft(JSON.stringify({title:name.trim(),type:generated.plan.type,items:entries}))}
  catch{ /* Keep partially edited values until each field is valid. */ }
 }
 useEffect(()=>()=>{request.current++},[]);
 function switchMode(value:boolean){
  request.current++;setDescribe(value);setBuilding(false);setProblem("");setError(null);
  setName(value?generated?.plan.title||"":uploaded?"Моё приложение":templates[template].name);
 }
 async function build(){
  if(!aiAvailable||building||busy||prompt.trim().length<4)return;
  const id=++request.current;
  setBuilding(true);setProblem("");setError(null);
  try {
   const result=await post<{text:string}>("/ai/generate",{kind:"chat",prompt:builderPrompt(prompt)});
   if(request.current!==id)return;
   const draft=generateDraft(result.text);
   if(draft.plan.type!==projectType(prompt)) throw Error("invalid type");
   loadDraft(draft,false);
  }catch(e){
   if(request.current===id)setProblem(e instanceof SyntaxError||(e instanceof Error&&/^(invalid |duplicates)/.test(e.message))
    ?"ИИ вернул неполный проект или повторы. Уточните тему и попробуйте ещё раз."
    :"Не удалось создать проект. Проверьте доступ к ИИ или выберите обычный шаблон.");
  }finally{if(request.current===id)setBuilding(false)}
 }
 return <form class="stack" onSubmit={async e=>{e.preventDefault();if(busy||building||(describe&&!reviewed))return;setBusy(true);setError(null);try{const t=templates[template];let code=describe?reviewed!.code:uploaded||t.code;if(!describe&&!uploaded&&t.packageUrl){const response=await fetch(t.packageUrl);if(!response.ok)throw new Error("Не удалось загрузить шаблон. Попробуйте ещё раз.");code=await response.json()}const app=await post<{id:number}>("/app-directory/hosted",{name:name.trim(),kind:describe?generated!.kind:t.kind,category:describe?generated!.category:t.category,hosted_code:code});onCreated(app.id)}catch(e){setError(e)}finally{setBusy(false)}}}>
  <h1>Приложение со своим JavaScript</h1><p>Код хранится в SocialNet. Свой сервер и адрес сайта не нужны. Начните с шаблона, измените код и опубликуйте приложение в каталоге.</p><ErrorLine error={error}/>
  <div class="row" role="group" aria-label="Способ создания">
    <button type="button" disabled={busy} aria-pressed={!describe} class={!describe?"primary":""} onClick={()=>{if(describe)switchMode(false)}}>Шаблон или файлы</button>
    <button type="button" disabled={busy} aria-pressed={describe} class={describe?"primary":""} onClick={()=>{if(!describe)switchMode(true)}}>Создать с ИИ</button>
  </div>
  {describe?<section class="stack">
    <h2>Приложение по описанию</h2>
    <p>Опишите чек-лист, игру на память, учебные карточки или викторину. Ассистенту отправится только это описание. Не вводите личные данные.</p>
    <div class="row">{["Чек-лист для поездки на озеро","Игра на память с планетами","Викторина о животных","Учебные карточки для поездки"].map(sample=>
      <button type="button" disabled={busy||building} onClick={()=>{setPrompt(sample);setGenerated(null);setName("");setProblem("")}}>{sample}</button>)}</div>
    <label>Описание проекта<textarea value={prompt} rows={4} maxLength={700} disabled={busy||building} onInput={e=>{
      setPrompt(e.currentTarget.value);setGenerated(null);setName("");setProblem("");
    }}/></label>
    {!aiAvailable&&<p role="status">Для генерации нужен доступ к текстовому ИИ SocialNet. Обычные шаблоны доступны без него.</p>}
    <button type="button" class="primary" disabled={!aiAvailable||busy||building||prompt.trim().length<4} onClick={build}>
     {building?"Готовим проект…":generated&&!fromExample?"Другой вариант":"Собрать по описанию"}
    </button>
    <label>Открыть план из файла JSON<input type="file" accept=".json,application/json" disabled={busy||building} onChange={e=>{
     const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void importPlan(file);
    }}/></label>
    {problem&&<p role="alert">{problem}</p>}
    {(!generated||problem)&&<button type="button" disabled={busy||building} onClick={()=>loadDraft(generateDraft(JSON.stringify(samplePlan)),true)}>
      Открыть пример «{samplePlan.title}» без ИИ
    </button>}
    {generated&&<section class="stack">
      <h3>{name||"Ваш проект"}</h3>
      <p role="status">{imported?"План открыт на устройстве. Внешний код из файла не используется.":fromExample?"Загружен готовый пример. Описание не отправлялось при его выборе.":"Проект подготовлен с помощью ИИ."}</p>
      <p>{{list:"Чек-лист с отметками и прогрессом",pairs:"Игра на память с подсчётом ходов",quiz:"Викторина с перемешиванием ответов",learn:"Учебные карточки с повторением"}[generated.plan.type]}</p>
      <ol>{entries.map((item,i)=><li key={i}>
       {generated.plan.type==="learn"?
        <fieldset class="stack"><legend>Карточка {i+1}</legend>
        {item.split("|").map((field,j)=><label key={j}>{j?"Объяснение":"Термин"}
         <input value={field} maxLength={j?130:60} disabled={busy||building} required onInput={e=>editItem(i,j,e.currentTarget.value)}/>
        </label>)}</fieldset>
        :generated.plan.type==="quiz"
        ?<fieldset class="stack"><legend>Вопрос {i+1}</legend>
          {item.split("|").map((field,j)=><label key={j}>{["Вопрос","Верный ответ","Вариант 2","Вариант 3"][j]}
           <input value={field} maxLength={j===0?160:60} disabled={busy||building} required onInput={e=>editItem(i,j,e.currentTarget.value)}/>
          </label>)}
         </fieldset>
        :<label>{generated.plan.type==="pairs"?"Карточка":"Пункт"} {i+1}
           <input value={item} maxLength={generated.plan.type==="pairs"?18:130} disabled={busy||building} required onInput={e=>editItem(i,0,e.currentTarget.value)}/>
         </label>}
       <div class="row">
        <button type="button" disabled={busy||building||!i} aria-label={"Выше · "+(i+1)} onClick={()=>moveEntry(i,-1)}>↑</button>
        <button type="button" disabled={busy||building||i===entries.length-1} aria-label={"Ниже · "+(i+1)} onClick={()=>moveEntry(i,1)}>↓</button>
        <button type="button" disabled={busy||building||entries.length<=3} aria-label={"Удалить · "+(i+1)} onClick={()=>moveEntry(i,0)}>Удалить</button>
       </div>
      </li>)}</ol>
      <div class="row">
       <button type="button" disabled={busy||building||entries.length>=(generated.plan.type==="list"?10:8)}
        onClick={()=>setEntries([...entries,generated.plan.type==="quiz"?"|||":generated.plan.type==="learn"?"|":""])}>Добавить элемент</button>
       <button type="button" disabled={busy||building||!reviewed} onClick={downloadPlan}>Скачать план JSON</button>
      </div>
      {!reviewed&&<p role="alert">Проверьте название и заполните все поля. Уберите повторы и угловые скобки. Варианты ответа должны различаться.</p>}
      <p class="hint">Проверьте факты. После сохранения черновик можно запустить и отредактировать. Публикация выполняется отдельно.</p>
    </section>}
  </section>:<>
  <label>Шаблон<select value={template} onChange={e=>{setTemplate(e.currentTarget.value);setName(templates[e.currentTarget.value].name);setUploaded(null)}}>{Object.entries(templates).map(([id,t])=><option value={id}>{t.name}</option>)}</select></label>
  <PreviewFileUpload onLoaded={code=>{setUploaded(code);setName("Моё приложение")}}/>{uploaded&&<><p role="status">Будет создан черновик из ваших файлов вместо шаблона.</p><label>Начальная страница<select value={uploaded.entry} onChange={e=>setUploaded({...uploaded,entry:e.currentTarget.value})}>{uploaded.files?.filter(f=>/\.html?$/i.test(f.name)).map(f=><option value={f.name}>{f.name}</option>)}</select></label></>}
  </>}
  {(!describe||generated)&&<label>Название<input disabled={busy||building} required minLength={3} maxLength={34} value={name} onInput={e=>setName(e.currentTarget.value)}/></label>}
  <p class="hint">Подходит для игр, калькуляторов и инструментов в браузере. Можно подключать внешние библиотеки и API по HTTPS. Серверный код не выполняется. Доступ к аккаунту, cookies, камере и микрофону не предоставляется. Состояние игры сбрасывается при закрытии.</p>
  <div class="row"><button class="primary" disabled={busy||building||(describe&&!reviewed)||name.trim().length<3}>{busy?"Создаём…":"Создать черновик"}</button><button type="button" onClick={onCancel}>Отмена</button></div>
 </form>;
}

export function HostedEditor({code,onChange,id,revision,name}:{code:HostedCode;onChange:(c:HostedCode)=>void;id:number;revision:number;name:string}) {
 const [tab,setTab]=useState<"html"|"css"|"js">("html"),[fileName,setFileName]=useState(""),[preview,setPreview]=useState(false);
 const limits=useLoad(()=>get<HostingLimits>("/app-directory/hosting-limits"),[]);
 const bytes=codeBytes(code),limit=(limits.data||defaultHostingLimits).max_bytes;
 const file=code.files?.find(f=>f.name===fileName)||code.files?.find(f=>f.name===code.entry)||code.files?.[0];
 return <section class="stack"><h2>Код приложения</h2><PreviewFileUpload onLoaded={onChange}/><ErrorLine error={limits.error}/>
 {file?<><label>Файл для редактирования<select value={file.name} onChange={e=>setFileName(e.currentTarget.value)}>{code.files?.map(f=><option value={f.name}>{f.name}</option>)}</select></label><label>Начальная страница<select value={code.entry} onChange={e=>onChange({...code,entry:e.currentTarget.value})}>{code.files?.filter(f=>/\.html?$/i.test(f.name)).map(f=><option value={f.name}>{f.name}</option>)}</select></label><label>{file.name}<textarea class="hosted-code-editor" rows={16} spellcheck={false} value={file.content} onInput={e=>{const content=e.currentTarget.value;onChange({...code,files:code.files?.map(f=>f.name===file.name?{...f,content}:f)})}}/></label></>:<><div class="row" role="group" aria-label="Язык редактора">{(["html","css","js"] as const).map(t=><button type="button" aria-pressed={tab===t} onClick={()=>setTab(t)}>{t.toUpperCase()}</button>)}</div><label>{tab.toUpperCase()}<textarea class="hosted-code-editor" rows={16} spellcheck={false} value={code[tab]} onInput={e=>onChange({...code,[tab]:e.currentTarget.value})}/></label></>}
 <p role="status">{Math.ceil(bytes/1024)} КиБ · лимит сервера {Math.floor(limit/1048576)} МиБ{bytes>limit?" — уменьшите пакет перед сохранением":""}</p>
 <p class="hint">Сохраните карточку для обновления встроенного предпросмотра. Файлы пакета подключаются по указанным в HTML путям. HTTPS-библиотеки, шрифты, изображения и API разрешены; сетевые API подчиняются CORS. Cookies и данные аккаунта SocialNet приложению не передаются.</p>
 <button type="button" onClick={()=>setPreview(!preview)}>{preview?"Скрыть предпросмотр":"Предпросмотр сохранённой версии"}</button>
 {preview&&<MiniRuntime key={revision} url={`/app-directory/${id}/launch`} name={name} hosted/>}
 <AppPreviews id={id} code={code}/>
 </section>;
}

import {h,Fragment} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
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
 return <form class="stack" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setError(null);try{const t=templates[template];let code=uploaded||t.code;if(!uploaded&&t.packageUrl){const response=await fetch(t.packageUrl);if(!response.ok)throw new Error("Не удалось загрузить шаблон. Попробуйте ещё раз.");code=await response.json()}const app=await post<{id:number}>("/app-directory/hosted",{name,kind:t.kind,category:t.category,hosted_code:code});onCreated(app.id)}catch(e){setError(e)}finally{setBusy(false)}}}>
  <h1>Приложение со своим JavaScript</h1><p>Код хранится в SocialNet. Свой сервер и адрес сайта не нужны. Начните с шаблона, измените код и опубликуйте приложение в каталоге.</p><ErrorLine error={error}/>
  <label>Шаблон<select value={template} onChange={e=>{setTemplate(e.currentTarget.value);setName(templates[e.currentTarget.value].name);setUploaded(null)}}>{Object.entries(templates).map(([id,t])=><option value={id}>{t.name}</option>)}</select></label>
  <PreviewFileUpload onLoaded={code=>{setUploaded(code);setName("Моё приложение")}}/>{uploaded&&<><p role="status">Будет создан черновик из ваших файлов вместо шаблона.</p><label>Начальная страница<select value={uploaded.entry} onChange={e=>setUploaded({...uploaded,entry:e.currentTarget.value})}>{uploaded.files?.filter(f=>/\.html?$/i.test(f.name)).map(f=><option value={f.name}>{f.name}</option>)}</select></label></>}
  <label>Название<input required minLength={3} maxLength={34} value={name} onInput={e=>setName(e.currentTarget.value)}/></label>
  <p class="hint">Подходит для игр, калькуляторов и инструментов в браузере. Можно подключать внешние библиотеки и API по HTTPS. Серверный код не выполняется. Доступ к аккаунту, cookies, камере и микрофону не предоставляется. Состояние игры сбрасывается при закрытии.</p>
  <div class="row"><button class="primary" disabled={busy}>{busy?"Создаём…":"Создать черновик"}</button><button type="button" onClick={onCancel}>Отмена</button></div>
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

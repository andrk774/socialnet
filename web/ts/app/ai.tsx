import { AnimateResult, QueueLiveFile } from "./live-chat.js";
import { useAITextAvailable } from "./ai-availability.js";
import { translate as t, tr, useLocale } from "./i18n.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, put, post, upload, Photo } from "./api.js";
import { ErrorLine } from "./ui.js";
import { Graffiti, drawingFile } from "./graffiti.js";
import { Icon } from "./shellparts.js";
import { useChatDesign } from "./chatdialog.js";
interface Settings{managed_gateway?:boolean;pdf_ready?:boolean;doc_ready?:boolean;rag_local:boolean;rag_limit:number;rag_mode:string;rag_no_files:boolean;rag_input_usd_million:number;rag_output_usd_million:number;auto_captions:boolean;speech_model:string;mode:string;provider:string;monthly_microusd:number;request_microusd:number;enabled:boolean;allow_users:boolean;base_url:string;text_model:string;image_model:string;key_set:boolean}
export function AIPanel(){
 const en=useLocale()==="en";
 const [data,setData]=useState<Settings>();const [key,setKey]=useState("");const [clear,setClear]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState<unknown>(null);const [saved,setSaved]=useState(false);
 useEffect(()=>{void get<Settings>("/admin/ai").then(setData).catch(setError)},[]);
 const managed=data?.managed_gateway&&data.mode==="gateway";
 function change(k:keyof Settings,v:string|boolean|number){if(data)setData({...data,[k]:v});setSaved(false)}
 return <section class="music-panel"><h2>{tr("Искусственный интеллект")}</h2><ErrorLine error={error}/>{data&&<form onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setError(null);setSaved(false);try{await put("/admin/ai",{...data,managed_gateway:undefined,pdf_ready:undefined,doc_ready:undefined,api_key:managed?"":key,clear_key:clear});setKey("");setClear(false);setData(await get<Settings>("/admin/ai"));setSaved(true)}catch(e){setError(e)}finally{setBusy(false)}}}><fieldset disabled={busy} style="display:grid;gap:14px;border:0;padding:0;min-width:0">
 {data.managed_gateway&&<p class="muted">{en?"When enabled, administrators use Mango AI for text. Keep the direct connection for other users and media. Gateway mode is for administrators only and uses a key on the server.":"При включённой генерации текстовые запросы администраторов идут через Mango AI. Для остальных пользователей и медиа сохраните прямое подключение. Режим шлюза доступен только администраторам и использует серверный ключ."}</p>}
 <details class="card"><summary>{t("answers.wizard")}</summary><div class="stack">
 <label>{t("answers.mode")}<select value={data.rag_mode||"hybrid"} onChange={e=>change("rag_mode",e.currentTarget.value)}>{["hybrid","keyword","off"].map(m=><option value={m}>{t("answers."+m)}</option>)}</select></label>
 <label><input type="checkbox" checked={!data.rag_no_files} onChange={e=>change("rag_no_files",!e.currentTarget.checked)}/>{t("answers.docs")}</label>
 {!data.rag_no_files&&<p>{t("answers.formats")} TXT, MD, DOCX{data.pdf_ready?", PDF":""}{data.doc_ready?", DOC":""}</p>}
 <label>{t("answers.count")}<input type="number" min={1} max={10} value={data.rag_limit||6} onInput={e=>change("rag_limit",Number(e.currentTarget.value))}/></label>
 <label><input type="checkbox" checked={data.rag_local} onChange={e=>change("rag_local",e.currentTarget.checked)}/>{t("answers.local")}</label>
 {!data.rag_local&&(["input","output"] as const).map(side=>{const name=`rag_${side}_usd_million` as const;return <label>{t("answers."+side)}<input type="number" min={0} max={100000} step="any" value={data[name]||0} onInput={e=>change(name,Number(e.currentTarget.value))}/></label>})}
 <p role="status">{t(data.rag_mode==="off"?"answers.off":"answers.ready")} {!data.rag_local&&data.rag_mode!=="off"&&(!data.text_model||data.mode==="off"||(!managed&&(!data.key_set||clear)))&&t("answers.provider")}</p>
 </div></details>
 <label>{tr("Режим подключения")}<select value={data.mode} onChange={e=>{const mode=e.currentTarget.value;if(mode==="gateway"&&data.managed_gateway){setKey("");setSaved(false);setData({...data,mode,allow_users:false,text_model:"mango-text",auto_captions:false})}else change("mode",mode)}}><option value="off">{tr("Выключено")}</option><option value="direct">{tr("Прямое подключение")}</option><option value="gateway">{tr("Через Mango AI")}</option></select></label>
 <label>{tr("Формат провайдера")}<select value={data.provider} onChange={e=>{const provider=e.currentTarget.value;setData({...data,provider,base_url:provider==="yandex"?"https://ai.api.cloud.yandex.net/v1":provider==="openai"?"https://api.openai.com/v1":data.base_url});setSaved(false)}}><option value="openai">OpenAI</option><option value="yandex">Yandex AI Studio (Api-Key)</option><option value="compatible">{tr("Совместимый API (Bearer)")}</option></select></label>
 <label><input type="checkbox" disabled={managed} checked={data.allow_users} onChange={e=>change("allow_users",e.currentTarget.checked)}/> {tr("Разрешить всем пользователям (иначе только администраторам)")}</label>
 <label>{tr("Адрес API (прямое подключение — HTTPS)")}<input type="url" disabled={managed} required maxLength={512} value={data.base_url} onInput={e=>change("base_url",e.currentTarget.value)}/></label>
 <label>{tr("Модель текста")}<input maxLength={128} disabled={managed} value={managed?"mango-text":data.text_model} placeholder={tr("Идентификатор модели у провайдера")} onInput={e=>change("text_model",e.currentTarget.value)}/></label>
 <label>{tr("Модель изображений")}<input maxLength={128} value={data.image_model} placeholder={tr("Оставьте пустым, чтобы отключить генерацию стикеров")} onInput={e=>change("image_model",e.currentTarget.value)}/></label>
 <label><input type="checkbox" checked={data.auto_captions??false} onChange={e=>change("auto_captions",e.currentTarget.checked)}/> {tr("Автоматически создавать субтитры новых видео")}</label>
 <label>{tr("Модель распознавания с временными метками")}<input maxLength={128} value={data.speech_model??""} placeholder={tr("Модель с verbose_json и segments")} onInput={e=>change("speech_model",e.currentTarget.value)}/></label><p class="muted">{tr("Аудиодорожка новых видео передаётся настроенному провайдеру. Нужен совместимый audio/transcriptions API с временными метками. На каждые начатые 5 минут видео резервируется один запрос; максимум 6 резервов. Исправления автора сохраняются.")}</p>
 <label>{tr("API-ключ")}<input type="password" autoComplete="new-password" maxLength={4096} disabled={managed||clear} value={key} placeholder={data.key_set?tr("Сохранён — пустое поле не меняет ключ"):tr("Введите ключ провайдера")} onInput={e=>{setKey(e.currentTarget.value);setSaved(false)}}/></label>
 <label><input type="checkbox" checked={clear} onChange={e=>{setClear(e.currentTarget.checked);setSaved(false)}}/> {tr("Удалить ключ")}</label>
 <p class="muted">{data.mode==="gateway"?(en?"30 text requests per person per day, including failed attempts. Calls may incur charges. The provider receives the selected task and text, or the AI chat question with up to ten prior exchanges. Translating new incoming messages requires both the sender’s permission and the reader’s opt-in. Links, attachments and encrypted chats are excluded from automatic translation.":"Лимит на человека — 30 текстовых запросов в сутки с учётом неудачных попыток. Запрос может быть платным. Провайдер получает выбранное задание и текст, в чате с ИИ — вопрос и до 10 последних пар сообщений. Для перевода новых входящих сообщений нужно согласие автора и читателя. Ссылки, вложения и зашифрованные чаты из автоперевода исключены."):tr("Лимит на пользователя в сутки: 30 запросов текста (включая чат с ИИ) и 5 изображений, включая неудачные попытки. Провайдер может списывать оплату за запросы. При редактировании отправляется выбранный текст; в чате с ИИ — вопрос и до 10 последних пар сообщений этого диалога. Личная переписка с другими пользователями не передаётся.")}</p>
<label>{tr("Месячный резерв, USD")}<input type="number" min="0.01" max="1000" step="0.01" value={data.monthly_microusd/1000000} onInput={e=>change("monthly_microusd",Math.round(Number(e.currentTarget.value)*1000000))}/></label>
 <label>{tr("Резерв на запрос, USD")}<input type="number" min="0.000001" step="0.000001" value={data.request_microusd/1000000} onInput={e=>change("request_microusd",Math.round(Number(e.currentTarget.value)*1000000))}/></label>
 <p class="muted">{tr("Резерв ограничивает попытки, но не является счётом провайдера. Ошибки также расходуют резерв. Для Mango AI оператор задаёт доверенный SOCIAL_AI_GATEWAY_URL; здесь укажите тот же адрес и отдельный ключ приложения. Пустая модель отключает соответствующую возможность. OCR здесь не подключается.")}</p>
 <button type="submit" class="primary" style="justify-self:start">{busy?tr("Сохранение…"):tr("Сохранить настройки ИИ")}</button><button type="button" onClick={async()=>{setBusy(true);setError(null);try{const r=await post<{message:string}>("/admin/ai/test",{kind:"text"});alert(r.message)}catch(e){setError(e)}finally{setBusy(false)}}}>{tr("Проверить сохранённый текстовый API · возможен расход")}</button></fieldset>{saved&&<p role="status">{tr("Сохранено. Запросы провайдеру при сохранении не отправляются.")}</p>}</form>}</section>
}
export function AIText({text,apply,publication=false,disabled=false}:{text:string;apply:(v:string)=>void;publication?:boolean;disabled?:boolean}){
 const en=useLocale()==="en";
 const enabled=useAITextAvailable(),[busy,setBusy]=useState(false);
 const [brief,setBrief]=useState(""),[tone,setTone]=useState("neutral"),[size,setSize]=useState("short");
 const [reply,setReply]=useState<{text:string;source:string}|null>(null),[error,setError]=useState<unknown>(null);
 const inFlight=useRef(false);
 if(!enabled)return null;
 const limit=publication?10000:4000;
 const locked=busy||disabled;
 const actions=[
  {name:"Улучшить текст с ИИ",task:""},
  {name:"Исправить ошибки",task:"Исправь орфографию и пунктуацию. Сохрани авторский стиль, факты и язык. Верни только исправленный текст."},
  {name:"Краткое содержание",task:"Кратко изложи основные мысли и договорённости по пунктам на языке исходного текста. Не добавляй свои выводы."},
  ...(publication?[{name:"Предложить заголовок",task:"Верни текст без изменений, добавив к нему один короткий точный заголовок на языке публикации."}]:[]),
  {name:"Сократить",task:"Сократи текст вдвое, сохрани факты, стиль и язык. Верни только результат."},
  ...(publication?[{name:"Написать по теме",task:"Напиши короткую публикацию по этой теме, не придумывай факты. Верни только текст для публикации."}]
     :[{name:"Перевести на русский",task:"Переведи текст на русский язык. Верни только перевод."}])
 ];
 async function generate(kind:"publication"|"chat"|"text",prompt:string){
  if(inFlight.current||locked||!prompt.trim()||[...prompt].length>4000)return;
  inFlight.current=true;setBusy(true);setError(null);setReply(null);
  try{
   const res=await post<{text:string}>("/ai/generate",{kind,prompt,request_id:crypto.randomUUID()});
   if(res.text.trim())setReply({source:text,text:res.text});
  }catch(e){setError(e)}finally{inFlight.current=false;setBusy(false)}
 }
 const briefPrompt=`Tone: ${tone}. Length: ${size==="short"?"up to 500":"up to 1500"} characters. Write in the language of the brief.\n\n${brief.trim()}`;
 const append=reply?text+"\n\n"+reply.text:"";
 return <aside class={publication?"post-ai-helper":undefined}><details class="chat-ai-details">
  <summary>{publication?(en?"Draft a post with AI":"Написать публикацию с ИИ"):tr("Помощь ИИ с текстом")}</summary>
  {publication&&<div class="post-ai-brief">
   <label>{en?"Topic and key facts":"Тема и основные факты"}
    <textarea rows={3} disabled={locked} value={brief} maxLength={3500} placeholder={en?"What should readers know?":"О чём рассказать читателям? Укажите важные детали."} onInput={e=>{setBrief(e.currentTarget.value);setReply(null)}}/>
   </label>
   <div class="post-ai-options">
    <label>{en?"Tone":"Стиль"}<select value={tone} disabled={locked} onChange={e=>{setTone(e.currentTarget.value);setReply(null)}}>
     <option value="neutral">{en?"Neutral":"Нейтральный"}</option><option value="friendly">{en?"Friendly":"Дружелюбный"}</option><option value="formal">{en?"Formal":"Деловой"}</option>
    </select></label>
    <label>{en?"Length":"Объём"}<select value={size} disabled={locked} onChange={e=>{setSize(e.currentTarget.value);setReply(null)}}>
     <option value="short">{en?"Up to 500 characters":"До 500 знаков"}</option><option value="long">{en?"Up to 1500 characters":"До 1500 знаков"}</option>
    </select></label>
   </div>
   <p class="muted">{en?"The AI provider will receive only the brief and options. Check the facts before posting.":"Провайдер ИИ получит только тему, факты и параметры. Проверьте факты перед публикацией."}</p>
   <button class="primary" type="button" disabled={locked||!brief.trim()} onClick={()=>void generate("publication",briefPrompt)}>{en?"Create draft":"Создать черновик"}</button>
  </div>}
  {(!publication||!!text.trim())&&<div>
    <p class="muted">{en?"The actions below send the current draft, including links, and the task to the AI provider. Attachments stay here.":"Для действий ниже провайдер ИИ получит выбранное задание и текст черновика, включая ссылки. Вложения не отправляются."}</p>
    <div class="network-line">{actions.map(a=>{
      const prompt=a.task?a.task+"\n\n"+text:text;
      return <button key={a.name} type="button" class="ghost" disabled={locked||!text.trim()||[...prompt].length>4000} onClick={()=>void generate(a.task?"chat":"text",prompt)}>{tr(a.name)}</button>
    })}</div>
    {[...text].length>3800&&<small>{en?"The task and text can contain up to 4000 characters.":"Задание вместе с текстом может содержать до 4000 символов."}</small>}
  </div>}
  {busy&&<p role="status">{tr("ИИ работает…")}</p>}
  <ErrorLine error={error}/>
  {reply&&<div class="ai-draft-preview"><p dir="auto" style="white-space:pre-wrap;overflow-wrap:anywhere">{reply.text}</p>
    {text!==reply.source&&<p>{en?"The draft has changed. Generate a new version.":"Черновик изменился. Запросите новый вариант."}</p>}
    {reply.text.length>limit&&<p>{en?"The response is too long.":"Ответ длиннее допустимого размера."}</p>}
    <button type="button" class="primary" disabled={locked||text!==reply.source||reply.text.length>limit} onClick={()=>{apply(reply.text);setReply(null)}}>{publication&&text.trim()?(en?"Replace draft text":"Заменить текст черновика"):tr("Вставить в черновик")}</button>
    {publication&&text.trim()&&<button type="button" class="ghost" disabled={locked||text!==reply.source||append.length>limit} onClick={()=>{apply(append);setReply(null)}}>{en?"Append":"Добавить в конец"}</button>}
    <button type="button" class="ghost" onClick={()=>setReply(null)}>{tr("Отмена")}</button>
  </div>}
 </details></aside>
}
export function AISticker({created,onWorking,attach}:{attach?:QueueLiveFile;created:(p:Photo)=>Promise<void>;onWorking?:(busy:boolean)=>void}){
 useLocale();
 useChatDesign();
 const [enabled,setEnabled]=useState<boolean|null>(null),[references,setReferences]=useState(false),[prompt,setPrompt]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const [mode,setMode]=useState<"draw"|"upload"|"text">("draw"),[hasDrawing,setHasDrawing]=useState(false);
 const canvas=useRef<HTMLCanvasElement>(null),drawingSource=useRef<Photo>(),inFlight=useRef(false);
 const [file,setFile]=useState<File>(),[preview,setPreview]=useState(""),[source,setSource]=useState<Photo>(),[result,setResult]=useState<Photo>(),[saved,setSaved]=useState(false);
 const [referenceFile,setReferenceFile]=useState<File>(),[referencePreview,setReferencePreview]=useState(""),[reference,setReference]=useState<Photo>();
 useEffect(()=>{void get<{images:boolean;image_references:boolean}>("/ai/status").then(x=>{setEnabled(x.images);setReferences(x.image_references)}).catch(()=>setEnabled(false))},[]);
 useEffect(()=>{if(!file){setPreview("");return}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file]);
 useEffect(()=>{if(!referenceFile){setReferencePreview("");return}const url=URL.createObjectURL(referenceFile);setReferencePreview(url);return()=>URL.revokeObjectURL(url)},[referenceFile]);
 const hasBase=mode==="draw"?hasDrawing:mode==="upload"?!!(file||source):false;
 function validFile(selected:File){if(!["image/png","image/jpeg","image/gif"].includes(selected.type)||selected.size>10*1024*1024){setError(new Error(tr("Выберите PNG, JPEG или GIF до 10 МБ")));return false}setError(null);return true}
 async function saveResult(photo:Photo){await created(photo);setSaved(true)}
 async function generate(){if(inFlight.current||!prompt.trim()||(mode!=="text"&&!hasBase))return;inFlight.current=true;setBusy(true);onWorking?.(true);setError(null);try{
  let base:Photo|undefined;
  if(mode==="draw"&&canvas.current){base=drawingSource.current;if(!base){base=await upload<Photo>("/media",await drawingFile(canvas.current),{purpose:"sticker"});drawingSource.current=base}}
  if(mode==="upload"){base=source;if(file){base=await upload<Photo>("/media",file,{purpose:"sticker"});setSource(base);setFile(undefined)}}
  let example=reference;
  if(base&&references&&referenceFile){example=await upload<Photo>("/media",referenceFile,{purpose:"sticker"});setReference(example);setReferenceFile(undefined)}
  const photo=await post<Photo>("/ai/generate",{kind:"image",prompt:prompt.trim(),...(base?{source_media_id:base.id}:{}),...(base&&references&&example?{reference_media_id:example.id}:{})});setResult(photo);setSaved(false);await saveResult(photo);
 }catch(e){setError(e)}finally{inFlight.current=false;setBusy(false);onWorking?.(false)}}
 if(!enabled)return onWorking?<p role="status">{enabled===null?tr("Проверяем доступность ИИ…"):tr("Генерация с ИИ недоступна. В разделе «Создать стикер» можно добавить текст и эмодзи.")}</p>:null;
 return <div class="ai-sticker-editor" aria-busy={busy}><h4><Icon name="sticker"/> {tr("Стикер с ИИ")}</h4>
 <p class="muted">{tr("Нарисуйте идею, опишите изменения и при желании добавьте картинку-пример.")}</p>
 <div class="graffiti-modes" role="group" aria-label={tr("Основа стикера")}>
 {([['draw',tr("Нарисовать")],['upload',tr("Загрузить картинку")],['text',tr("По описанию")]] as const).map(([value,label])=><button key={value} type="button" aria-pressed={mode===value} disabled={busy} onClick={()=>{setMode(value);setError(null)}}>{label}</button>)}
 </div>
 <div hidden={mode!=="draw"}><Graffiti canvasRef={canvas} disabled={busy} changed={ink=>{drawingSource.current=undefined;setHasDrawing(ink)}}/></div>
 <div hidden={mode!=="upload"}><label class="ai-sticker-file">{tr("Исходная картинка")}<input type="file" accept="image/png,image/jpeg,image/gif" disabled={busy} aria-label={tr("Изображение для изменения с ИИ")} onChange={e=>{const selected=e.currentTarget.files?.[0];e.currentTarget.value="";if(selected&&validFile(selected)){setFile(selected);setSource(undefined)}}}/></label>
 {(preview||source)&&<div class="ai-sticker-source"><img src={preview||source?.thumb_url||source?.url} alt={tr("Исходная картинка для ИИ")}/><button type="button" class="ghost" disabled={busy} onClick={()=>{setFile(undefined);setSource(undefined)}}>{tr("Убрать исходную картинку")}</button></div>}</div>
 <label class="graffiti-description">{mode==="text"?tr("Стикер с ИИ: опишите картинку"):tr("Что улучшить с ИИ?")}<textarea maxLength={1000} disabled={busy} value={prompt} placeholder={mode==="text"?tr("Например: весёлый кот машет лапой"):tr("Например: сохрани мой рисунок, сделай линии аккуратнее, а цвета — как на примере")} onInput={e=>setPrompt(e.currentTarget.value)}/></label>
 {mode!=="text"&&<div class="graffiti-reference"><label class="ai-sticker-file"><Icon name="photo"/> {tr("Картинка-пример")} <span class="muted">{tr("· необязательно")}</span><input type="file" accept="image/png,image/jpeg,image/gif" disabled={busy||!references} aria-label={tr("Картинка-пример для ИИ")} onChange={e=>{const selected=e.currentTarget.files?.[0];e.currentTarget.value="";if(selected&&validFile(selected)){setReferenceFile(selected);setReference(undefined)}}}/></label>
 {references?<p class="muted">{tr("Пример задаёт стиль и детали, а основой остаётся ваш рисунок или исходная картинка.")}</p>:<p class="muted">{tr("Выбранная модель ИИ не поддерживает отдельный пример. Можно улучшить исходник по описанию.")}</p>}
 {(referencePreview||reference)&&<div class="ai-sticker-source"><img src={referencePreview||reference?.thumb_url||reference?.url} alt={tr("Картинка-пример для ИИ")}/><button type="button" disabled={busy} onClick={()=>{setReferenceFile(undefined);setReference(undefined)}}>{tr("Убрать пример")}</button></div>}</div>}
 <p class="muted">{mode!=="text"?tr("Исходник, описание и выбранный пример будут отправлены провайдеру ИИ."):tr("Описание будет отправлено провайдеру ИИ.")} {tr("Результат сохранится в стикерах. Каждый новый вариант использует лимит ИИ.")}</p>
 <button class="primary graffiti-generate" type="button" disabled={busy||!prompt.trim()||(mode!=="text"&&!hasBase)} onClick={()=>void generate()}>{busy?tr("Создаём вариант…"):mode!=="text"?tr("Улучшить с ИИ"):result?tr("Создать ещё вариант"):tr("Создать с ИИ")}</button><ErrorLine error={error}/>
 {result&&<div class="ai-sticker-result"><img src={result.url} alt={tr("Созданный стикер")}/><div><h5>{tr("Результат ИИ")}</h5>{attach&&<AnimateResult key={result.id} photo={result} disabled={busy} attach={attach}/>}{saved?<p role="status">{tr("Сохранён в «Моих стикерах»")}</p>:<button type="button" class="ghost" disabled={busy} onClick={async()=>{setBusy(true);onWorking?.(true);setError(null);try{await saveResult(result)}catch(e){setError(e)}finally{setBusy(false);onWorking?.(false)}}}>{tr("Сохранить стикер")}</button>}<button class="ghost" type="button" disabled={busy} onClick={()=>{setSource(result);setFile(undefined);setMode("upload");setPrompt("")}}>{tr("Изменить этот результат")}</button>{hasDrawing&&<p class="muted">{tr("Ваш рисунок сохранён на вкладке «Нарисовать» до закрытия окна.")}</p>}</div></div>}
 </div>
}

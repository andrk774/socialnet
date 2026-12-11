import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, put, post, upload, Photo } from "./api.js";
import { ErrorLine } from "./ui.js";
import { Graffiti, drawingFile } from "./graffiti.js";
import { Icon } from "./shellparts.js";
import { useChatDesign } from "./chatdialog.js";
interface Settings{auto_captions:boolean;speech_model:string;mode:string;provider:string;monthly_microusd:number;request_microusd:number;enabled:boolean;allow_users:boolean;base_url:string;text_model:string;image_model:string;key_set:boolean}
export function AIPanel(){
 const [data,setData]=useState<Settings>();const [key,setKey]=useState("");const [clear,setClear]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState<unknown>(null);const [saved,setSaved]=useState(false);
 useEffect(()=>{void get<Settings>("/admin/ai").then(setData).catch(setError)},[]);
 function change(k:keyof Settings,v:string|boolean|number){if(data)setData({...data,[k]:v});setSaved(false)}
 return <section class="music-panel"><h2>Искусственный интеллект</h2><ErrorLine error={error}/>{data&&<form onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setError(null);setSaved(false);try{await put("/admin/ai",{...data,api_key:key,clear_key:clear});setKey("");setClear(false);setData(await get<Settings>("/admin/ai"));setSaved(true)}catch(e){setError(e)}finally{setBusy(false)}}}><fieldset disabled={busy} style="display:grid;gap:14px;border:0;padding:0;min-width:0">
 <label>Режим подключения<select value={data.mode} onChange={e=>change("mode",e.currentTarget.value)}><option value="off">Выключено</option><option value="direct">Прямое подключение</option><option value="gateway">Через Mango AI</option></select></label>
 <label>Формат провайдера<select value={data.provider} onChange={e=>{const provider=e.currentTarget.value;setData({...data,provider,base_url:provider==="yandex"?"https://ai.api.cloud.yandex.net/v1":provider==="openai"?"https://api.openai.com/v1":data.base_url});setSaved(false)}}><option value="openai">OpenAI</option><option value="yandex">Yandex AI Studio (Api-Key)</option><option value="compatible">Совместимый API (Bearer)</option></select></label>
 <label><input type="checkbox" checked={data.allow_users} onChange={e=>change("allow_users",e.currentTarget.checked)}/> Разрешить всем пользователям (иначе только администраторам)</label>
 <label>Адрес API (прямое подключение — HTTPS)<input type="url" required maxLength={512} value={data.base_url} onInput={e=>change("base_url",e.currentTarget.value)}/></label>
 <label>Модель текста<input maxLength={128} value={data.text_model} placeholder="Идентификатор модели у провайдера" onInput={e=>change("text_model",e.currentTarget.value)}/></label>
 <label>Модель изображений<input maxLength={128} value={data.image_model} placeholder="Оставьте пустым, чтобы отключить генерацию стикеров" onInput={e=>change("image_model",e.currentTarget.value)}/></label>
 <label><input type="checkbox" checked={data.auto_captions??false} onChange={e=>change("auto_captions",e.currentTarget.checked)}/> Автоматически создавать субтитры новых видео</label>
 <label>Модель распознавания с временными метками<input maxLength={128} value={data.speech_model??""} placeholder="Модель с verbose_json и segments" onInput={e=>change("speech_model",e.currentTarget.value)}/></label><p class="muted">Аудиодорожка новых видео передаётся настроенному провайдеру. Нужен совместимый audio/transcriptions API с временными метками. На каждые начатые 5 минут видео резервируется один запрос; максимум 6 резервов. Исправления автора сохраняются.</p>
 <label>API-ключ<input type="password" autoComplete="new-password" maxLength={4096} disabled={clear} value={key} placeholder={data.key_set?"Сохранён — пустое поле не меняет ключ":"Введите ключ провайдера"} onInput={e=>{setKey(e.currentTarget.value);setSaved(false)}}/></label>
 <label><input type="checkbox" checked={clear} onChange={e=>{setClear(e.currentTarget.checked);setSaved(false)}}/> Удалить ключ</label>
 <p class="muted">Лимит на пользователя в сутки: 30 запросов текста (включая чат с ИИ) и 5 изображений, включая неудачные попытки. Провайдер может списывать оплату за запросы. При редактировании отправляется выбранный текст; в чате с ИИ — вопрос и до 10 последних пар сообщений этого диалога. Личная переписка с другими пользователями не передаётся.</p>
<label>Месячный резерв, USD<input type="number" min="0.01" max="1000" step="0.01" value={data.monthly_microusd/1000000} onInput={e=>change("monthly_microusd",Math.round(Number(e.currentTarget.value)*1000000))}/></label>
 <label>Резерв на запрос, USD<input type="number" min="0.000001" step="0.000001" value={data.request_microusd/1000000} onInput={e=>change("request_microusd",Math.round(Number(e.currentTarget.value)*1000000))}/></label>
 <p class="muted">Резерв ограничивает попытки, но не является счётом провайдера. Ошибки также расходуют резерв. Для Mango AI оператор задаёт доверенный SOCIAL_AI_GATEWAY_URL; здесь укажите тот же адрес и отдельный ключ приложения. Пустая модель отключает соответствующую возможность. OCR здесь не подключается.</p>
 <button type="submit" class="primary" style="justify-self:start">{busy?"Сохранение…":"Сохранить настройки ИИ"}</button><button type="button" onClick={async()=>{setBusy(true);setError(null);try{const r=await post<{message:string}>("/admin/ai/test",{kind:"text"});alert(r.message)}catch(e){setError(e)}finally{setBusy(false)}}}>Проверить сохранённый текстовый API · возможен расход</button></fieldset>{saved&&<p role="status">Сохранено. Запросы провайдеру при сохранении не отправляются.</p>}</form>}</section>
}
export function AIText({text,apply}:{text:string;apply:(v:string)=>void}){
 const [enabled,setEnabled]=useState(false);const [busy,setBusy]=useState(false);const [result,setResult]=useState("");const [error,setError]=useState<unknown>(null);
 useEffect(()=>{void get<{text:boolean}>("/ai/status").then(x=>setEnabled(x.text)).catch(()=>{})},[]);
 if(!enabled)return null;
 return <aside><details class="chat-ai-details"><summary>Помощь ИИ с текстом</summary><p class="muted">ИИ получит только текст вашего черновика.</p><button type="button" disabled={busy||!text.trim()} onClick={async()=>{setBusy(true);setError(null);setResult("");try{setResult((await post<{text:string}>("/ai/generate",{kind:"text",prompt:text})).text)}catch(e){setError(e)}finally{setBusy(false)}}}>{busy?"ИИ работает…":"Улучшить текст с ИИ"}</button><ErrorLine error={error}/>{result&&<div><p style="white-space:pre-wrap">{result}</p><button type="button" onClick={()=>{apply(result);setResult("")}}>Вставить в черновик</button><button type="button" onClick={()=>setResult("")}>Отмена</button></div>}</details></aside>
}
export function AISticker({created}:{created:(p:Photo)=>Promise<void>}){
 useChatDesign();
 const [enabled,setEnabled]=useState(false),[references,setReferences]=useState(false),[prompt,setPrompt]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const [mode,setMode]=useState<"draw"|"upload"|"text">("draw"),[hasDrawing,setHasDrawing]=useState(false);
 const canvas=useRef<HTMLCanvasElement>(null),drawingSource=useRef<Photo>(),inFlight=useRef(false);
 const [file,setFile]=useState<File>(),[preview,setPreview]=useState(""),[source,setSource]=useState<Photo>(),[result,setResult]=useState<Photo>(),[saved,setSaved]=useState(false);
 const [referenceFile,setReferenceFile]=useState<File>(),[referencePreview,setReferencePreview]=useState(""),[reference,setReference]=useState<Photo>();
 useEffect(()=>{void get<{images:boolean;image_references:boolean}>("/ai/status").then(x=>{setEnabled(x.images);setReferences(x.image_references)}).catch(()=>{})},[]);
 useEffect(()=>{if(!file){setPreview("");return}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file]);
 useEffect(()=>{if(!referenceFile){setReferencePreview("");return}const url=URL.createObjectURL(referenceFile);setReferencePreview(url);return()=>URL.revokeObjectURL(url)},[referenceFile]);
 const hasBase=mode==="draw"?hasDrawing:mode==="upload"?!!(file||source):false;
 function validFile(selected:File){if(!["image/png","image/jpeg","image/gif"].includes(selected.type)||selected.size>10*1024*1024){setError(new Error("Выберите PNG, JPEG или GIF до 10 МБ"));return false}setError(null);return true}
 async function saveResult(photo:Photo){await created(photo);setSaved(true)}
 async function generate(){if(inFlight.current||!prompt.trim()||(mode!=="text"&&!hasBase))return;inFlight.current=true;setBusy(true);setError(null);try{
  let base:Photo|undefined;
  if(mode==="draw"&&canvas.current){base=drawingSource.current;if(!base){base=await upload<Photo>("/media",await drawingFile(canvas.current),{purpose:"sticker"});drawingSource.current=base}}
  if(mode==="upload"){base=source;if(file){base=await upload<Photo>("/media",file,{purpose:"sticker"});setSource(base);setFile(undefined)}}
  let example=reference;
  if(base&&references&&referenceFile){example=await upload<Photo>("/media",referenceFile,{purpose:"sticker"});setReference(example);setReferenceFile(undefined)}
  const photo=await post<Photo>("/ai/generate",{kind:"image",prompt:prompt.trim(),...(base?{source_media_id:base.id}:{}),...(base&&references&&example?{reference_media_id:example.id}:{})});setResult(photo);setSaved(false);await saveResult(photo);
 }catch(e){setError(e)}finally{inFlight.current=false;setBusy(false)}}
 if(!enabled)return null;
 return <div class="ai-sticker-editor" aria-busy={busy}><h4><Icon name="sticker"/> Стикер с ИИ</h4>
 <p class="muted">Нарисуйте идею, опишите изменения и при желании добавьте картинку-пример.</p>
 <div class="graffiti-modes" role="group" aria-label="Основа стикера">
 {([['draw','Нарисовать'],['upload','Загрузить картинку'],['text','По описанию']] as const).map(([value,label])=><button key={value} type="button" aria-pressed={mode===value} disabled={busy} onClick={()=>{setMode(value);setError(null)}}>{label}</button>)}
 </div>
 <div hidden={mode!=="draw"}><Graffiti canvasRef={canvas} disabled={busy} changed={ink=>{drawingSource.current=undefined;setHasDrawing(ink)}}/></div>
 <div hidden={mode!=="upload"}><label class="ai-sticker-file">Исходная картинка<input type="file" accept="image/png,image/jpeg,image/gif" disabled={busy} aria-label="Изображение для изменения с ИИ" onChange={e=>{const selected=e.currentTarget.files?.[0];e.currentTarget.value="";if(selected&&validFile(selected)){setFile(selected);setSource(undefined)}}}/></label>
 {(preview||source)&&<div class="ai-sticker-source"><img src={preview||source?.thumb_url||source?.url} alt="Исходная картинка для ИИ"/><button type="button" class="ghost" disabled={busy} onClick={()=>{setFile(undefined);setSource(undefined)}}>Убрать исходную картинку</button></div>}</div>
 <label class="graffiti-description">{mode==="text"?"Стикер с ИИ: опишите картинку":"Что улучшить с ИИ?"}<textarea maxLength={1000} disabled={busy} value={prompt} placeholder={mode==="text"?"Например: весёлый кот машет лапой":"Например: сохрани мой рисунок, сделай линии аккуратнее, а цвета — как на примере"} onInput={e=>setPrompt(e.currentTarget.value)}/></label>
 {mode!=="text"&&<div class="graffiti-reference"><label class="ai-sticker-file"><Icon name="photo"/> Картинка-пример <span class="muted">· необязательно</span><input type="file" accept="image/png,image/jpeg,image/gif" disabled={busy||!references} aria-label="Картинка-пример для ИИ" onChange={e=>{const selected=e.currentTarget.files?.[0];e.currentTarget.value="";if(selected&&validFile(selected)){setReferenceFile(selected);setReference(undefined)}}}/></label>
 {references?<p class="muted">Пример задаёт стиль и детали, а основой остаётся ваш рисунок или исходная картинка.</p>:<p class="muted">Выбранная модель ИИ не поддерживает отдельный пример. Можно улучшить исходник по описанию.</p>}
 {(referencePreview||reference)&&<div class="ai-sticker-source"><img src={referencePreview||reference?.thumb_url||reference?.url} alt="Картинка-пример для ИИ"/><button type="button" disabled={busy} onClick={()=>{setReferenceFile(undefined);setReference(undefined)}}>Убрать пример</button></div>}</div>}
 <p class="muted">{mode!=="text"?"Исходник, описание и выбранный пример будут отправлены провайдеру ИИ.":"Описание будет отправлено провайдеру ИИ."} Результат сохранится в стикерах. Каждый новый вариант использует лимит ИИ.</p>
 <button class="primary graffiti-generate" type="button" disabled={busy||!prompt.trim()||(mode!=="text"&&!hasBase)} onClick={()=>void generate()}>{busy?"Создаём вариант…":mode!=="text"?"Улучшить с ИИ":result?"Создать ещё вариант":"Создать с ИИ"}</button><ErrorLine error={error}/>
 {result&&<div class="ai-sticker-result"><img src={result.url} alt="Созданный стикер"/><div><h5>Результат ИИ</h5>{saved?<p role="status">Сохранён в «Моих стикерах»</p>:<button type="button" class="ghost" disabled={busy} onClick={async()=>{setBusy(true);setError(null);try{await saveResult(result)}catch(e){setError(e)}finally{setBusy(false)}}}>Сохранить стикер</button>}<button class="ghost" type="button" disabled={busy} onClick={()=>{setSource(result);setFile(undefined);setMode("upload");setPrompt("")}}>Изменить этот результат</button>{hasDrawing&&<p class="muted">Ваш рисунок сохранён на вкладке «Нарисовать» до закрытия окна.</p>}</div></div>}
 </div>
}

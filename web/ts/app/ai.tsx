import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, put, post, upload, Photo } from "./api.js";
import { ErrorLine } from "./ui.js";
interface Settings{mode:string;provider:string;monthly_microusd:number;request_microusd:number;enabled:boolean;allow_users:boolean;base_url:string;text_model:string;image_model:string;key_set:boolean}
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
 <label>API-ключ<input type="password" autoComplete="new-password" maxLength={4096} disabled={clear} value={key} placeholder={data.key_set?"Сохранён — пустое поле не меняет ключ":"Введите ключ провайдера"} onInput={e=>{setKey(e.currentTarget.value);setSaved(false)}}/></label>
 <label><input type="checkbox" checked={clear} onChange={e=>{setClear(e.currentTarget.checked);setSaved(false)}}/> Удалить ключ</label>
 <p class="muted">Лимит на пользователя в сутки: 30 запросов текста (включая чат с ИИ) и 5 изображений, включая неудачные попытки. Провайдер может списывать оплату за запросы. При редактировании отправляется выбранный текст; в чате с ИИ — вопрос и до 10 последних пар сообщений этого диалога. Личная переписка с другими пользователями не передаётся.</p>
<label>Месячный резерв, USD<input type="number" min="0.01" max="1000" step="0.01" value={data.monthly_microusd/1000000} onInput={e=>change("monthly_microusd",Math.round(Number(e.currentTarget.value)*1000000))}/></label>
 <label>Резерв на запрос, USD<input type="number" min="0.000001" step="0.000001" value={data.request_microusd/1000000} onInput={e=>change("request_microusd",Math.round(Number(e.currentTarget.value)*1000000))}/></label>
 <p class="muted">Резерв ограничивает попытки, но не является счётом провайдера. Ошибки также расходуют резерв. Для Mango AI оператор задаёт доверенный SOCIAL_AI_GATEWAY_URL; здесь укажите тот же адрес и отдельный ключ приложения. Пустая модель отключает соответствующую возможность. OCR и речь здесь не подключаются.</p>
 <button type="submit" class="primary" style="justify-self:start">{busy?"Сохранение…":"Сохранить настройки ИИ"}</button><button type="button" onClick={async()=>{setBusy(true);setError(null);try{const r=await post<{message:string}>("/admin/ai/test",{kind:"text"});alert(r.message)}catch(e){setError(e)}finally{setBusy(false)}}}>Проверить сохранённый текстовый API · возможен расход</button></fieldset>{saved&&<p role="status">Сохранено. Запросы провайдеру при сохранении не отправляются.</p>}</form>}</section>
}
export function AIText({text,apply}:{text:string;apply:(v:string)=>void}){
 const [enabled,setEnabled]=useState(false);const [busy,setBusy]=useState(false);const [result,setResult]=useState("");const [error,setError]=useState<unknown>(null);
 useEffect(()=>{void get<{text:boolean}>("/ai/status").then(x=>setEnabled(x.text)).catch(()=>{})},[]);
 if(!enabled)return null;
 return <aside><details class="chat-ai-details"><summary>Помощь ИИ с текстом</summary><p class="muted">ИИ получит только текст вашего черновика.</p><button type="button" disabled={busy||!text.trim()} onClick={async()=>{setBusy(true);setError(null);setResult("");try{setResult((await post<{text:string}>("/ai/generate",{kind:"text",prompt:text})).text)}catch(e){setError(e)}finally{setBusy(false)}}}>{busy?"ИИ работает…":"Улучшить текст с ИИ"}</button><ErrorLine error={error}/>{result&&<div><p style="white-space:pre-wrap">{result}</p><button type="button" onClick={()=>{apply(result);setResult("")}}>Вставить в черновик</button><button type="button" onClick={()=>setResult("")}>Отмена</button></div>}</details></aside>
}
export function AISticker({created}:{created:(p:Photo)=>Promise<void>}){
 const [enabled,setEnabled]=useState(false),[prompt,setPrompt]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const [file,setFile]=useState<File>(),[preview,setPreview]=useState(""),[source,setSource]=useState<Photo>(),[result,setResult]=useState<Photo>(),[saved,setSaved]=useState(false);
 useEffect(()=>{void get<{images:boolean}>("/ai/status").then(x=>setEnabled(x.images)).catch(()=>{})},[]);
 useEffect(()=>{if(!file){setPreview("");return}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file]);
 async function saveResult(photo:Photo){await created(photo);setSaved(true)}
 async function generate(){if(busy||!prompt.trim())return;setBusy(true);setError(null);try{
  let base=source;if(file){base=await upload<Photo>("/media",file,{purpose:"sticker"});setSource(base);setFile(undefined)}
  const photo=await post<Photo>("/ai/generate",{kind:"image",prompt:prompt.trim(),...(base?{source_media_id:base.id}:{})});setResult(photo);setSaved(false);await saveResult(photo);
 }catch(e){setError(e)}finally{setBusy(false)}}
 if(!enabled)return null;
 return <div class="ai-sticker-editor"><h4>Стикер с ИИ</h4><label class="ai-sticker-file">Исходная картинка <span class="muted">· необязательно</span><input type="file" accept="image/png,image/jpeg,image/gif" disabled={busy} aria-label="Изображение для изменения с ИИ" onChange={e=>{const selected=e.currentTarget.files?.[0];e.currentTarget.value="";if(!selected)return;if(selected.size>10*1024*1024){setError(new Error("Выберите изображение до 10 МБ"));return}setFile(selected);setSource(undefined);setError(null)}}/></label>
 {(preview||source)&&<div class="ai-sticker-source"><img src={preview||source?.thumb_url||source?.url} alt="Исходная картинка для ИИ"/><button type="button" class="ghost" disabled={busy} onClick={()=>{setFile(undefined);setSource(undefined)}}>Убрать исходную картинку</button></div>}
 <label>{file||source?"Что изменить в картинке?":"Стикер с ИИ: опишите картинку"}<textarea maxLength={1000} disabled={busy} value={prompt} placeholder={file||source?"Например: добавь солнечные очки и сделай фон прозрачным":"Например: весёлый кот машет лапой"} onInput={e=>setPrompt(e.currentTarget.value)}/></label>
 <p class="muted">{file||source?"Исходная картинка и описание будут отправлены провайдеру ИИ.":"Описание будет отправлено провайдеру ИИ."} Результаты сохраняются в стикерах. Каждый новый вариант использует лимит ИИ.</p>
 <button class="primary" type="button" disabled={busy||!prompt.trim()} onClick={()=>void generate()}>{busy?"Создаём вариант…":file||source?"Изменить с ИИ":result?"Создать ещё вариант":"Создать с ИИ"}</button><ErrorLine error={error}/>
 {result&&<div class="ai-sticker-result"><img src={result.url} alt="Созданный стикер"/><div>{saved?<p role="status">Сохранён в «Моих стикерах»</p>:<button class="ghost" disabled={busy} onClick={async()=>{setBusy(true);setError(null);try{await saveResult(result)}catch(e){setError(e)}finally{setBusy(false)}}}>Сохранить стикер</button>}<button class="ghost" type="button" disabled={busy} onClick={()=>{setSource(result);setFile(undefined);setPrompt("")}}>Изменить этот результат</button></div></div>}
 </div>
}

import {h} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {get,post,del} from "./api.js";
import {ErrorLine,useLoad} from "./ui.js";
import type {HostedCode} from "./hostedapps.js";

export {readPreviewFiles} from "./hostedpackage.js";
import {readPreviewFiles,codeReady,codeBytes,defaultHostingLimits} from "./hostedpackage.js";
import type {HostingLimits} from "./hostedpackage.js";

export function PreviewFileUpload({onLoaded}:{onLoaded:(code:HostedCode)=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[loaded,setLoaded]=useState<HostedCode|null>(null);
 const limits=useLoad(()=>get<HostingLimits>("/app-directory/hosting-limits"),[]);
 async function upload(input:HTMLInputElement){const files=Array.from(input.files||[]);if(!files.length)return;setBusy(true);setError(null);try{const code=await readPreviewFiles(files,limits.data||defaultHostingLimits);onLoaded(code);setLoaded(code)}catch(e){setError(e)}finally{setBusy(false);input.value=""}}
 return <section class="stack"><div class="row"><label>Выбрать файлы<input type="file" multiple accept=".html,.htm,.css,.js,.mjs,.json,.txt" disabled={busy} onChange={e=>void upload(e.currentTarget)}/></label><label>Выбрать папку<input type="file" multiple {...({webkitdirectory:""} as any)} disabled={busy} onChange={e=>void upload(e.currentTarget)}/></label></div><ErrorLine error={error||limits.error}/>{loaded&&<p role="status">Загружено файлов: {loaded.files?.length}</p>}<p class="hint">Несколько HTML, CSS и JavaScript, модули MJS, данные JSON и TXT. До {(limits.data||defaultHostingLimits).max_files} файлов и {Math.floor((limits.data||defaultHostingLimits).max_bytes/1048576)} МиБ на пакет — лимит задаёт администратор сервера. Загрузка заменяет код. Для вложенных папок используйте «Выбрать папку», сохраняйте относительные ссылки. Внешние библиотеки и API доступны по HTTPS; для запросов API сервер должен разрешать CORS. Пароли и секретные API-ключи в код не вставляйте.</p></section>;
}

interface Preview{id:number;created_at:string;expires_at:string;url?:string}
export function AppPreviews({id,code}:{id:number;code:HostedCode}){
 const limits=useLoad(()=>get<HostingLimits>("/app-directory/hosting-limits"),[]);
 const list=useLoad(()=>get<{items:Preview[]}>(`/app-directory/${id}/previews`),[id]);
 const [created,setCreated]=useState<Preview|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[copied,setCopied]=useState(false);
 const url=created?.url?new URL(created.url,location.origin).href:"";
 return <section class="library-panel stack"><h2>Тестовая HTTPS-ссылка</h2><p>Создайте отдельный предпросмотр текущего кода, включая несохранённые изменения. Публикация в каталоге не требуется.</p><p class="hint">Ссылка доступна каждому, кому вы её передадите, без входа. Срок — 7 дней, максимум 5 действующих ссылок. Каждая открывает зафиксированную версию. Отзыв блокирует новые открытия; уже открытое окно продолжит работать до закрытия.</p><ErrorLine error={error||list.error}/><button type="button" class="primary" disabled={busy||!codeReady(code)||codeBytes(code)>(limits.data||defaultHostingLimits).max_bytes} onClick={async()=>{setBusy(true);setError(null);try{setCreated(await post<Preview>(`/app-directory/${id}/previews`,{code}));setCopied(false);list.reload()}catch(e){setError(e)}finally{setBusy(false)}}}>{busy?"Подождите…":"Создать тестовую ссылку"}</button>
 {created&&<div class="stack"><label>Ссылка на предпросмотр<input readOnly value={url} onFocus={e=>e.currentTarget.select()}/></label><div class="row"><a class="primary" href={url} target="_blank" rel="noopener noreferrer" data-external>Открыть предпросмотр ↗</a><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(url);setCopied(true)}catch{setError(new Error("Выделите и скопируйте ссылку из поля."))}}}>{copied?"Скопировано":"Копировать ссылку"}</button></div><p>Сохраните ссылку сейчас: после перезагрузки страницы она не показывается повторно.</p></div>}
 {list.data?.items.map(p=><div class="row" key={p.id}><span>Версия от {new Date(p.created_at).toLocaleString()} · до {new Date(p.expires_at).toLocaleString()}</span><button type="button" class="ghost" disabled={busy} onClick={async()=>{setBusy(true);setError(null);try{await del(`/app-directory/${id}/previews/${p.id}`);if(created?.id===p.id)setCreated(null);list.reload()}catch(e){setError(e)}finally{setBusy(false)}}}>Отозвать ссылку</button></div>)}
 </section>;
}

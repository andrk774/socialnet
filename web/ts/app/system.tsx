import {NetworkEditor} from "./network-editor.js";
import { Setup } from "./setup.js";
import { can } from "./session.js";
import { translate as t, useLocale } from "./i18n.js";
import { SiteSettingsPanel } from "./site-settings.js";
import { AndroidRuntimePanel } from "./android-runtime-settings.js";
import { AIPanel } from "./ai.js";
import { SMTPPanel } from "./smtp.js";
import { TURNPanel } from "./turn.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get,post,put } from "./api.js";
import { ErrorLine, Loading } from "./ui.js";
import { KubernetesPanel } from "./kubernetes.js";

interface SystemState {
 media_disk?:{free:number;total:number;low:boolean}|null;
 at: string; started_at: string; uptime_seconds: number; database_ok: boolean; redis: string;
 heap_bytes: number; runtime_bytes: number; goroutines: number; websockets: number;
 requests: number; errors_5xx: number; mean_latency_ms: number;
 pool: Record<string, number>; queues: Record<string, number> | null; backup: Record<string, number> | null;
}
interface ScannerStatus {
 shared:boolean; target:string; targets?:string[]; timeout:number; invalid:boolean; disabled:boolean;
}
function AntivirusPanel(){
 const en=useLocale()==="en";
 const [info,setInfo]=useState<ScannerStatus|null>(null);
 const [revision,reload]=useState(0);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState<Error|null>(null);
 const [message,show]=useState("");
 useEffect(()=>{
  const controller=new AbortController();
  setError(null);
  get<ScannerStatus>("/admin/antivirus",controller.signal).then(setInfo).catch(e=>{if(!controller.signal.aborted)setError(e)});
  return ()=>controller.abort();
 },[revision]);
 if(!info)return error?<div><ErrorLine error={error}/><button onClick={()=>reload(revision+1)}>{en?"Retry":"Повторить"}</button></div>:<Loading/>;
 const state=info;
 function edit(update:Partial<ScannerStatus>){
  setInfo({...state,...update});setError(null);show(en?"Unsaved changes":"Изменения не сохранены.");
 }
 async function submit(save:boolean){
  if(busy||state.disabled||save&&state.shared)return;
  const body=state.shared?{}:{target:state.target,timeout:state.timeout};
  setBusy(true);setError(null);show(en?"Checking a sample file…":"Проверяем тестовый файл…");
  try{
   if(save)setInfo(await put<ScannerStatus>("/admin/antivirus",body));
   else await post("/admin/antivirus/test",body);
   show(save?(en?"Scanner verified. Settings saved.":"Проверка пройдена. Настройки сохранены."):(en?"Sample checked by ClamAV.":"ClamAV проверил тестовый файл."));
  }catch(e){setError(e as Error);show("")}
  finally{setBusy(false)}
 }
 const disabled=busy||state.disabled||(!state.shared&&(!Number.isInteger(state.timeout)||state.timeout<5||state.timeout>180));
 return <section class="music-panel" aria-label="ClamAV">
  {state.shared?<div class="row">
   <a href="https://id.mangoecosystem.ru/admin/mango-ecosystem/console/mango/admin/antivirus" target="_blank" rel="noopener noreferrer">{t("system.clamav")}</a>
   <span class="muted">{t("system.clamavHint")}</span>
  </div>:<>
   <h3>{en?"File scanning · Local ClamAV":"Проверка файлов · Свой ClamAV"}</h3>
   <p class="muted">{en?"Choose a scanner approved by your server operator.":"Выберите сканер из списка разрешённых владельцем сервера."}</p>
   <div class="row">
    <label>{en?"Scanner address":"Адрес сканера"}<select disabled={busy} value={state.target} onChange={e=>edit({target:e.currentTarget.value})}>{state.targets?.map(a=><option key={a} value={a}>{a}</option>)}</select></label>
    <label>{en?"Timeout (5–180 s)":"Время ожидания (5–180 с)"}<input type="number" min={5} max={180} disabled={busy} value={state.timeout||""} onInput={e=>edit({timeout:Number(e.currentTarget.value)})}/></label>
   </div>
  </>}
  {state.disabled&&<p>{en?"Scanning disabled by server configuration.":"Проверка отключена в конфигурации сервера."}</p>}
  {state.invalid&&<p>{en?"Invalid settings. Select an available scanner.":"Настройки недействительны. Выберите доступный сканер."}</p>}
  <div class="row">
   <button type="button" class="ghost" disabled={disabled} onClick={()=>submit(false)}>{en?"Test connection":"Проверить подключение"}</button>
   {!state.shared&&<button type="button" class="primary" disabled={disabled} onClick={()=>submit(true)}>{en?"Test and save":"Проверить и сохранить"}</button>}
  </div>
  <span role="status">{message}</span><ErrorLine error={error}/>
 </section>;
}

export function SystemTab() {
 useLocale();
 return <>
  {can("system.manage") && <AntivirusPanel/>}
  {can("system.read") && <SystemMonitor/>}
 </>;
}

function SystemMonitor() {
 const [data, setData] = useState<SystemState>();
 const [error, setError] = useState<unknown>(null);
 const [history, setHistory] = useState<SystemState[]>([]);
 const [refresh, setRefresh] = useState(0);
 useEffect(() => {
   let live = true; let timer: ReturnType<typeof setTimeout>;
   const poll = async () => {
     try { const next = await get<SystemState>("/admin/system"); if (live) { setData(next); setError(null); setHistory((old) => [...(old.at(-1)?.started_at === next.started_at ? old : []), next].slice(-60)); } }
     catch (e) { if (live) setError(e); }
     finally { if (live) timer = setTimeout(poll, 10000); }
   };
   void poll(); return () => { live = false; clearTimeout(timer); };
 }, [refresh]);
 if (!data) return error ? <ErrorLine error={error}/> : <Loading/>;
 const mib = (v: number) => (v / 1048576).toFixed(1) + " МБ";
 const prev = history.at(-2);
 const seconds = prev ? (Date.parse(data.at) - Date.parse(prev.at)) / 1000 : 0;
 const rate = prev && seconds > 0 ? Math.max(0, (data.requests - prev.requests) / seconds).toFixed(1) : "—";
 const tiles = [["PostgreSQL", data.database_ok ? "Доступен" : "Ошибка"], ["Redis", data.redis === "ok" ? "Доступен" : data.redis === "disabled" ? "Не настроен" : "Ошибка"], ["Время работы API", `${Math.floor(data.uptime_seconds / 60)} мин`], ["Память объектов Go", mib(data.heap_bytes)], ["Память среды Go", mib(data.runtime_bytes)], ["Горутины", data.goroutines], ["WebSocket-соединения", data.websockets], ["Запросов с запуска", data.requests], ["Ошибок HTTP 5xx с запуска", data.errors_5xx], ["Запросов в секунду", rate], ["Среднее время с запуска", `${data.mean_latency_ms.toFixed(1)} мс`], ["Соединения БД: занято / максимум", `${data.pool.acquired} / ${data.pool.max}`]];
 const max = Math.max(1, ...history.map((x) => x.heap_bytes));
 const points = history.map((x, i) => `${i * 600 / Math.max(1, history.length - 1)},${110 - x.heap_bytes / max * 95}`).join(" ");
 return <section class="system-monitor"><div class="row"><button class="ghost" onClick={() => setRefresh((n) => n + 1)}>Обновить</button><span class="muted">Обновление каждые 10 секунд · {new Date(data.at).toLocaleTimeString("ru")}</span></div><ErrorLine error={error} />{error && <p class="error">Показаны последние полученные данные.</p>}
 <p class="muted">Показатели текущего процесса API. Счётчики обнуляются при его перезапуске.</p>
 {data.media_disk&&<div class="network-disk" data-low={String(data.media_disk.low)}>
 <strong>Диск с медиафайлами</strong>
 <progress aria-label="Занято на диске" value={Math.max(0,data.media_disk.total-data.media_disk.free)} max={data.media_disk.total}/>
 <span>Свободно {(data.media_disk.free/2**30).toFixed(2)} из {(data.media_disk.total/2**30).toFixed(2)} ГиБ</span>
 {data.media_disk.low&&<strong role="alert">Мало места. Перед обновлением освободите место или расширьте том.</strong>}</div>}
 {can("system.manage")&&<Setup/>}
 <ul class="tiles">{tiles.map(([name, value]) => <li class="tile" key={name}><strong class="tile-value">{value}</strong><span>{name}</span></li>)}</ul>
 <div class="music-panel"><h2>Память объектов Go</h2><svg viewBox="0 0 600 120" role="img" aria-label="Изменение памяти объектов Go за время наблюдения"><polyline points={points} fill="none" stroke="currentColor" stroke-width="2" /></svg><p class="muted">История последних 60 измерений в этой вкладке. Верхняя граница: {mib(max)}.</p></div>
 <div class="music-panel"><h2>Очереди</h2>{data.queues ? <dl class="system-queues"><dt>Задачи обработки</dt><dd>{data.queues.jobs}</dd><dt>Доставка событий</dt><dd>{data.queues.callbacks}</dd><dt>Открытые тревоги</dt><dd><a href="/admin?tab=alerts">{data.queues.open_alerts}</a></dd></dl> : <p class="error">Не удалось получить очереди.</p>}</div>
 <div class="music-panel"><h2>Резервное копирование</h2>{can("system.manage")&&<a href="https://id.mangoecosystem.ru/admin/mango-ecosystem/console/mango/admin/configuration#project-backups-socialnet" target="_blank" rel="noopener noreferrer">Настройки и профили · скачать и восстановить</a>}<p>{data.backup?.last_run_timestamp ? `Последний запуск: ${new Date(data.backup.last_run_timestamp * 1000).toLocaleString("ru")}` : "Нет данных о запусках."}</p><p>{data.backup?.last_success_timestamp ? `Последняя копия с успешной проверкой восстановления: ${new Date(data.backup.last_success_timestamp * 1000).toLocaleString("ru")}` : "Нет подтверждённой проверкой восстановления копии."}</p></div>
 {can("system.manage")&&<NetworkEditor/>}
 <div id="config-site" tabIndex={-1}><SiteSettingsPanel/>{can("system.manage")&&<button class="ghost" type="button" onClick={()=>document.getElementById("quick-setup")?.scrollIntoView()}>{t("setup.return")}</button>}</div><AndroidRuntimePanel/><div id="config-search" tabIndex={-1}><AIPanel/>{can("system.manage")&&<button class="ghost" type="button" onClick={()=>document.getElementById("quick-setup")?.scrollIntoView()}>{t("setup.return")}</button>}</div><div id="config-mail" tabIndex={-1}><SMTPPanel/>{can("system.manage")&&<button class="ghost" type="button" onClick={()=>document.getElementById("quick-setup")?.scrollIntoView()}>{t("setup.return")}</button>}</div><div id="config-calls" tabIndex={-1}><TURNPanel/>{can("system.manage")&&<button class="ghost" type="button" onClick={()=>document.getElementById("quick-setup")?.scrollIntoView()}>{t("setup.return")}</button>}</div><KubernetesPanel/></section>;
}

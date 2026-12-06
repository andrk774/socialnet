import {h} from "../vendor/preact/index.js";
import {useEffect,useState} from "../vendor/preact/hooks.js";
import {get,put} from "./api.js";
import {ErrorLine,Loading} from "./ui.js";
type Limits={call_speakers:number;call_viewers:number;peer_live_viewers:number;server_live_viewers:number};
const fields:{key:keyof Limits;label:string;min:number;max:number;help:string}[]=[
 {key:"call_speakers",label:"Собеседники в комнате звонка",min:2,max:32,help:"Участники с микрофоном и камерой. Прямые соединения между устройствами."},
 {key:"call_viewers",label:"Зрители эфира комнаты",min:1,max:128,help:"Только участники беседы. Ведущий передаёт видео каждому зрителю."},
 {key:"peer_live_viewers",label:"Зрители публичного эфира без медиасервера",min:1,max:128,help:"Лимит прямых подключений к устройству ведущего."},
 {key:"server_live_viewers",label:"Зрители серверного или внешнего эфира",min:0,max:100000,help:"0 — без прикладного лимита SocialNet. Реальная вместимость зависит от медиасервера и сети. У внешнего сервиса остаются собственные ограничения."}
];
export function CommunicationLimits(){
 const [data,setData]=useState<Limits|null>(null),[error,setError]=useState<unknown>(null),[busy,setBusy]=useState(false),[saved,setSaved]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{let active=true;get<Limits>("/admin/communication-limits").then(v=>{if(active)setData(v)},e=>{if(active)setError(e)});return()=>{active=false}},[revision]);
 const valid=!!data&&fields.every(f=>Number.isInteger(data[f.key])&&data[f.key]>=f.min&&data[f.key]<=f.max);
 return <section class="communication-limits"><h3>Вместимость звонков и эфиров</h3><p class="muted">Новые значения применяются при следующем подключении. Уже подключённые участники останутся в комнате.</p><ErrorLine error={error}/>{!data?(error?<button class="ghost" onClick={()=>{setError(null);setRevision(v=>v+1)}}>Повторить загрузку лимитов</button>:<Loading/>):<form onSubmit={async e=>{e.preventDefault();if(!valid||busy)return;setBusy(true);setSaved(false);setError(null);try{setData(await put<Limits>("/admin/communication-limits",data));setSaved(true)}catch(e){setError(e)}finally{setBusy(false)}}}><div class="communication-limit-fields">{fields.map(f=><label key={f.key}>{f.label}<input type="number" required min={f.min} max={f.max} step="1" disabled={busy} value={Number.isFinite(data[f.key])?data[f.key]:""} aria-describedby={`limit-${f.key}-help`} onInput={e=>{setData({...data,[f.key]:e.currentTarget.value===""?NaN:Number(e.currentTarget.value)});setSaved(false)}}/><small id={`limit-${f.key}-help`}>{f.help}</small></label>)}</div><p class="muted">Повышение лимита прямых соединений увеличивает нагрузку на устройства. Для большой аудитории используйте публичный эфир через медиасервер и проверьте его под нагрузкой.</p><button class="primary" disabled={busy||!valid}>{busy?"Сохраняем…":"Сохранить лимиты"}</button>{saved&&<p role="status">Лимиты сохранены</p>}</form>}</section>
}

import { h } from "../vendor/preact/index.js";
import { useEffect,useState } from "../vendor/preact/hooks.js";
import { get } from "./api.js";
import { ErrorLine } from "./ui.js";
import { TURNPanel } from "./turn.js";
import { CommunicationLimits } from "./communicationlimits.js";
interface Health {server_configured:boolean;media_reachable:boolean;turn_configured:boolean;live:number;scheduled:number;note:string}
export function LiveAdmin(){
 const [data,setData]=useState<Health>();const [error,setError]=useState<unknown>(null);const [busy,setBusy]=useState(false);
 async function check(){setBusy(true);setError(null);try{setData(await get<Health>("/admin/live/health"))}catch(e){setError(e)}finally{setBusy(false)}}
 useEffect(()=>{void check()},[]);
 return <section><h2>Эфиры</h2><ErrorLine error={error}/><button disabled={busy} onClick={check}>{busy?"Проверяем…":"Проверить подключение"}</button>
 {data&&<div><p>Режим: {data.server_configured?"сервер трансляций":"прямое соединение"}.</p><p>Сервер: {data.media_reachable?"отвечает по HTTP":"подключение не подтверждено"}. TURN: {data.turn_configured?"настроен":"не настроен"}.</p><p>В эфире: {data.live}. Запланировано: {data.scheduled}.</p><p>{data.note}</p></div>}
 <p>Сервер трансляций и хранилище записей подключаются при развёртывании. После подключения создайте новый эфир. Для камеры на других устройствах нужен HTTPS.</p><a href="/live">Открыть эфиры</a><CommunicationLimits/><TURNPanel/></section>;
}

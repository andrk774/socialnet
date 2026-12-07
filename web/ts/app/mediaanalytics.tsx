import {h} from "../vendor/preact/index.js";
import {useEffect,useState} from "../vendor/preact/hooks.js";
import {get} from "./api.js";
import {Loading,ErrorLine,Empty} from "./ui.js";
interface Entry {id:string;title:string;artist:string;count:number;people:number;extra:number}
export function MediaAnalytics({kind}:{kind:"video"|"audio"}) {
 const [data,setData]=useState<{items:Entry[]}>(),[error,setError]=useState<unknown>(null),[busy,setBusy]=useState(true),[revision,setRevision]=useState(0);
 useEffect(()=>{let active=true;setBusy(true);setError(null);get<{items:Entry[]}>(`/admin/media-analytics?kind=${kind}`).then(value=>{if(active)setData(value)},e=>{if(active)setError(e)}).finally(()=>{if(active)setBusy(false)});return()=>{active=false}},[kind,revision]);
 return <section class="admin-analytics" aria-busy={busy}><div class="admin-section-heading"><h2>{kind==="video"?"Видеоаналитика":"Аудиоаналитика"}</h2>
 <button class="primary admin-refresh" disabled={busy} onClick={()=>setRevision(n=>n+1)}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M6 7a7 7 0 0 1 12-1l2 3M4 15l2 3a7 7 0 0 0 12-1"/></svg>{busy?"Обновляем…":"Обновить"}</button></div>
 <p>{kind==="video"?"Топ-50 видео за всё время по уникальным зрителям. Время просмотра приблизительное; удаление истории уменьшает его.":"Топ-50 треков по прослушиваниям: не более одного на пользователя в сутки UTC. Веб-плеер отправляет событие после 30 секунд воспроизведения (или половины короткого трека). Сбор начинается с установки обновления; старые прослушивания и другие плееры не учитываются."}</p>
 <ErrorLine error={error}/>
 {!data&&busy&&<Loading/>}{data&&(data.items.length?<div class="admin-table-scroll"><table><thead><tr><th>Место</th><th>Название</th><th>{kind==="video"?"Зрители":"Прослушивания"}</th>{kind==="audio"&&<th>Слушатели</th>}<th>{kind==="video"?"Минуты просмотра":"В своей музыке"}</th></tr></thead><tbody>{data.items.map((e,i)=><tr key={e.id}><td>{i+1}</td><td>{e.title}{e.artist&&<small> — {e.artist}</small>}</td><td>{e.count}</td>{kind==="audio"&&<td>{e.people}</td>}<td>{kind==="video"?Math.round(e.extra/60):e.extra}</td></tr>)}</tbody></table></div>:<Empty>Пока нет записей. Статистика появится после первых просмотров или прослушиваний.</Empty>)}</section>;
}

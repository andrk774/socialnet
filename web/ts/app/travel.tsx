import {h} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {post, Route} from "./api.js";
import {costBody,stopBody,travelSummary,rub,parseMoney,bearing} from "./travel-tools.js";
import {ErrorLine} from "./ui.js";
type Entry={id:number;kind:string;state:string;body:string};
export function Travel({path,items,edit,reload}:{path:string;items:Entry[];edit:boolean;reload:()=>void}){
 const [mode,setMode]=useState("plan"),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[saved,setSaved]=useState(false);
 const summary=travelSummary(items);
 async function submit(e:Event){
  e.preventDefault();
  if(busy)return;
  const form=e.currentTarget as HTMLFormElement,fd=new FormData(form),field=(k:string)=>String(fd.get(k)||"").trim();
  setError(null);setBusy(true);setSaved(false);
  try{
   const name=field("label");
   const body=mode==="plan"?stopBody({name,when:field("when")}):costBody({name,amount:parseMoney(field("sum")),paid:field("paid"),people:field("people").split(";")});
   await post(path+"/team",{kind:"proposal",body,photo_id:null});
   form.reset();setSaved(true);reload();
  }catch(e){setError(e)}finally{setBusy(false)}
 }
 return <details class="card" data-trip="plan">
  <summary><b>Mango Travel · План и расходы</b> · {rub(summary.total)}</summary>
  <p class="muted">В план и расчёт входят предложения, одобренные владельцем маршрута. Время местное для поездки.</p>
  <ol>{summary.steps.map(s=><li>{s.when.replace("T"," ")} · {s.name}</li>)}</ol>
  <h3>Расходов · {summary.count}</h3>
  {summary.accounts.map(a=><p>{a.name} · {a.net===0?"Расчёт завершён":(a.net>0?"Получить ":"Внести ")+rub(Math.abs(a.net))}</p>)}
  {summary.moves.length>0&&<h3>Как рассчитаться</h3>}
  {summary.moves.map(m=><p>{m.from} → {m.to} · {rub(m.amount)}</p>)}
  <button type="button" onClick={reload}>Обновить план</button>
  {edit&&<form onSubmit={submit}>
   <fieldset disabled={busy}>
    <label>Добавить в предложения<select value={mode} onChange={e=>setMode(e.currentTarget.value)}>
     <option value="plan">Этап поездки</option><option value="cost">Расход</option></select></label>
    <label>Название<input name="label" required maxLength={120}/></label>
    {mode==="plan"?<label>Дата и время<input name="when" type="datetime-local" required/></label>:<div>
     <label>Сумма в рублях<input inputMode="decimal" name="sum" maxLength={11} required/></label>
     <label>Кто заплатил<input name="paid" maxLength={64} required/></label>
     <label>Кто делит расход, через точку с запятой<input name="people" required placeholder="Лена; Саша; Ира" maxLength={2640}/></label>
     <p class="muted">Для всех расходов используйте одни и те же псевдонимы. Если плательщик участвует в расходе, включите его в список. Сумма делится поровну до копейки.</p>
    </div>}
    <p>Предложение увидят редакторы и владелец. После одобрения его увидят все участники команды маршрута. Деньги не переводятся.</p>
    <button class="primary">Предложить</button>
   </fieldset>
  </form>}
  <ErrorLine error={error}/>{saved&&<p role="status">Сохранено в предложениях ниже. Для учёта нужно одобрение владельца.</p>}
 </details>;
}
export function Directions({route}:{route:Route}){
 const points=[...(route.waypoints||[]),...(route.marks||[]).map(m=>({lat:m.lat,lon:m.lon,name:m.title}))].filter(p=>Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180);
 const [index,setIndex]=useState(0),[pos,setPos]=useState<GeolocationCoordinates|null>(null),[pending,setPending]=useState(false),[error,setError]=useState("");
 if(!points.length)return null;
 const target=points[index]||points[0],direction=pos?bearing({lat:pos.latitude,lon:pos.longitude},target):null;
 function locate(){
  setError("");setPending(true);
  if(!navigator.geolocation){setError("Геолокация недоступна.");setPending(false);return}
  navigator.geolocation.getCurrentPosition(p=>{setPos(p.coords);setPending(false)},()=>{setPos(null);setPending(false);setError("Не удалось определить положение. Проверьте разрешение браузера.")},{timeout:8000,enableHighAccuracy:true,maximumAge:0});
 }
 return <details class="card" data-trip="navigation"><summary><b>Направление к точке</b></summary>
  <label>Точка маршрута<select onChange={e=>setIndex(+e.currentTarget.value)}>{points.map((p,i)=><option value={i}>{p.name||"Точка "+(i+1)}</option>)}</select></label>
  <p>По прямой без учёта препятствий. Положение запрашивается однократно по кнопке. Расчёт выполняется на устройстве.</p>
  <button type="button" disabled={pending} onClick={locate}>{pending?"Определяем…":pos?"Обновить положение":"Определить положение"}</button>
  <p role="status">{error||direction&&pos&&(direction.m<=pos.accuracy?"Рядом с точкой в пределах точности измерения":direction.m+" м · азимут "+direction.degrees+"° от севера · точность ±"+Math.ceil(pos.accuracy)+" м")}</p>
 </details>;
}

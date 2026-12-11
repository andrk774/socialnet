import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, put, post } from "./api.js";
import { ErrorLine, Loading } from "./ui.js";

interface Settings { osm_enabled:boolean; twogis_enabled:boolean; twogis_key:string; yandex_enabled:boolean; yandex_key:string; default_provider:string }
export function MapsAdmin() {
 const [settings,setSettings]=useState<Settings|null>(null);
 const [error,setError]=useState<unknown>(null);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 const [results,setResults]=useState<Record<string,string>>({});
 useEffect(()=>{get<Settings>("/admin/maps").then(setSettings,setError)},[]);
 function change(p:Partial<Settings>) { if(settings) setSettings({...settings,...p}); setMessage("");setResults({}); }
 async function run(check:boolean) {
  if(!settings) return;
  setBusy(true);setError(null);setMessage("");setResults({});
  try {
   if(check) setResults(await post<Record<string,string>>("/admin/maps/check",settings));
   else { setSettings(await put<Settings>("/admin/maps",settings));setMessage("Настройки сохранены. Заново откройте карту, чтобы применить изменения."); }
  } catch(e) {setError(e)} finally {setBusy(false)}
 }
 return <section class="library-panel"><h2>Карты</h2><ErrorLine error={error}/>
 {!settings&&!error&&<Loading/>}
 {settings&&<form onSubmit={e=>{e.preventDefault();void run(false)}}>
 <fieldset disabled={busy}><legend>Провайдеры</legend>
 <p><label><input type="checkbox" checked={settings.osm_enabled} onChange={e=>change({osm_enabled:e.currentTarget.checked})}/> OpenStreetMap</label></p>
 <p><label><input type="checkbox" checked={settings.twogis_enabled} onChange={e=>change({twogis_enabled:e.currentTarget.checked})}/> 2ГИС</label></p>
 <p><label><input type="checkbox" checked={settings.yandex_enabled} onChange={e=>change({yandex_enabled:e.currentTarget.checked})}/> Яндекс Карты</label></p>
 <p><label>Ключ Яндекс Tiles API <input type="password" autoComplete="off" value={settings.yandex_key||""} maxLength={2048} onInput={e=>change({yandex_key:e.currentTarget.value})}/></label></p>
 <p class="muted">Подключите пакет «Tiles API» в кабинете Яндекса и ограничьте браузерный ключ доменами вашего сайта. Ключ JavaScript API — для другого сервиса. Здесь используется схема карты; спутник и пробки не подключены.</p>
 <p><label>Ключ 2ГИС Raster Tiles API <input type="password" autoComplete="off" value={settings.twogis_key} maxLength={2048} onInput={e=>change({twogis_key:e.currentTarget.value})}/></label></p>
 <p class="muted">Браузерный ключ доступен посетителям карты. Ограничьте его доменами вашего сайта в кабинете 2ГИС. Очистите поле для удаления ключа.</p>
 <p><label>Карта по умолчанию <select value={settings.default_provider} onChange={e=>change({default_provider:e.currentTarget.value})}><option value="osm">OpenStreetMap</option><option value="2gis">2ГИС</option><option value="yandex">Яндекс Карты</option></select></label></p>
 <p class="muted">Выберите включённого провайдера. Чтобы отключить все карты, снимите все отметки и выберите OpenStreetMap. Источник OSM задаётся серверной настройкой TILE_URL.</p>
 <button type="submit">{busy?"Подождите…":"Сохранить"}</button>{" "}<button type="button" onClick={()=>void run(true)}>Проверить подключение</button>
 </fieldset><p role="status">{message}</p>
 <ul aria-live="polite">{Object.entries(results).map(([k,v])=><li key={k}><strong>{k==="osm"?"OpenStreetMap":k==="yandex"?"Яндекс Карты":"2ГИС"}:</strong> {v}</li>)}</ul>
 <p class="muted">Проверка использует введённые настройки без сохранения и запрашивает один тайл с сервера. Ограничения браузерного ключа могут отличаться: проверьте также карту маршрута.</p>
 </form>}</section>;
}

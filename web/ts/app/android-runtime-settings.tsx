import {h,Fragment} from '../vendor/preact/index.js';
import {useEffect,useState} from '../vendor/preact/hooks.js';
import {get,put} from './api.js';
import {ErrorLine} from './ui.js';
type Settings={enabled:boolean;root_enabled:boolean;ready:boolean;configured:boolean;status:string;root_supported:boolean;max_sessions:number;local_kvm:{available:boolean;reason:string}};
const reasons:Record<string,string>={not_configured:'Android-сервер ещё не подключён.',unreachable:'Не удалось проверить Android-сервер. Проверьте подключение и повторите попытку.',device_unavailable:'На Android-сервере недоступен /dev/kvm.',permission_denied:'У Android-сервера нет доступа к KVM.',api_unavailable:'KVM не поддерживает необходимый API.',vm_creation_denied:'KVM не разрешает создание виртуальной машины.',linux_required:'Для Android-сервера требуется Linux с KVM.',runtime_unavailable:'KVM доступен, но среда запуска Android не готова.'};
export function AndroidRuntimePanel(){
 const [data,setData]=useState<Settings>(),[error,setError]=useState<unknown>(null),[busy,setBusy]=useState(false),[saved,setSaved]=useState(false);
 async function check(){setBusy(true);setError(null);setSaved(false);setData(undefined);try{setData(await get<Settings>('/admin/android-runtime'))}catch(e){setError(e)}finally{setBusy(false)}}
 useEffect(()=>{void check()},[]);
 async function save(){if(!data)return;setBusy(true);setError(null);setSaved(false);try{await put('/admin/android-runtime',{enabled:data.enabled,root_enabled:data.enabled&&data.root_enabled});setSaved(true)}catch(e){setError(e)}finally{setBusy(false)}}
 return <section class="music-panel" aria-label="Настройка Android"><h2>Android-приложения</h2><p>Проверка виртуализации и настройка запуска приложений внутри SocialNet.</p><ErrorLine error={error}/>
 <button type="button" disabled={busy} onClick={check}>{busy?'Проверяем…':'Проверить KVM и подключение'}</button>
 {data&&<><p role="status">{data.ready?'KVM и Android-сервер готовы к запуску.':reasons[data.status]||'Проверка KVM не пройдена.'}</p>
 {!data.configured&&<p class="muted">Подключите сервер через ANDROID_RUNTIME_URL, ANDROID_RUNTIME_KEY и ANDROID_RUNTIME_APP_IDS. Проверка относится к серверу, который будет запускать Android.</p>}
 {!data.ready&&<p class="muted">Настройки запуска появятся после успешной проверки. Локальная проверка процесса SocialNet: {data.local_kvm.available?'KVM доступен':'KVM недоступен; это не определяет возможности отдельного Android-сервера'}.</p>}
 {data.ready&&<fieldset disabled={busy} style="display:grid;gap:14px;border:0;padding:16px 0;min-width:0">
 <label><input type="checkbox" checked={data.enabled} onChange={e=>{setData({...data,enabled:e.currentTarget.checked,root_enabled:e.currentTarget.checked&&data.root_enabled});setSaved(false)}}/> Запуск Android-приложений</label>
 <label><input type="checkbox" disabled={!data.enabled||!data.root_supported} checked={data.root_enabled} onChange={e=>{setData({...data,root_enabled:e.currentTarget.checked});setSaved(false)}}/> Root внутри Android для всех пользователей</label>
 <p class="muted">{data.root_supported?'Каждый пользователь сможет выбрать обычный запуск или root в своей Android-сессии. Это не предоставляет права администратора SocialNet или сервера.':'Для режима root добавьте подготовленный root_image в конфигурацию Android-сервера.'}</p>
 <p>Одновременно работающих сессий: {data.max_sessions}. Изменение root-режима применяется к новым сессиям.</p>
 <button type="button" class="primary" onClick={save}>Сохранить настройки Android</button>
 </fieldset>}{saved&&<p role="status">Настройки Android сохранены.</p>}</>}
 </section>;
}

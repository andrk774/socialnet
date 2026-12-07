import {h,Fragment} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {get,post,del} from "./api.js";
import {ErrorLine} from "./ui.js";

type Session={id:string;state:string;view_url?:string;expires_at?:string};
export function AndroidRuntime({id,name}:{id:number;name:string}){
 const [available,setAvailable]=useState(false),[session,setSession]=useState<Session|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const [rootAvailable,setRootAvailable]=useState(false),[root,setRoot]=useState(false);
 const current=useRef<string|null>(null),mounted=useRef(true);
 const endpoint=`/app-directory/${id}/android`;
 useEffect(()=>{mounted.current=true;let active=true;get<{available:boolean;root_available?:boolean}>(endpoint).then(x=>{if(active){setAvailable(x.available);setRootAvailable(!!x.root_available);setRoot(false)}},()=>{});
  return()=>{active=false;mounted.current=false;const sid=current.current;current.current=null;if(sid)void del(`${endpoint}/${sid}`).catch(()=>{})};
 },[id]);
 useEffect(()=>{if(!session?.id)return;let active=true,timer:ReturnType<typeof setTimeout>;
  const refresh=async()=>{try{const next=await post<Session>(`${endpoint}/${session.id}`,{});if(!active)return;setSession(next);if(next.state==="failed"){setError(new Error("Android не запустился. Завершите сессию и попробуйте позже."));return}}catch(e){if(active){setError(e);setSession(null);const sid=current.current;current.current=null;if(sid)void del(`${endpoint}/${sid}`).catch(()=>{})}return}if(active)timer=setTimeout(refresh,5000)};
  timer=setTimeout(refresh,3000);return()=>{active=false;clearTimeout(timer)};
 },[session?.id]);
 async function start(){if(busy)return;setBusy(true);setError(null);try{const next=await post<Session>(endpoint,{root:rootAvailable&&root});if(!mounted.current){void del(`${endpoint}/${next.id}`).catch(()=>{});return}current.current=next.id;setSession(next)}catch(e){if(mounted.current)setError(e)}finally{if(mounted.current)setBusy(false)}}
 async function stop(){if(busy)return;setBusy(true);try{const sid=current.current;if(sid)await del(`${endpoint}/${sid}`);current.current=null;setSession(null);setError(null)}catch(e){setError(e)}finally{setBusy(false)}}
 if(!available)return null;
 return <section class="android-runtime" aria-label="Android-приложение">
  <div class="android-runtime-heading"><div><span class="store-eyebrow">ANDROID В SOCIALNET</span><h3>{name}</h3></div><span class="android-runtime-badge">{session?.state==="ready"?"Сессия активна":session?"Запуск Android":"Готов к запуску"}</span></div>
  <ErrorLine error={error}/>
  {!session?<><p>Приложение откроется здесь. Управляйте касаниями или мышью. После завершения сессии её данные удаляются.</p>{rootAvailable&&<label class="android-root-option"><input type="checkbox" checked={root} disabled={busy} onChange={e=>setRoot(e.currentTarget.checked)}/> Root внутри моей Android-сессии</label>}<button class="store-primary" disabled={busy} onClick={start}>{busy?"Создаём сессию…":"Запустить Android-приложение"}</button></>:<>
   {session.state==="ready"&&session.view_url?<iframe class="android-runtime-screen" src={session.view_url} title={`${name} — Android`} referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin" allow="fullscreen"/>:<div class="android-runtime-loading" role="status">{session.state==="failed"?"Не удалось запустить приложение":"Подготавливаем ваше Android-приложение. Первый запуск может занять несколько минут."}</div>}
   <div class="android-runtime-footer"><span>Не закрывайте страницу, пока работаете. Сессия ограничена 15 минутами.</span><button class="store-secondary" disabled={busy} onClick={stop}>Завершить сессию</button></div>
  </>}
 </section>;
}

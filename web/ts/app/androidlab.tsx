import {h} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {get} from "./api.js";
import {StoreIcon} from "./storeparts.js";

export const androidLabService={url:"/android-lab",name:"Android-лаборатория",category:"Инструменты",icon:"phone",color:"#247b61",text:"Экран телефона, управление, установка APK и проверка приложений"};

export function useAndroidLab(){
 const [url,setURL]=useState("");
 const [status,setStatus]=useState({ready:false,loginRequired:false});
 const probe=useRef<HTMLIFrameElement>(null);
 useEffect(()=>{
  const controller=new AbortController();
  void get<{android_lab_url?:string}>("/auth/providers",controller.signal).then(data=>{
   if(controller.signal.aborted||!data.android_lab_url)return;
   try{const u=new URL(data.android_lab_url);if(u.protocol==="https:"&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname==="/lab")setURL(u.href)}catch{}
  }).catch(()=>{});
  return()=>controller.abort();
 },[]);
 useEffect(()=>{
  if(!url)return;
  let last=0;
  const receive=(event:MessageEvent)=>{
   if(event.origin!==new URL(url).origin||event.source!==probe.current?.contentWindow||event.data?.type!=="mango-android-lab")return;
   last=Date.now();setStatus({ready:event.data.ready===true,loginRequired:event.data.loginRequired===true});
  };
  const timer=setInterval(()=>{if(Date.now()-last>15000)setStatus({ready:false,loginRequired:false})},5000);
  window.addEventListener("message",receive);
  return()=>{clearInterval(timer);window.removeEventListener("message",receive)};
 },[url]);
 const monitor=url?<iframe ref={probe} class="android-lab-probe" hidden title="Проверка подключения Android-лаборатории" src={`${url}/integration?parent=${encodeURIComponent(location.origin)}`} sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer"/>:null;
 return {...status,url,monitor};
}

export function AndroidLabPanel({lab}:{lab:ReturnType<typeof useAndroidLab>}){
 return <section class="android-lab"><header class="android-lab-heading"><StoreIcon name="phone" color="#247b61"/><div><h1>Android-лаборатория</h1><p>Проверка приложений на подключённом устройстве</p></div><span class={lab.ready?"android-lab-online":""} role="status">{lab.ready?"Подключено":"Недоступна"}</span></header>
 {lab.ready&&lab.url?<iframe class="android-lab-frame" title="Android-лаборатория Mango" src={`${lab.url}?embed=${encodeURIComponent(location.origin)}`} sandbox="allow-scripts allow-same-origin allow-forms allow-modals allow-downloads" referrerPolicy="no-referrer"/>:
 <div class="store-empty"><h2>Лаборатория пока недоступна</h2><p>{lab.loginRequired?"Войдите в Mango с учётной записью, у которой есть доступ к лаборатории.":"Проверьте подключение экосистемы, настройку лаборатории и доступность агента с Android-устройством."}</p>{lab.loginRequired&&lab.url&&<a class="store-primary" href={new URL("/login?next=/lab",lab.url).href} target="_blank" rel="noopener noreferrer">Войти в Mango</a>}</div>}
 </section>;
}

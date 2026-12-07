import {h} from "../vendor/preact/index.js";
import {useState,useRef,useEffect} from "../vendor/preact/hooks.js";
import {del,post} from "./api.js";
import {ErrorLine} from "./ui.js";
import {Icon} from "./shellparts.js";

export function NotificationActions({id,onChanged}:{id:number;onChanged:()=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[note,setNote]=useState("");const menu=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{const close=(e:Event)=>{if(!menu.current?.open)return;if(e instanceof KeyboardEvent){if(e.key!=="Escape")return;menu.current.open=false;menu.current.querySelector("summary")?.focus()}else if(e.target instanceof Node&&!menu.current.contains(e.target))menu.current.open=false};document.addEventListener("pointerdown",close);document.addEventListener("keydown",close);return()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("keydown",close)}},[]);
 async function act(remove:boolean){if(busy)return;setBusy(true);setError(null);try{if(remove)await del(`/notifications/${id}`);else await post(`/notifications/${id}/mute`);setNote(remove?"Уведомление убрано":"Уведомления этого типа отключены");if(menu.current)menu.current.open=false;onChanged()}catch(e){setError(e)}finally{setBusy(false)}}
 return <div class="notification-actions"><details ref={menu}><summary aria-label="Действия с уведомлением">•••</summary><div class="notification-action-list"><a href="/settings?tab=notifications"><Icon name="settings"/>Настроить уведомления</a><button disabled={busy} onClick={()=>void act(false)}><Icon name="bell"/>Не уведомлять об этом типе</button><button disabled={busy} onClick={()=>void act(true)}><Icon name="trash"/>Убрать из списка</button></div></details><ErrorLine error={error}/>{note&&<small role="status">{note}</small>}</div>;
}

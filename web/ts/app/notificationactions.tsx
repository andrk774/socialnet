import {ActionMenu} from "./creator-surfaces.js";
import {tr} from "./i18n.js";
import {h} from "../vendor/preact/index.js";
import {useState,useRef} from "../vendor/preact/hooks.js";
import {del,post} from "./api.js";
import {ErrorLine} from "./ui.js";
import {Icon} from "./shellparts.js";

export function NotificationActions({id,onChanged}:{id:number;onChanged:()=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[note,setNote]=useState("");const menu=useRef<HTMLDetailsElement>(null);
 async function act(remove:boolean){if(busy)return;setBusy(true);setError(null);try{if(remove)await del(`/notifications/${id}`);else await post(`/notifications/${id}/mute`);setNote(remove?"Уведомление убрано":"Уведомления этого типа отключены");if(menu.current)menu.current.open=false;onChanged()}catch(e){setError(e)}finally{setBusy(false)}}
 return <div class="notification-actions"><ActionMenu menuRef={menu}><summary aria-label={tr("Действия с уведомлением")}>•••</summary><div class="notification-action-list"><a href="/settings?tab=notifications"><Icon name="settings"/>{tr("Настроить уведомления")}</a><button disabled={busy} onClick={()=>void act(false)}><Icon name="bell"/>{tr("Не уведомлять об этом типе")}</button><button disabled={busy} onClick={()=>void act(true)}><Icon name="trash"/>{tr("Убрать из списка")}</button></div></ActionMenu><ErrorLine error={error}/>{note&&<small role="status">{tr(note)}</small>}</div>;
}

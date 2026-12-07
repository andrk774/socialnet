import {h} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {upload,put} from "./api.js";
import {ErrorLine} from "./ui.js";
export function CommunityAppearance({id,avatar,cover,reload}:{id:number;avatar?:string;cover?:string;reload:()=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[done,setDone]=useState(false);
 async function save(kind:string,file?:File){if(busy)return;setBusy(true);setDone(false);setError(null);try{const media=file?await upload<{id:string}>("/media",file):null;await put(`/communities/${id}/appearance`,{kind,media_id:media?.id??""});reload();setDone(true)}catch(e){setError(e)}finally{setBusy(false)}}
 return <section class="community-appearance"><h2>Оформление сообщества</h2><p class="muted">Аватар и обложка видны вошедшим пользователям на странице сообщества. Изображения JPEG, PNG или GIF, до 10 МБ.</p>{[["avatar","Аватар",avatar],["cover","Обложка",cover]].map(([kind,label,src])=><div class="community-image-editor">{src&&<img class={kind==="cover"?"community-cover-preview":"community-avatar-preview"} src={src} alt={label}/>}<label>{label}<input disabled={busy} type="file" accept="image/jpeg,image/png,image/gif" onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void save(kind!,file)}}/></label>{src&&<button class="ghost" disabled={busy} onClick={()=>void save(kind!)}>Удалить {label?.toLowerCase()}</button>}</div>)}<ErrorLine error={error}/>{busy&&<p role="status">Сохраняем изображение…</p>}{done&&<p role="status">Оформление сохранено</p>}</section>;
}

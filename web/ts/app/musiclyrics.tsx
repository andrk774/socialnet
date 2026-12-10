import {h,Fragment} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {get,put} from "./api.js";
import {ErrorLine,Loading,useLoad} from "./ui.js";

export function MusicLyrics({id,title,artist}:{id:string;title:string;artist:string}) {
 const data=useLoad(()=>get<{text:string;can_edit:boolean;lookup_status?:string;source?:string}>(`/tracks/${id}/lyrics`),[id]);
 const [editing,setEditing]=useState(false),[text,setText]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[saved,setSaved]=useState(false);
 return <section class="music-lyrics"><h3>{title}</h3><p class="muted">{artist}</p><ErrorLine error={data.error||error}/>
 {data.error?<button class="ghost" onClick={data.reload}>Повторить загрузку</button>:!data.data?<Loading/>:editing?<form onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setError(null);try{data.set(await put(`/tracks/${id}/lyrics`,{text}));setEditing(false);setSaved(true)}catch(e){setError(e)}finally{setBusy(false)}}}><label>Текст песни<textarea maxLength={20000} rows={14} value={text} disabled={busy} onInput={e=>setText(e.currentTarget.value)}/></label><p class="muted">Добавьте текст, который вы вправе публиковать. Переносы строк сохраняются.</p><button class="primary" disabled={busy}>{busy?"Сохраняем…":"Сохранить текст"}</button><button type="button" class="ghost" disabled={busy} onClick={()=>setEditing(false)}>Отмена</button></form>:<>
 {data.data.text?<div class="music-lyrics-text">{data.data.text}</div>:<p>{data.data.lookup_status==="instrumental"?"Инструментальная композиция — без текста.":data.data.lookup_status==="unavailable"?"Поиск текста временно недоступен. Попробуйте позже.":data.data.lookup_status==="not_found"?"Текст песни не найден.":data.data.lookup_status==="missing_metadata"?"Для поиска нужны название песни и исполнитель.":"Текст этой песни пока не добавлен."}</p>}
 {data.data.source==="LRCLIB"&&<p class="muted">Источник: <a href="https://lrclib.net" target="_blank" rel="noopener noreferrer">LRCLIB</a></p>}
 {data.data.lookup_status==="unavailable"&&<button class="ghost" onClick={data.reload}>Повторить поиск</button>}
 {data.data.can_edit&&<button class="ghost" onClick={()=>{setText(data.data!.text);setEditing(true);setSaved(false)}}>{data.data.text?"Редактировать текст":"Добавить текст"}</button>}{saved&&<p role="status">Текст сохранён.</p>}
 </>}
 </section>;
}

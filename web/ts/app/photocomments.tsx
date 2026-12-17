import { useCommentMotion } from "./socialmotion.js";
import {tr} from "./i18n.js";
import {h} from '../vendor/preact/index.js';
import {useState} from '../vendor/preact/hooks.js';
import {get,post} from './api.js';
import {ErrorLine,Loading,Time,useLoad} from './ui.js';
import {Icon} from './shellparts.js';
interface Comment {id:number;username:string;name:string;text:string;created_at:string}
interface Page {items:Comment[];next_cursor:number|null}
export function PhotoComments({id}:{id:string}){
 const motion=useCommentMotion(id);
 const data=useLoad(()=>get<Page>(`/photos/${id}/comments`),[id]);
 const [text,setText]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 return <section class="photo-comments" aria-label={tr("Комментарии к фотографии")}>
  <div class="photo-comments-list" ref={data.data?.items.length?motion.list:undefined} aria-live="polite">
   {!data.data&&!data.error&&<Loading/>}<ErrorLine error={data.error}/>
   {data.data?.items.length===0&&<div class="photo-comments-empty"><Icon name="message"/><p>{tr("Оставьте первый комментарий к этой фотографии")}</p></div>}
   {data.data?.items.map(c=><article key={c.id} ref={el=>motion.row(c.id,el)}><a href={`/u/${c.username}`}>{c.name||c.username}</a><p>{c.text}</p><Time iso={c.created_at}/></article>)}
   {data.data?.next_cursor&&<button class="link" disabled={busy} onClick={async()=>{setBusy(true);try{const old=data.data!;const page=await get<Page>(`/photos/${id}/comments?after=${old.next_cursor}`);data.set({...page,items:[...old.items,...page.items]});}catch(e){setError(e)}finally{setBusy(false)}}}>{tr("Показать следующие комментарии")}</button>}
  </div>
  <ErrorLine error={error}/>
  <form onSubmit={async e=>{e.preventDefault();if(busy||!text.trim())return;setBusy(true);setError(null);try{const created=await post<{id:number}>(`/photos/${id}/comments`,{text});motion.sent(created.id);setText('');data.reload();}catch(e){setError(e)}finally{setBusy(false)}}}>
   <textarea aria-label={tr("Комментарий к фотографии")} placeholder={tr("Написать комментарий…")} maxLength={2000} rows={2} value={text} disabled={busy} onInput={e=>setText(e.currentTarget.value)}/>
   <button class="primary" disabled={busy||!text.trim()} aria-label={tr("Отправить комментарий")}>{tr("Отправить")}</button>
  </form>
 </section>;
}

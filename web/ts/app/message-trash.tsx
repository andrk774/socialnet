import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, post, Message } from "./api.js";
import { translate as t, useLocale } from "./i18n.js";
import { ErrorLine } from "./ui.js";

interface Entry {id:number; body:string; encrypted:boolean; files:number; expires_at:string}
export function MessageTrash({id,restore}:{id:number;restore:(m:Message)=>void}){
 const locale=useLocale();
 const [rows,setRows]=useState<Entry[]>([]);
 const [cursor,setCursor]=useState(0);
 const [busy,setBusy]=useState(true);
 const [error,setError]=useState<unknown>(null);
 async function load(before=0){
  setBusy(true);setError(null);
  try{
   const page=await get<{items:Entry[];more:boolean}>(`/conversations/${id}/trash?before=${before}`);
   setRows(old=>before?[...old,...page.items]:page.items);
   setCursor(page.more?page.items.at(-1)?.id||0:0);
  }catch(e){setError(e)}finally{setBusy(false)}
 }
 useEffect(()=>{void load()},[id]);
 async function recover(row:Entry){
  if(busy||!confirm(t("trash.confirm")))return;
  setBusy(true);setError(null);
  try{
   const msg=await post<Message>(`/conversations/${id}/messages/${row.id}/restore`,{});
   restore(msg);
   setRows(old=>old.filter(x=>x.id!==row.id));
  }catch(e){setError(e)}finally{setBusy(false)}
 }
 return <div class="stack" aria-busy={busy}>
  <p>{t("trash.hint")}</p>
  <ErrorLine error={error}/>
  {!!error&&<button disabled={busy} onClick={()=>void load()}>{t("trash.reload")}</button>}
  {!busy&&!error&&!rows.length&&!cursor&&<p>{t("trash.empty")}</p>}
  {rows.map(row=><article key={row.id} class="card">
   <p class="staff-message-text">{row.encrypted?t("trash.secret"):row.body}</p>
   <p>{t("trash.files",{count:row.files})}</p>
   <small>{t("trash.until",{time:new Date(row.expires_at).toLocaleString(locale)})}</small>
   <div><button class="primary" disabled={busy} onClick={()=>void recover(row)}>{t("trash.restore")}</button></div>
  </article>)}
  {!!cursor&&<button disabled={busy} onClick={()=>void load(cursor)}>{t("trash.more")}</button>}
 </div>;
}

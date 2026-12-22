import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { del, get, put, post } from "./api.js";
import { ErrorLine, useLoad } from "./ui.js";
import { calendarEvent } from "./calendar-event.js";

export type Plan={id:number;title:string;event_at:string|null;revision:number;done:boolean;editable:boolean};
function localDate(iso:string){
 const t=new Date(iso);return new Date(t.getTime()-60000*t.getTimezoneOffset()).toISOString().slice(0,16);
}
function exportEvent(plan:Plan){
 if(!plan.event_at)return;
 const body=calendarEvent({category:"album",id:plan.id,title:plan.title,starts_at:plan.event_at,ends_at:new Date(Date.parse(plan.event_at)+3600000).toISOString()},location.hostname).replace("UID:booking-","UID:family-");
 const a=document.createElement("a");
 a.href=URL.createObjectURL(new Blob([body],{type:"text/calendar;charset=utf-8"}));
 a.download="family-"+plan.id+".ics";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
export function FamilyPlans({plans,path,reload}:{plans:Plan[];path:string;reload:()=>void}){
 const [event,setEvent]=useState(false),[draft,setDraft]=useState(""),[date,setDate]=useState("");
 const [edit,setEdit]=useState<Plan|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const list=plans.filter(x=>!!x.event_at===event),left=plans.filter(x=>!x.event_at&&!x.done).length;
 function fill(item:Plan|null){
  setEdit(item);setDraft(item?.title||"");setDate(item?.event_at?localDate(item.event_at):"");setError(null);
 }
 async function mutate(action:string,item:Plan|null){
  if(busy)return;
  setBusy(true);setError(null);
  try{
   const change=action==="add"||action==="edit";
   if(change&&event&&(!date||!Number.isFinite(Date.parse(date))||localDate(date)!==date))throw Error("Выберите корректное местное время.");
   await post(path+"/plans",{action,id:item?.id,revision:item?.revision,...(change?{title:draft.trim(),event_at:event?new Date(date).toISOString():null}:{done:!item?.done})});
   if(change||edit?.id===item?.id)fill(null);reload();
  }catch(e){setError(e);reload()}finally{setBusy(false)}
 }
 return <details class="card" data-family="plans">
  <summary><b>Семейные планы</b> · Купить {left} · Встречи {plans.filter(x=>x.event_at).length}</summary>
  <p class="muted">Доступ есть у владельца и всех участников альбома, включая новых. Покупки может отмечать каждый. Текст меняет автор или владелец.</p>
  <fieldset disabled={busy} style={{minWidth:0,border:0,padding:0}}>
   <div class="discover-actions">{["Покупки","Календарь"].map((label,i)=><button type="button" aria-pressed={event===!!i} onClick={()=>{if(event!==!!i&&(!draft||confirm("Сбросить черновик?"))){fill(null);setEvent(!!i)}}}>{label}</button>)}
   <button type="button" onClick={reload}>Обновить</button></div>
   <form onSubmit={e=>{e.preventDefault();void mutate(edit?"edit":"add",edit)}}>
    <label>{event?"Название встречи":"Что купить"}<input required maxLength={160} value={draft} placeholder={event?"Семейный обед":"Молоко, 2 л"} onInput={e=>setDraft(e.currentTarget.value)}/></label>
    {event&&<label>Местное время<input required type="datetime-local" value={date} onInput={e=>setDate(e.currentTarget.value)}/></label>}
    <button class="primary" disabled={!draft.trim()||(event&&!date)}>{edit?"Сохранить":event?"Добавить встречу":"Добавить покупку"}</button>
    {edit&&<button type="button" onClick={()=>fill(null)}>Отменить</button>}
   </form>
   <ErrorLine error={error}/>
   {!list.length&&<p>{event?"Встреч пока нет.":"Список покупок пуст."}</p>}
   {list.map(p=><article key={p.id} style={{overflowWrap:"anywhere"}}>
    {p.event_at?<div><time dateTime={p.event_at}>{new Date(p.event_at).toLocaleString("ru",{dateStyle:"long",timeStyle:"short"})}</time><h3>{p.title}</h3>
     <button type="button" onClick={()=>exportEvent(p)}>Скачать ICS · 1 час</button></div>:
     <label><input type="checkbox" checked={p.done} onChange={e=>{e.currentTarget.checked=p.done;void mutate("check",p)}}/>{p.done?<s>{p.title}</s>:p.title}</label>}
    {p.editable&&<div class="discover-actions">
     <button type="button" onClick={()=>{if(!draft||confirm("Заменить черновик?"))fill(p)}}>Изменить</button>
     <button type="button" onClick={()=>{if(confirm("Удалить запись для всей семьи?"))void mutate("remove",p)}}>Удалить</button>
    </div>}
   </article>)}
  </fieldset>
 </details>
}

type Opinion={mine:boolean;rating:number;body:string;updated_at:string};
function ReviewBody({path}:{path:string}){
 const result=useLoad(()=>get<{items:Opinion[];eligible:boolean}>(path),[path]);
 const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const rows=result.data?.items||[],mine=rows.find(x=>x.mine);
 async function submit(f:FormData|null){
  if(busy)return;setBusy(true);setError(null);
  try{
   if(f)await put(path,{body:String(f.get("body")).trim(),rating:Number(f.get("rating"))});
   else await del(path);
   result.reload();
  }catch(e){setError(e)}finally{setBusy(false)}
 }
 return <div>
  <ErrorLine error={error||result.error}/>
  {result.data?.eligible&&<form key={mine?.updated_at||"new"} onSubmit={e=>{e.preventDefault();void submit(new FormData(e.currentTarget))}}>
   <p>После завершения заказа доступен один открытый отзыв. Не указывайте личные данные.</p>
   <label>Оценка<select name="rating" value={mine?.rating||5}>{[5,4,3,2,1].map(v=><option value={v}>{v} из 5</option>)}</select></label>
   <label>Ваше мнение<textarea name="body" required maxLength={800} defaultValue={mine?.body||""}/></label>
   <button disabled={busy}>{mine?"Обновить отзыв":"Опубликовать отзыв"}</button>
   {mine&&<button type="button" disabled={busy} onClick={()=>{if(confirm("Удалить ваш отзыв?"))void submit(null)}}>Удалить отзыв</button>}
  </form>}
  {result.data&&<p>{rows.length?"По показанным отзывам · "+(rows.reduce((sum,x)=>sum+x.rating,0)/rows.length).toFixed(1)+" из 5 · "+rows.length:"Оценок пока нет."}</p>}
  {rows.map(row=><div style={{overflowWrap:"anywhere"}}><strong>{row.mine?"Ваш отзыв":"Проверенная покупка"} · {row.rating}/5</strong>
   <p>{row.body}</p><small>{new Date(row.updated_at).toLocaleDateString("ru")}</small></div>)}
 </div>
}
export function ProductOpinions({id}:{id:number}){
 const [open,setOpen]=useState(false);
 return <details data-market="feedback" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary>Отзывы покупателей</summary>
  {open&&<ReviewBody key={id} path={"/market/products/"+id+"/feedback"}/>}
 </details>
}

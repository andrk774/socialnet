import { SupportContext, contextFor } from "./supportcontext.js";
import { tr } from "./i18n.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState, useRef } from "../vendor/preact/hooks.js";
import { get, post, patch } from "./api.js";
import { query, navigate, usePath } from "./router.js";
import { ErrorLine, Loading, Time, useLoad } from "./ui.js";

const statuses:Record<string,string>={open:"Открыто",triaged:"Принято",in_progress:"В работе",waiting:"Ожидает ответа",resolved:"Решено",closed:"Закрыто"};
const kinds:Record<string,string>={support:"Вопрос в поддержку",bug:"Ошибка · Bug Tracker",appeal:"Апелляция"};
const priorities:Record<string,string>={low:"Низкий",normal:"Обычный",high:"Высокий",critical:"Критический"};
interface Ticket {id:number;owner_id:number;subject:string;status:string;kind:string;priority:string;assignee_id:number|null;revision:number;updated_at:string}
interface Reply {id:number;author_id:number;staff:boolean;internal:boolean;body:string;created_at:string}
interface Thread {ticket:Ticket;items:Reply[];next_cursor:number;permissions:{reply:boolean;assign:boolean;internal:boolean}}
type Changes={status?:string;priority?:string;assignee_id?:number};
function Options({values}:{values:Record<string,string>}){return <>{Object.entries(values).map(([value,label])=><option key={value} value={value}>{tr(label)}</option>)}</>;}

export function TicketsPage({staff=false}:{staff?:boolean}) {
 const base=staff?"/admin/tickets":"/tickets", page=staff?"/admin?tab=tickets":"/support";
 const path=usePath(), selected=Number(query("ticket"))||null;
 const [status,setStatus]=useState(""),[kind,setKind]=useState(""),[priority,setPriority]=useState(""),[assignee,setAssignee]=useState(""),[before,setBefore]=useState(0);
 const article=query("article")||"";
 const requestID=useRef("");
 const [subject,setSubject]=useState(!staff&&/^SN-[0-9]{3}$/.test(article)?"Вопрос по статье "+article:""),[message,setMessage]=useState(""),[newKind,setNewKind]=useState("support"),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const [searchText,setSearchText]=useState(""),[search,setSearch]=useState("");
 const list=useLoad(()=>get<{items:Ticket[];next_cursor:number}>(`${base}?status=${status}&kind=${kind}&priority=${priority}&before=${before}&q=${encodeURIComponent(search)}${assignee!==""?`&assignee_id=${encodeURIComponent(assignee)}`:""}`),[base,status,kind,priority,assignee,before,search]);
 useEffect(()=>{if(!selected)list.reload();},[path]);
 function open(id:number){navigate(`${page}${staff?"&":"?"}ticket=${id}`);}
 async function create(e:Event){e.preventDefault();if(busy)return;setBusy(true);setError(null);try{
   const ctx=contextFor(e.currentTarget as HTMLFormElement);
   if([message.trim(),ctx.build,ctx.article?"Статья "+ctx.article:"",ctx.link].filter(Boolean).join("\n").length+1>5000)throw new Error("Сократите сообщение вместе со сведениями до 5000 символов.");
   if(!requestID.current)requestID.current=crypto.randomUUID();
   const t=await post<{id:number}>(base,{subject,message,kind:newKind,request_id:requestID.current,context:ctx});requestID.current="";setSubject("");setMessage("");open(t.id);}catch(e){setError(e);}finally{setBusy(false);}}
 if(selected!==null)return <TicketThread key={`${base}:${selected}`} staff={staff} base={base} id={selected} back={()=>navigate(page)}/>;
 return <section class="library-panel support-page"><h1>{staff?"Поддержка и Bug Tracker":"Поддержка"}</h1><p class="muted">Вопросы, ошибки и ответы команды. Новые ответы появятся в уведомлениях.</p>
 {!staff&&<form onSubmit={create}><label>Тип обращения<select value={newKind} onChange={e=>setNewKind(e.currentTarget.value)}><Options values={kinds}/></select></label><label>{tr("Тема")}<input required maxLength={200} value={subject} onInput={e=>setSubject(e.currentTarget.value)}/></label><label>{newKind==="bug"?"Что произошло и как повторить ошибку":"Сообщение"}<textarea required maxLength={5000} placeholder={newKind==="bug"?"Шаги, ожидаемый результат и фактический результат":"Опишите свой вопрос"} value={message} onInput={e=>setMessage(e.currentTarget.value)}/></label><SupportContext article={article}/><button class="primary" disabled={busy||!subject.trim()||!message.trim()}>Отправить обращение</button></form>}
 <form class="support-search" onSubmit={e=>{e.preventDefault();setSearch(searchText.trim());setBefore(0);}}><label>{tr("Поиск обращений")}<input type="search" maxLength={200} placeholder="Номер, тема или текст сообщения" value={searchText} onInput={e=>setSearchText(e.currentTarget.value)}/></label><div class="row"><button class="primary">Найти</button>{(searchText||search)&&<button type="button" class="ghost" onClick={()=>{setSearchText("");setSearch("");setBefore(0);}}>Сбросить поиск</button>}</div></form>
 <div class="support-filters"><label>{tr("Статус")}<select value={status} onChange={e=>{setStatus(e.currentTarget.value);setBefore(0);}}><option value="">Все статусы</option><Options values={statuses}/></select></label><label>Тип<select value={kind} onChange={e=>{setKind(e.currentTarget.value);setBefore(0);}}><option value="">Все типы</option><Options values={kinds}/></select></label>
 {staff&&<><label>{tr("Приоритет")}<select value={priority} onChange={e=>{setPriority(e.currentTarget.value);setBefore(0);}}><option value="">Все приоритеты</option><Options values={priorities}/></select></label><label>Ответственный, ID<input type="number" min="0" placeholder="Все · 0 — не назначен" value={assignee} onInput={e=>{setAssignee(e.currentTarget.value);setBefore(0);}}/></label></>}
 <button class="ghost" onClick={()=>list.reload()}>{tr("Обновить")}</button></div>
 <ErrorLine error={error||list.error}/>{!list.data&&!list.error?<Loading/>:list.data&&<><ul class="files-list">{list.data.items.map(t=><li key={t.id}><button class="link" onClick={()=>open(t.id)}>#{t.id} — {t.subject}</button><span class="muted">{kinds[t.kind]} · {tr(statuses[t.status])}{staff?` · ${priorities[t.priority]} · ответственный ${t.assignee_id?`#${t.assignee_id}`:"не назначен"}`:""} · <Time iso={t.updated_at}/></span></li>)}</ul>{!list.data.items.length&&<p>Обращений по этим условиям нет.</p>}<div class="row">{before>0&&<button class="ghost" onClick={()=>setBefore(0)}>В начало</button>}{list.data.next_cursor>0&&<button class="ghost" onClick={()=>setBefore(list.data!.next_cursor)}>Следующие</button>}</div></>}
 </section>;
}

function TicketThread({staff,base,id,back}:{staff:boolean;base:string;id:number;back:()=>void}){
 const [after,setAfter]=useState(0),[message,setMessage]=useState(""),[internal,setInternal]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const data=useLoad(()=>get<Thread>(`${base}/${id}?after=${after}`),[base,id,after]);
 async function change(changes?:Changes){if(busy||!data.data)return;setBusy(true);setError(null);try{if(changes)await patch(`${base}/${id}`,{...changes,revision:data.data.ticket.revision});else{await post(`${base}/${id}`,{message,internal:staff&&internal});setMessage("");}data.reload();}catch(e){setError(e);}finally{setBusy(false);}}
 const thread=data.data, closed=thread&&["closed","resolved"].includes(thread.ticket.status);
 return <section class="library-panel support-page"><button class="ghost" onClick={back}>← Обращения</button><ErrorLine error={error||data.error}/>{!thread&&!data.error?<Loading/>:thread&&<><h1>#{id} — {thread.ticket.subject}</h1><p class="muted">{kinds[thread.ticket.kind]} · {tr(statuses[thread.ticket.status])}{staff?` · автор #${thread.ticket.owner_id}`:""}</p><div class="support-filters">
 {thread.permissions.reply&&(staff?<label>{tr("Статус")}<select disabled={busy} value={thread.ticket.status} onChange={e=>void change({status:e.currentTarget.value})}><Options values={statuses}/></select></label>:<button class="ghost" disabled={busy} onClick={()=>void change({status:closed?"open":"closed"})}>{closed?"Открыть снова":"Закрыть обращение"}</button>)}
 <button class="ghost" disabled={busy} onClick={()=>{setError(null);data.reload();}}>{tr("Обновить")}</button></div>
 {thread.permissions.assign&&<Assignment ticket={thread.ticket} busy={busy} change={change}/>}
 <div class="support-replies">{thread.items.map(m=><article class={`library-panel${m.internal?" support-internal":""}`} key={m.id}><strong>{m.internal?"Закрытый комментарий":m.staff?"Поддержка":"Автор обращения"}{staff?` · #${m.author_id}`:""}</strong> · <Time iso={m.created_at}/><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{m.body}</p></article>)}</div>
 <div class="row">{after>0&&<button class="ghost" onClick={()=>setAfter(0)}>Начало переписки</button>}{thread.next_cursor>0&&<button class="ghost" onClick={()=>setAfter(thread.next_cursor)}>Следующие сообщения</button>}</div>
 {!closed&&thread.permissions.reply&&<form onSubmit={e=>{e.preventDefault();void change();}}>{thread.permissions.internal&&<label class="row"><input type="checkbox" checked={internal} onChange={e=>setInternal(e.currentTarget.checked)}/>Закрытый комментарий — только для сотрудников с доступом</label>}<label>{internal?"Закрытый комментарий":"Ответ"}<textarea required maxLength={5000} value={message} onInput={e=>setMessage(e.currentTarget.value)}/></label><button class="primary" disabled={busy||!message.trim()}>{internal?"Сохранить комментарий":"Отправить ответ"}</button></form>}</>}</section>;
}

function Assignment({ticket,busy,change}:{ticket:Ticket;busy:boolean;change:(changes:Changes)=>Promise<void>}){
 const people=useLoad(()=>get<{items:{id:number;username:string;first_name:string;last_name:string}[];more:boolean}>("/admin/tickets/assignees"),[]);
 return <><div class="support-filters"><label>{tr("Приоритет")}<select disabled={busy} value={ticket.priority} onChange={e=>void change({priority:e.currentTarget.value})}><Options values={priorities}/></select></label><label>{tr("Ответственный")}<select disabled={busy||!people.data} value={ticket.assignee_id??0} onChange={e=>void change({assignee_id:Number(e.currentTarget.value)})}><option value="0">Не назначен</option>{ticket.assignee_id&&!people.data?.items.some(u=>u.id===ticket.assignee_id)&&<option value={ticket.assignee_id}>#{ticket.assignee_id} · вне списка</option>}{people.data?.items.map(u=><option key={u.id} value={u.id}>{u.first_name} {u.last_name} (@{u.username})</option>)}</select></label></div><ErrorLine error={people.error}/>{people.data?.more&&<p class="muted">Показаны первые 200 сотрудников.</p>}</>;
}

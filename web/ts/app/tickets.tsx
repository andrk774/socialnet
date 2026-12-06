import { h, Fragment } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post, patch } from "./api.js";
import { ErrorLine, Loading, Time, useLoad } from "./ui.js";
interface Ticket {id:number;owner_id:number;subject:string;status:"open"|"closed";updated_at:string}
interface Reply {id:number;author_id:number;staff:boolean;body:string;created_at:string}
interface Thread {ticket:Ticket;items:Reply[];next_cursor:number}
export function TicketsPage({staff=false}:{staff?:boolean}) {
 const base=staff?"/admin/tickets":"/tickets";
 const [selected,setSelected]=useState<number|null>(null),[status,setStatus]=useState(""),[before,setBefore]=useState(0);
 const [subject,setSubject]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const [query,setQuery]=useState(""),[search,setSearch]=useState("");
 const list=useLoad(()=>get<{items:Ticket[];next_cursor:number}>(`${base}?status=${status}&before=${before}&q=${encodeURIComponent(search)}`),[base,status,before,search]);
 async function create(e:Event){e.preventDefault();if(busy)return;setBusy(true);setError(null);try{const t=await post<{id:number}>(base,{subject,message});setSubject("");setMessage("");setSelected(t.id);list.reload();}catch(e){setError(e);}finally{setBusy(false);}}
 if(selected!==null)return <TicketThread key={`${base}:${selected}`} base={base} id={selected} back={()=>{setSelected(null);list.reload();}}/>;
 return <section class="library-panel support-page"><h1>{staff?"Обращения пользователей":"Поддержка"}</h1><p class="muted">Обращения и ответы сохраняются здесь. Обновите список, чтобы проверить новые ответы.</p>
 {!staff&&<form onSubmit={create}><label>Тема<input required maxLength={200} value={subject} onInput={e=>setSubject(e.currentTarget.value)}/></label><label>Сообщение<textarea required maxLength={5000} value={message} onInput={e=>setMessage(e.currentTarget.value)}/></label><button class="primary" disabled={busy||!subject.trim()||!message.trim()}>Отправить обращение</button></form>}
 <form class="support-search" onSubmit={e=>{e.preventDefault();setSearch(query.trim());setBefore(0);}}><label>Поиск обращений<input type="search" maxLength={200} placeholder="Номер, тема или текст сообщения" value={query} onInput={e=>setQuery(e.currentTarget.value)}/></label><div class="row"><button class="primary">Найти</button>{(query||search)&&<button type="button" class="ghost" onClick={()=>{setQuery("");setSearch("");setBefore(0);}}>Сбросить</button>}</div></form>
 <div class="row"><select aria-label="Статус обращений" value={status} onChange={e=>{setStatus(e.currentTarget.value);setBefore(0);}}><option value="">Все обращения</option><option value="open">Открытые</option><option value="closed">Закрытые</option></select><button class="ghost" onClick={()=>list.reload()}>Обновить</button></div>
 <ErrorLine error={error||list.error}/>{!list.data&&!list.error?<Loading/>:list.data&&<><ul class="files-list">{list.data.items.map(t=><li key={t.id}><button class="link" onClick={()=>setSelected(t.id)}>#{t.id} — {t.subject}</button><span class="muted">{t.status==="open"?"Открыто":"Закрыто"}{staff?` · пользователь #${t.owner_id}`:""} · <Time iso={t.updated_at}/></span></li>)}</ul>{!list.data.items.length&&<p>Обращений пока нет.</p>}<div class="row">{before>0&&<button class="ghost" onClick={()=>setBefore(0)}>В начало</button>}{list.data.next_cursor>0&&<button class="ghost" onClick={()=>setBefore(list.data!.next_cursor)}>Следующие</button>}</div></>}
 </section>;
}
function TicketThread({base,id,back}:{base:string;id:number;back:()=>void}){
 const [after,setAfter]=useState(0),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const data=useLoad(()=>get<Thread>(`${base}/${id}?after=${after}`),[base,id,after]);
 async function change(status?:string){if(busy)return;setBusy(true);setError(null);try{if(status)await patch(`${base}/${id}`,{status});else{await post(`${base}/${id}`,{message});setMessage("");}data.reload();}catch(e){setError(e);}finally{setBusy(false);}}
 return <section class="library-panel support-page"><button class="ghost" onClick={back}>← Обращения</button><ErrorLine error={error||data.error}/>{!data.data&&!data.error?<Loading/>:data.data&&<><h1>#{id} — {data.data.ticket.subject}</h1><div class="row"><span>{data.data.ticket.status==="open"?"Открыто":"Закрыто"}</span><button class="ghost" disabled={busy} onClick={()=>change(data.data!.ticket.status==="open"?"closed":"open")}>{data.data.ticket.status==="open"?"Закрыть обращение":"Открыть снова"}</button><button class="ghost" onClick={()=>data.reload()}>Обновить</button></div>
 {data.data.items.map(m=><article class="library-panel" key={m.id}><strong>{m.staff?"Поддержка":"Автор обращения"}</strong> · <Time iso={m.created_at}/><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{m.body}</p></article>)}
 <div class="row">{after>0&&<button class="ghost" onClick={()=>setAfter(0)}>Начало переписки</button>}{data.data.next_cursor>0&&<button class="ghost" onClick={()=>setAfter(data.data!.next_cursor)}>Следующие сообщения</button>}</div>
 {data.data.ticket.status==="open"&&<form onSubmit={e=>{e.preventDefault();void change();}}><label>Ответ<textarea required maxLength={5000} value={message} onInput={e=>setMessage(e.currentTarget.value)}/></label><button class="primary" disabled={busy||!message.trim()}>Отправить</button></form>}</>}</section>;
}

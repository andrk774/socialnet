import {h,Fragment} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {get} from "./api.js";
import {ErrorLine,Time} from "./ui.js";
type Message={id:number;sender_id:number;author:string;body:string;created_at:string;edited_at?:string;deleted:boolean;encrypted:boolean;attachment_count:number};
type Chat={conversation_id:number;target_id:number;items:Message[];next_cursor:number|null};

export function ReportChat({reportId}:{reportId:number}){
 const [open,setOpen]=useState(false),[data,setData]=useState<Chat|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null),request=useRef(0);
 useEffect(()=>{if(!document.getElementById("message-report-styles")){const link=document.createElement("link");link.id="message-report-styles";link.rel="stylesheet";link.href="/static/message-reports.css";document.head.append(link)}return()=>{request.current++}},[]);
 useEffect(()=>{if(open)dialog.current?.showModal()},[open]);
 async function load(before?:number,append=false){
  const token=++request.current;setBusy(true);setError(null);
  try{const page=await get<Chat>(`/mod/reports/${reportId}/conversation?limit=50${before?`&before=${before}`:""}`);if(token!==request.current)return;setData(old=>({...page,items:append&&old?[...old.items,...page.items.filter(m=>!old.items.some(x=>x.id===m.id))]:page.items}));}
  catch(e){if(token===request.current){setData(null);setError(e)}}finally{if(token===request.current)setBusy(false)}
 }
 function close(){request.current++;setData(null);setBusy(false);dialog.current?.close()}
 return <><button ref={trigger} class="ghost" type="button" onClick={()=>{setOpen(true);void load()}}>Открыть чат по жалобе</button>
 {open&&<dialog ref={dialog} class="message-report-dialog report-chat-dialog" aria-label="Чат по жалобе" onCancel={e=>{e.preventDefault();close()}} onClose={()=>{setOpen(false);setData(null);trigger.current?.focus()}}>
  <header><h2>Чат по жалобе №{reportId}</h2><button type="button" class="ghost" onClick={close}>Закрыть</button></header>
  <p>История доступна только для чтения, пока жалоба открыта. Каждый запрос записывается в журнал. Удалённый и зашифрованный текст не раскрывается. Вложения показаны количеством, без доступа к файлам.</p>
  <ErrorLine error={error}/>{error&&<button type="button" class="ghost" disabled={busy} onClick={()=>void load()}>Повторить</button>}
  {data&&<><div class="message-report-buttons"><button type="button" class="ghost" disabled={busy} onClick={()=>void load(data.target_id+1)}>К сообщению жалобы</button><button type="button" class="ghost" disabled={busy} onClick={()=>void load()}>Последние сообщения</button></div>
  {data.next_cursor&&<button type="button" class="ghost" disabled={busy} onClick={()=>void load(data.next_cursor!,true)}>Загрузить более ранние</button>}
  <ol class="report-chat-messages">{[...data.items].reverse().map(m=><li key={m.id} class={m.id===data.target_id?"reported":""}>
   <div><strong>{m.author||`Пользователь #${m.sender_id}`}</strong> · <Time iso={m.created_at}/>{m.edited_at&&<span> · изменено</span>}{m.id===data.target_id&&<b> · Сообщение жалобы</b>}</div>
   <div class="report-chat-text">{m.deleted?"Сообщение удалено":m.encrypted?"Зашифрованное сообщение: текст недоступен":m.body||"Без текста"}</div>
   {m.attachment_count>0&&<small>Вложений: {m.attachment_count}</small>}
  </li>)}</ol>{data.items.length===0&&<p>Сообщений нет.</p>}</>}
  {busy&&<p role="status">Загрузка истории…</p>}
 </dialog>}</>;
}

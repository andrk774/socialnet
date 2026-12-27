import {h,Fragment} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {post} from "./api.js";
import {ErrorLine} from "./ui.js";
const reasons=["Спам или реклама","Оскорбления или угрозы","Чужие личные данные","Мошенничество","Незаконный контент","Другое"];

import {translate as t} from "./i18n.js";
export function MessageReport({id,encrypted=false}:{id:number;encrypted?:boolean}){
 const [share,setShare]=useState(false),[excerpt,setExcerpt]=useState("");
 const [open,setOpen]=useState(false),[reason,setReason]=useState(reasons[0]),[details,setDetails]=useState(""),[busy,setBusy]=useState(false),[sent,setSent]=useState(0),[error,setError]=useState<unknown>(null);
 const dialog=useRef<HTMLDialogElement>(null),trigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{if(!document.getElementById("message-report-styles")){const link=document.createElement("link");link.id="message-report-styles";link.rel="stylesheet";link.href="/static/message-reports.css";document.head.append(link)}},[]);
 useEffect(()=>{if(open&&!dialog.current?.open)dialog.current?.showModal()},[open]);
 function close(){dialog.current?.close()}
 async function submit(e:Event){e.preventDefault();if(busy||(share&&!excerpt.trim()))return;const text=reason==="Другое"?details.trim():reason+(details.trim()?": "+details.trim():"");if(!text)return;setBusy(true);setError(null);try{const receipt=await post<{id:number}>("/reports",{target_type:"message",target_id:id,reason:text,...(encrypted&&share?{share_excerpt:true,submitted_excerpt:excerpt.trim()}:{})});setSent(receipt.id);close()}catch(err){setError(err)}finally{setBusy(false)}}
 return <><button ref={trigger} type="button" class="message-report-icon" aria-label={sent?"Жалоба на сообщение отправлена":"Пожаловаться на сообщение"} title={sent?"Жалоба отправлена":"Пожаловаться"} disabled={!!sent} onClick={()=>setOpen(true)}><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3h8l5 5v8l-5 5H8l-5-5V8Z"/>{sent?<path d="m7 12 3 3 7-7"/>:<><path d="M12 7.5v5"/><circle cx="12" cy="16.5" r="1" fill="currentColor" stroke="none"/></>}</svg></button>
 {sent>0&&<span class="muted" role="status">Жалоба отправлена модераторам. <a href="/reports/mine">№{sent} · Статус</a></span>}
 {open&&<dialog ref={dialog} class="message-report-dialog" aria-label="Пожаловаться на сообщение" onCancel={e=>{e.preventDefault();close()}} onClose={()=>{setShare(false);setExcerpt("");setOpen(false);trigger.current?.focus()}} onClick={e=>{if(e.target===dialog.current)close()}}><form onSubmit={submit}>
  <h2>Пожаловаться на сообщение</h2><p>{t("report.hint")}</p>
  <label>Причина<select aria-label="Причина" value={reason} disabled={busy} onChange={e=>setReason(e.currentTarget.value)}>{reasons.map(r=><option key={r}>{r}</option>)}</select></label>
  <label>Подробности{reason!=="Другое"&&" (необязательно)"}<textarea required={reason==="Другое"} maxLength={900} rows={3} disabled={busy} value={details} onInput={e=>setDetails(e.currentTarget.value)}/></label>
  {encrypted&&<fieldset disabled={busy}>
    <label><input type="checkbox" checked={share} onChange={e=>{setShare(e.currentTarget.checked);setExcerpt("")}}/>{t("report.consent")}</label>
    {share&&<label>{t("report.excerpt")}<textarea required rows={5} maxLength={4000} value={excerpt} onInput={e=>setExcerpt(e.currentTarget.value)}/></label>}
  </fieldset>}
  <ErrorLine error={error}/><div class="message-report-buttons"><button type="button" class="ghost" onClick={close}>Отмена</button><button type="submit" class="primary" disabled={busy||(share&&!excerpt.trim())||(reason==="Другое"&&!details.trim())}>{busy?"Отправка…":"Отправить жалобу"}</button></div>
 </form></dialog>}</>;
}

import { h } from "../vendor/preact/index.js";
import { useState, useRef, useEffect } from "../vendor/preact/hooks.js";
import { get, Message, Page } from "./api.js";
import { translate as t, useLocale } from "./i18n.js";
import { on } from "./realtime.js";
import { ErrorLine, Time } from "./ui.js";

type Result = Message & {conversation_title:string};
export function ImportantMessages() {
  useLocale();
  const [open,setOpen]=useState(false);
  const [query,setQuery]=useState("");
  const [rows,setRows]=useState<Result[]>([]);
  const [cursor,setCursor]=useState<number|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<unknown>(null);
  const seq=useRef(0);
  async function load(before?:number) {
    const request=++seq.current;
    setBusy(true);setError(null);
    try {
      const args=new URLSearchParams({q:query.trim(),limit:"30"});
      if(before)args.set("before",String(before));
      const page=await get<Page<Result>>("/messages/important?"+args);
      if(request!==seq.current)return;
      setRows(old=>before?[...old,...page.items]:page.items);
      setCursor(page.next_cursor);
    } catch(e) {if(request===seq.current)setError(e);}
    finally {if(request===seq.current)setBusy(false);}
  }
  useEffect(()=>{
    if(!open)return;
    setRows([]);setCursor(null);setBusy(true);
    const reload=()=>void load();
    const timer=window.setTimeout(reload,200);
    const cleanup=["message_star","message_updated","realtime_connected"].map(event=>on(event,reload));
    window.addEventListener("focus",reload);
    return ()=>{seq.current++;clearTimeout(timer);cleanup.forEach(fn=>fn());window.removeEventListener("focus",reload);};
  },[open,query]);
  return <section>
    <button class="chip" aria-expanded={open} onClick={()=>setOpen(!open)}>★ {t("stars.title")}</button>
    {open&&<div>
      <input type="search" maxLength={200} placeholder={t("stars.search")} aria-label={t("stars.search")} value={query} onInput={e=>setQuery(e.currentTarget.value)}/>
      {error&&<div><ErrorLine error={error}/><button onClick={()=>void load()}>{t("stars.reload")}</button></div>}
      {busy&&<p role="status">{t("stars.loading")}</p>}
      {!busy&&!error&&!rows.length&&<p>{t("stars.empty")}</p>}
      <ul class="conv-list">{rows.map(m=><li key={m.id}><a class="conv" href={`/im/${m.conversation_id}?message=${m.id}`}>
        <span class="conv-main"><strong class="conv-title">{m.conversation_title}</strong>
        <span class="muted conv-last">{m.encrypted?t("stars.encrypted"):m.body||t("chat.attachment")}</span></span>
        <Time iso={m.created_at}/>
      </a></li>)}</ul>
      {cursor&&<button disabled={busy} onClick={()=>void load(cursor)}>{t("stars.more")}</button>}
    </div>}
  </section>;
}

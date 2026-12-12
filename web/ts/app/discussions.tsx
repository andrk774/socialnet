import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post, put } from "./api.js";
import { ErrorLine, Time, useLoad } from "./ui.js";
import { translate as t, useLocale } from "./i18n.js";

interface Entry {id:number; author_id:number; body:string; created_at:string}
interface Topic extends Entry {title:string; pinned:boolean; closed:boolean}
interface Page<T> {items:T[]; next_offset:number|null; can_write:boolean; can_moderate:boolean}

function Pager({offset,next,change}:{offset:number;next:number|null;change:(v:number)=>void}){
  return <div class="row">
    {offset>0&&<button onClick={()=>change(Math.max(0,offset-20))}>{t("forum.prev")}</button>}
    {next!==null&&<button onClick={()=>change(next)}>{t("forum.next")}</button>}
  </div>;
}

export function Discussions({id}:{id:number}) {
  useLocale();
  const base=`/communities/${id}/topics`;
  const [offset,page]=useState(0);
  const data=useLoad(()=>get<Page<Topic>>(base+"?offset="+offset),[base,offset]);
  const [title,setTitle]=useState(""), [body,setBody]=useState("");
  const [error,setError]=useState<unknown>(null), [busy,setBusy]=useState(false);
  async function save(topic?:number, patch?:Partial<Topic>){
    setError(null);setBusy(true);
    try{
      if(topic)await put(base+"/"+topic,patch);
      else {await post(base,{title,body});setTitle("");setBody("");}
      if(offset)page(0);else data.reload();
    }catch(e){setError(e);}finally{setBusy(false);}
  }
  return <section>
    <h2>{t("forum.topics")}</h2>
    <ErrorLine error={error||data.error}/>
    {data.data?.can_write&&<form onSubmit={e=>{e.preventDefault();void save();}}>
      <input required maxLength={120} disabled={busy} aria-label={t("forum.title")} placeholder={t("forum.title")} value={title} onInput={e=>setTitle(e.currentTarget.value)}/>
      <textarea required maxLength={10000} disabled={busy} aria-label={t("forum.text")} value={body} onInput={e=>setBody(e.currentTarget.value)}/>
      <button class="primary" disabled={busy}>{t("forum.create")}</button>
    </form>}
    {data.data?.items.map(topic=><article key={topic.id} class="card">
      <h3>{topic.pinned&&"📌 "}{topic.title} {topic.closed&&t("forum.closed")}</h3>
      <EntryText item={topic}/>
      {data.data?.can_moderate&&<div class="row">
        <button disabled={busy} onClick={()=>void save(topic.id,{pinned:!topic.pinned})}>{t(topic.pinned?"forum.unpin":"forum.pin")}</button>
        <button disabled={busy} onClick={()=>void save(topic.id,{closed:!topic.closed})}>{t(topic.closed?"forum.open":"forum.close")}</button>
      </div>}
      <Replies path={base+"/"+topic.id+"/replies"} closed={topic.closed}/>
    </article>)}
    {data.data&&<Pager offset={offset} next={data.data.next_offset} change={page}/>}
  </section>;
}
function EntryText({item}:{item:Entry}){
  return <div><small>#{item.author_id} · <Time iso={item.created_at}/></small><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{item.body}</p></div>;
}
function Replies({path,closed}:{path:string;closed:boolean}){
  const [open,setOpen]=useState(false);
  return <div><button class="link" aria-expanded={open} onClick={()=>setOpen(!open)}>{t("forum.replies")}</button>
    {open&&<ReplyList path={path} closed={closed}/>}</div>;
}
function ReplyList({path,closed}:{path:string;closed:boolean}){
  const [offset,page]=useState(0),[body,setBody]=useState("");
  const [error,setError]=useState<unknown>(null),[busy,setBusy]=useState(false);
  const data=useLoad(()=>get<Page<Entry>>(path+"?offset="+offset),[path,offset]);
  async function send(){
    setBusy(true);setError(null);
    try {await post(path,{body});setBody("");data.reload();}
    catch(e){setError(e);}finally{setBusy(false);}
  }
  return <section>
    <ErrorLine error={error||data.error}/>
    {data.data?.items.map(item=><EntryText key={item.id} item={item}/>)}
    {data.data&&<Pager offset={offset} next={data.data.next_offset} change={page}/>}
    {!closed&&data.data?.can_write&&<form onSubmit={e=>{e.preventDefault();void send();}}>
      <textarea required maxLength={10000} disabled={busy} value={body} aria-label={t("forum.reply")} onInput={e=>setBody(e.currentTarget.value)}/>
      <button disabled={busy}>{t("forum.reply")}</button>
    </form>}
  </section>;
}

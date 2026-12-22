import {InterestChannels,useChannels} from "./interest-channels.js";
import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, post, put } from "./api.js";
import { ErrorLine, Time, useLoad } from "./ui.js";
import { translate as t, useLocale } from "./i18n.js";

interface Entry {id:number; author_id:number; body:string; created_at:string;badge?:string}
interface Topic extends Entry {title:string; pinned:boolean; closed:boolean;tag:string;channel_id?:number;can_solve:boolean;solution_id?:number;solution?:string}
interface Page<T> {items:T[]; next_offset:number|null; can_write:boolean; can_moderate:boolean}

function Pager({offset,next,change}:{offset:number;next:number|null;change:(v:number)=>void}){
  return <div class="row">
    {offset>0&&<button onClick={()=>change(Math.max(0,offset-20))}>{t("forum.prev")}</button>}
    {next!==null&&<button onClick={()=>change(next)}>{t("forum.next")}</button>}
  </div>;
}

const tags:Record<string,string>={question:"Вопрос",discussion:"Обсуждение",announcement:"Объявление"};
export function Discussions({id,initial=0}:{id:number;initial?:number}) {
  useLocale();
  const base=`/communities/${id}/topics`;
  const [offset,page]=useState(0);
  const channels=useChannels(id);
  const [channel,setChannel]=useState(initial?String(initial):""), [filter,setFilter]=useState("");
  const [tag,setTag]=useState("discussion"), [query,setQuery]=useState(""),[search,setSearch]=useState("");
  const params=new URLSearchParams({offset:String(offset),channel,tag:filter,q:search}).toString();
  const data=useLoad(()=>get<Page<Topic>>(base+"?"+params),[base,params]);
  function selectChannel(value:string){setChannel(value);page(0);setSearch("");setQuery("");setFilter("")}
  const current=channels.items.find(c=>String(c.id)===channel);
  const [title,setTitle]=useState(""), [body,setBody]=useState("");
  const [error,setError]=useState<unknown>(null), [busy,setBusy]=useState(false);
  async function save(topic?:number, patch?:Partial<Topic>){
    setError(null);setBusy(true);
    try{
      if(topic)await put(base+"/"+topic,patch);
      else {await post(base,{title,body,tag,channel_id:current?.id});setTitle("");setBody("");selectChannel(current?String(current.id):"")}
      if(offset)page(0);else data.reload();
    }catch(e){setError(e);}finally{setBusy(false);}
  }
  return <section>
    <h2>{t("forum.topics")}</h2>
    <InterestChannels channels={channels} open={value=>selectChannel(String(value))} onChange={()=>{selectChannel("");data.reload()}}/>
    <form class="forum-filters" onSubmit={e=>{e.preventDefault();page(0);setSearch(query.trim())}}>
     <select aria-label="Канал обсуждений" value={channel} onChange={e=>selectChannel(e.currentTarget.value)}>
      <option value="">Все каналы</option>
      {channels.data?.member&&<option value="mine">Мои подписки</option>}
      {channels.items.map(c=><option key={c.id} value={String(c.id)}># {c.title}</option>)}
     </select>
     <select aria-label="Показать темы" value={filter} onChange={e=>{setFilter(e.currentTarget.value);page(0)}}>
      <option value="">Все темы</option><option value="unresolved">Без решения</option>
      <option value="solved">С решением</option><option value="announcement">Объявления</option>
      <option value="discussion">Обсуждения</option><option value="question">Вопросы</option>
     </select>
     <input type="search" maxLength={120} aria-label="Поиск по темам" placeholder="Поиск по темам" value={query} onInput={e=>setQuery(e.currentTarget.value)}/>
     <button class="ghost">Найти тему</button>
    </form>
    <ErrorLine error={error||data.error||channels.error}/>
    {data.data?.items.length===0&&<p class="muted">Подходящих тем пока нет.</p>}
    {data.data?.can_write&&<form onSubmit={e=>{e.preventDefault();void save();}}>
      <label>{current?"Новая тема в канале «"+current.title+"»":"Новая тема в общих обсуждениях"}
       <select aria-label="Тип темы" value={tag} onChange={e=>setTag(e.currentTarget.value)}>
        <option value="discussion">Обсуждение</option><option value="question">Вопрос</option>
        {data.data.can_moderate&&<option value="announcement">Объявление</option>}
       </select>
      </label>
      <input required maxLength={120} disabled={busy} aria-label={t("forum.title")} placeholder={t("forum.title")} value={title} onInput={e=>setTitle(e.currentTarget.value)}/>
      <textarea required maxLength={10000} disabled={busy} aria-label={t("forum.text")} value={body} onInput={e=>setBody(e.currentTarget.value)}/>
      <button class="primary" disabled={busy}>{t("forum.create")}</button>
    </form>}
    {data.data?.items.map(topic=><article key={topic.id} class="card">
      <div class="forum-meta">{topic.channel_id&&<strong># {channels.items.find(c=>c.id===topic.channel_id)?.title}</strong>}
       <span>{tags[topic.tag]}</span>{topic.badge&&<span>Интерес · {topic.badge}</span>}{topic.solution_id&&<span>✓ Решено</span>}</div>
      <h3>{topic.pinned&&"📌 "}{topic.title} {topic.closed&&t("forum.closed")}</h3>
      <EntryText item={topic}/>
      {topic.solution&&<div class="forum-solution"><strong>Полезный ответ</strong><p>{topic.solution}</p>
       {topic.can_solve&&<button class="link" disabled={busy} onClick={()=>void save(topic.id,{solution_id:0})}>Снять отметку</button>}
      </div>}
      {data.data?.can_moderate&&<div class="row">
        <button disabled={busy} onClick={()=>void save(topic.id,{pinned:!topic.pinned})}>{t(topic.pinned?"forum.unpin":"forum.pin")}</button>
        <button disabled={busy} onClick={()=>void save(topic.id,{closed:!topic.closed})}>{t(topic.closed?"forum.open":"forum.close")}</button>
      </div>}
      <Replies path={base+"/"+topic.id+"/replies"} closed={topic.closed} solve={topic.tag==="question"&&topic.can_solve?(replyId)=>void save(topic.id,{solution_id:replyId}):undefined}/>
    </article>)}
    {data.data&&<Pager offset={offset} next={data.data.next_offset} change={page}/>}
  </section>;
}
function EntryText({item}:{item:Entry}){
  return <div><small>#{item.author_id} · <Time iso={item.created_at}/></small><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{item.body}</p></div>;
}
type ReplyProps={path:string;closed:boolean;solve?:(id:number)=>void};
function Replies({path,closed,solve}:ReplyProps){
  const [open,setOpen]=useState(false);
  return <div><button class="link" aria-expanded={open} onClick={()=>setOpen(!open)}>{t("forum.replies")}</button>
    {open&&<ReplyList path={path} closed={closed} solve={solve}/>}</div>;
}
function ReplyList({path,closed,solve}:ReplyProps){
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
    {data.data?.items.map(item=><div key={item.id}><EntryText item={item}/>{solve&&<button class="link" onClick={()=>solve(item.id)}>Отметить как решение</button>}</div>)}
    {data.data&&<Pager offset={offset} next={data.data.next_offset} change={page}/>}
    {!closed&&data.data?.can_write&&<form onSubmit={e=>{e.preventDefault();void send();}}>
      <textarea required maxLength={10000} disabled={busy} value={body} aria-label={t("forum.reply")} onInput={e=>setBody(e.currentTarget.value)}/>
      <button disabled={busy}>{t("forum.reply")}</button>
    </form>}
  </section>;
}

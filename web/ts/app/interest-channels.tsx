import {h} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {get,post,put,del} from "./api.js";
import {ErrorLine,useLoad} from "./ui.js";

export interface Channel {id:number;title:string;badge:string;subscribed:boolean}
interface ChannelList {items:Channel[];admin:boolean;member:boolean}
export function useChannels(id:number){
 const path=`/communities/${id}/channels`;
 const data=useLoad(()=>get<ChannelList>(path),[path]);
 return {...data,path,items:data.data?.items||[]};
}

export function InterestChannels({channels,open,onChange}:{channels:ReturnType<typeof useChannels>;open:(id:number)=>void;onChange?:()=>void}){
 const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const [title,setTitle]=useState(""),[badge,setBadge]=useState("");
 const {items,path,data}=channels;
 async function perform(fn:()=>Promise<void>){
  if(busy)return;
  setError(null);setBusy(true);
  try{await fn();channels.reload();onChange?.()}catch(e){setError(e)}finally{setBusy(false)}
 }
 if(!data||(!items.length&&!data.admin))return null;
 return <aside class="interest-channels">
  <h3>Каналы по интересам</h3>
  {data.member&&<p>Выберите каналы для своей ленты. Роль по интересам видна в обсуждениях и не меняет права доступа.</p>}
  <ErrorLine error={error}/>
  {items.map(c=><div class="interest-line" key={c.id}>
   <button class="link" type="button" onClick={()=>open(c.id)}># {c.title}</button>
   {data.member&&<button class="chip" type="button" disabled={busy} aria-pressed={c.subscribed}
    onClick={()=>void perform(async()=>{await put(path+"/"+c.id,{subscribed:!c.subscribed})})}>
    {c.subscribed?"✓ ":"＋ "}{c.badge}
   </button>}
   {data.admin&&<button class="link" type="button" disabled={busy} aria-label={"Удалить канал "+c.title} onClick={()=>{
    if(confirm("Удалить канал? Темы и ответы останутся в общих обсуждениях."))void perform(async()=>{await del(path+"/"+c.id)})
   }}>×</button>}
  </div>)}
  {data.admin&&<details><summary>Создать канал</summary>
   <form class="interest-form" onSubmit={e=>{e.preventDefault();void perform(async()=>{
    await post(path,{title,badge});setTitle("");setBadge("");
   })}}>
    <label>Название канала<input maxLength={48} required value={title} placeholder="Книжный клуб" onInput={e=>setTitle(e.currentTarget.value)}/></label>
    <label>Роль по интересам<input maxLength={32} required value={badge} placeholder="Читатель" onInput={e=>setBadge(e.currentTarget.value)}/></label>
    <button class="primary" disabled={busy||!title.trim()||!badge.trim()}>Добавить канал</button>
   </form></details>}
 </aside>;
}

export function WelcomeChannels({id,open}:{id:number;open:(id:number)=>void}){
 const channels=useChannels(id);
 return <InterestChannels channels={channels} open={open}/>;
}

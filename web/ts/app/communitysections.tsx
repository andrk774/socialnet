import {WelcomeChannels} from "./interest-channels.js";
import { Discussions } from "./discussions.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, post, put, del } from "./api.js";
import { ErrorLine, RichText, useLoad } from "./ui.js";
interface Entry {id:number;title:string;body:string;revision:number}
interface Section {items:Entry[];permissions:{read_role:string;write_role:string};can_write:boolean;can_manage:boolean}
const sections=[["wiki","Wiki"],["discussions","Обсуждения"],["photos","Фото"],["videos","Видео"],["files","Файлы"],["events","События"]];
const roles=[["everyone","Все"],["member","Участник"],["editor","Редактор"],["moderator","Модератор"],["admin","Администратор"],["owner","Владелец"]];
export function CommunitySections({id,role}:{id:number;role:string}) {
 const [channel,setChannel]=useState(0);
 const [section,setSection]=useState(()=>new URLSearchParams(location.search).get("section")==="files"?"files":"wiki");
 return <section>{["owner","admin"].includes(role)&&<CommunityEditors id={id} role={role}/>}<div class="row">{sections.map(([key,title])=><button class={section===key?"chip active":"chip"} onClick={()=>{setSection(key);setChannel(0)}}>{title}</button>)}</div>{section!=="discussions"&&role&&<WelcomeChannels key={id} id={id} open={value=>{setSection("discussions");setChannel(value)}}/>}
 {section==="discussions"&&<Discussions key={id} id={id} initial={channel}/>}<SectionContent key={`${id}:${section}`} id={id} section={section}/></section>;
}
function CommunityEditors({id,role}:{id:number;role:string}){
 const [after,setAfter]=useState(0);const [error,setError]=useState<unknown>(null);const [busy,setBusy]=useState(false);
 const members=useLoad(()=>get<{items:{id:number;username:string;role:string}[];next_cursor?:number}>(`/communities/${id}/members?limit=50&after=${after}`),[id,after]);
 return <details><summary>Команда сообщества</summary><ErrorLine error={error??members.error}/>{members.data?.items.map(m=><label key={m.id}>@{m.username}<select aria-label={`Роль ${m.username}`} value={m.role} disabled={busy||m.role==="owner"||(role!=="owner"&&m.role==="admin")} onChange={async e=>{setBusy(true);setError(null);try{await put(`/communities/${id}/members/${m.id}/role`,{role:e.currentTarget.value});members.reload()}catch(e){setError(e)}finally{setBusy(false)}}}>{roles.filter(([v])=>v!=="everyone"&&(role==="owner"||v!=="admin"||m.role==="admin")).map(([v,title])=><option value={v} disabled={v==="owner"}>{title}</option>)}</select></label>)}<div class="row">{after>0&&<button onClick={()=>setAfter(0)}>В начало</button>}{members.data?.items.length===50&&<button onClick={()=>setAfter(members.data!.items[49].id)}>Следующие участники</button>}</div></details>
}
function SectionContent({id,section}:{id:number;section:string}) {
 const path=`/communities/${id}/sections/${section}`;const data=useLoad(()=>get<Section>(path),[path]);
 useEffect(()=>{
   const page=Number(new URLSearchParams(location.search).get("page"));
   if(page&&data.data)document.getElementById("page-"+page)?.scrollIntoView({block:"center"});
 },[data.data]);
 const [edit,setEdit]=useState<Entry|null>(null);const [history,setHistory]=useState<Entry[]>([]);const [error,setError]=useState<unknown>(null);const [busy,setBusy]=useState(false);
 async function run(fn:()=>Promise<unknown>){setBusy(true);setError(null);try{await fn();data.reload()}catch(e){setError(e)}finally{setBusy(false)}}
 return <div class="stack"><ErrorLine error={error??data.error}/>
 {data.data?.can_manage&&<details><summary>Права раздела</summary><p>Права действуют на материалы этого раздела. Закрытое сообщество остаётся доступным только участникам.</p>
 {["read_role","write_role"].map(key=><label>{key==="read_role"?"Чтение":"Редактирование"}<select disabled={busy} value={data.data!.permissions[key as "read_role"|"write_role"]} onChange={e=>{const p={...data.data!.permissions,[key]:e.currentTarget.value};void run(()=>put(`${path}/permissions`,p))}}>
 {roles.filter(([v])=>key==="read_role"||v!=="everyone").map(([value,title])=><option value={value}>{title}</option>)}</select></label>)}</details>}
 {data.data?.can_write&&<button onClick={()=>setEdit({id:0,title:"",body:"",revision:0})}>Добавить материал</button>}
 {edit&&<form class="stack" onSubmit={e=>{e.preventDefault();void run(async()=>{await(edit.id?put(`${path}/${edit.id}`,edit):post(path,edit));setEdit(null)})}}>
 <input aria-label="Название" required maxLength={120} value={edit.title} onInput={e=>setEdit({...edit,title:e.currentTarget.value})}/>
 <textarea aria-label="Содержимое" rows={8} maxLength={20000} placeholder="Текст и ссылки на материалы" value={edit.body} onInput={e=>setEdit({...edit,body:e.currentTarget.value})}/>
 <div class="row"><button disabled={busy}>Сохранить</button><button type="button" onClick={()=>setEdit(null)}>Отмена</button></div></form>}
 {data.data?.items.map(p=><article class="post" id={"page-"+p.id} key={p.id}><h3>{p.title}</h3><div class="post-text"><RichText text={p.body}/></div><small>Версия {p.revision}</small>
 <div class="row"><button onClick={()=>run(async()=>setHistory((await get<{items:Entry[]}>(`${path}/${p.id}/history`)).items))}>История</button>
 {data.data?.can_write&&<><button onClick={()=>setEdit({...p})}>Изменить</button><button onClick={()=>{if(confirm("Удалить материал и историю?"))void run(()=>del(`${path}/${p.id}`))}}>Удалить</button></>}</div></article>)}
 {history.length>0&&<details open><summary>История изменений</summary><button onClick={()=>setHistory([])}>Закрыть</button>{history.map(p=><article><h4>{p.title} · версия {p.revision}</h4><div class="post-text"><RichText text={p.body}/></div></article>)}</details>}
 </div>;
}

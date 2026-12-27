import { h } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";

type Card = { id:number; kind:string; text:string };
type View = {
 profile:{ username:string;first_name:string;last_name:string;city?:string;about?:string;status_text?:string;closed:boolean };
 searchable:boolean; collections:{id:number;title:string}[]; posts:Card[];items?:Card[];before?:number;
};

export function AudiencePreview() {
 const [role,setRole]=useState("guest");
 const [cid,choose]=useState(0);
 const [before,page]=useState(0);
 const [revision,refresh]=useState(0);
 function reset(){choose(0);page(0)}
 useEffect(()=>{
   const update=()=>{if(document.visibilityState==="visible")refresh(n=>n+1)};
   window.addEventListener("focus",update);
   document.addEventListener("visibilitychange",update);
   return ()=>{window.removeEventListener("focus",update); document.removeEventListener("visibilitychange",update)};
 },[]);
 return <section class="library-panel stack" style={{overflowWrap:"anywhere",marginBottom:"7rem"}}>
  <div class="row"><a href="/edit">Редактировать профиль</a><a href="/collections">Мои коллекции</a></div>
  <h1>Как видят мой профиль</h1>
  <label>Режим просмотра<select value={role} onChange={e=>{reset();setRole(e.currentTarget.value)}}>
    <option value="guest">Гость</option><option value="friend">Друг</option><option value="subscriber">Подписчик</option>
  </select></label>
  <p class="muted">Гость вошёл на сайт без подписки. Подписчик читает вас, а с другом подписка взаимная. В этом примере нет личных исключений и доступа по спискам.</p>
  {cid>0&&<button class="link" onClick={reset}>← Все доступные коллекции</button>}
  <PreviewResult key={[role,cid,before,revision].join("-")} role={role} cid={cid} choose={choose} before={before} page={page}/>
 </section>
}

function PreviewResult({role,cid,choose,before,page}:{role:string;cid:number;choose:(n:number)=>void;before:number;page:(n:number)=>void}){
 const path="/users/me/preview?as="+role+(cid?"&collection="+cid:"")+(before?"&before="+before:"");
 const result=useLoad(()=>get<View>(path),[path]);
 if(result.error)return <ErrorLine error={result.error}/>;
 if(!result.data)return <Loading/>;
 const {profile:p,collections,posts,items,searchable,before:next}=result.data;
 return <div class="stack">
   <div><h2>{p.first_name} {p.last_name}</h2><span class="muted">@{p.username} · {searchable?"Видно в поиске людей":"Скрыто в поиске людей"}</span>
    {p.closed?<p>Профиль закрыт</p>:<div>{p.status_text&&<p>{p.status_text}</p>}{p.city&&<p>{p.city}</p>}{p.about&&<p>{p.about}</p>}</div>}</div>
   <div><h2>Коллекции по ссылке</h2>
    {!collections.length&&<p>Нет доступных коллекций.</p>}
    {collections.map(c=><div key={c.id}><button type="button" aria-pressed={cid===c.id} class="link" onClick={()=>choose(c.id)}>{c.title}</button>
      {cid===c.id&&items&&<div><Cards list={items}/><small>Показаны ссылки, записи, видео и фото профиля или публикаций без загрузки вложений.</small></div>}</div>)}
   </div>
   <div><h2>Записи на стене</h2><Cards list={posts}/>
    <div class="row">{before>0&&<button class="link" onClick={()=>page(0)}>К первым записям</button>}{next&&<button class="ghost" onClick={()=>page(next)}>Более ранние</button>}</div>
   </div>
 </div>
}
function Cards({list}:{list:Card[]}){
 const labels:Record<string,string>={post:"Запись",link:"Ссылка",video:"Видео",photo:"Фото"};
 return list.length?<ul class="plain-list">{list.map(c=><li key={c.id} style={{display:"block"}}><span class="muted">{labels[c.kind]} · </span>{c.text||"Без подписи"}</li>)}</ul>:<p class="muted">Нет доступных материалов.</p>
}

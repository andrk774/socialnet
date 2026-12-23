import { celebrate } from "./socialmotion.js";
import {h,Fragment} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {get,post,put,del,Page,UserCard,fullName} from "./api.js";
import {Avatar,Empty,ErrorLine,Loading} from "./ui.js";
import {Icon} from "./shellparts.js";
import {navigate,query} from "./router.js";
import {startCall} from "./calls.js";
const groups=[["university","Друзья по вузу"],["school","Друзья по школе"],["colleagues","Коллеги"],["close","Близкие друзья"],["family","Родственники"]];
type Counts=Record<string,number>;

export function FriendsPage({userId}:{userId:number}) {
 const target=Number(query("user"))||userId;
 return <FriendsHub key={target} target={target} self={target===userId}/>;
}

function FriendsHub({target,self}:{target:number;self:boolean}) {
 const [tab,setTab]=useState(query("tab")==="online"?"online":"friends"),[counts,setCounts]=useState<Counts>({});
 const [filter,setFilter]=useState(""),[group,setGroup]=useState(""),[filters,setFilters]=useState(false);
 const [revision,refresh]=useState(0);
 const list=tab==="friends"||tab==="online";
 const heading=useRef<HTMLDivElement>(null);
 function switchTo(id:string){
  setTab(id);setFilter("");setGroup("");setFilters(false);
  heading.current?.scrollIntoView({block:"nearest"});
 }
 function findPeople(){navigate("/search?type=users"+(filter.trim().length>=2?"&q="+encodeURIComponent(filter.trim()):""))}
 function count(id:string,n:number){setCounts(old=>old[id]===n?old:{...old,[id]:n})}
 const requests=[["incoming","Входящие"],["outgoing","Исходящие"]];
 return <section class="friends-hub" aria-label="Друзья">
  <div class={self?"friend-stream":"friend-stream friend-public"}>
   {self&&list&&<RequestPreview userId={target} open={()=>switchTo("incoming")} accepted={()=>refresh(v=>v+1)}/>}
   <section class="friend-directory">
    <div class="friend-bar" ref={heading}>
     <nav aria-label="Друзья и заявки">
      {(list?[["friends","Все друзья"],["online","Онлайн"]]:requests).map(([id,label])=>
       <button key={id} type="button" aria-pressed={tab===id} onClick={()=>switchTo(id)}>
        {label}{counts[id]!==undefined&&<span>{counts[id]}</span>}
       </button>)}
     </nav>
     {list?<button class="primary friend-find" onClick={findPeople}>Найти друзей</button>:
       <button class="friend-return" onClick={()=>switchTo("friends")}>Мои друзья</button>}
    </div>
    {self&&list&&<button class="friend-mobile-requests" onClick={()=>switchTo("incoming")}>Заявки в друзья<Icon name="chevron"/></button>}
    <div class="friend-search">
     <Icon name="search"/>
     <input type="search" aria-label="Поиск в списке" placeholder="Введите запрос" maxLength={64}
       value={filter} onInput={e=>setFilter(e.currentTarget.value)}/>
     {self&&list&&<button aria-label="Фильтр по списку" title="Фильтр по списку" aria-expanded={filters}
       class={group?"filtered":""} onClick={()=>setFilters(v=>!v)}>
       <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <path d="M3 7h10m5 0h3M3 17h3m5 0h10"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/>
       </svg>
     </button>}
    </div>
    {filters&&<label class="friend-category">Список<select aria-label="Список" value={group} onChange={e=>setGroup(e.currentTarget.value)}>
     <option value="">Все списки</option>{groups.map(([key,label])=><option key={key} value={key}>{label}</option>)}
    </select></label>}
    {group&&!filters&&<button class="friend-clear" onClick={()=>setGroup("")}>{groups.find(([id])=>id===group)?.[1]} <Icon name="close"/></button>}
    <FriendsList key={`${tab}:${revision}`} userId={target} self={self} tab={tab} filter={filter.trim().replace(/^@/,"")} group={group} onCount={count}/>
   </section>
  </div>
  {self&&<aside class="friends-sidebar">
   <nav aria-label="Разделы друзей">
    {[["friends","Мои друзья"],["incoming","Заявки в друзья"],["outgoing","Исходящие заявки"]].map(([id,label])=>
     <button key={id} aria-pressed={id==="friends"?list:tab===id} onClick={()=>switchTo(id)}>{label}</button>)}
    <button onClick={findPeople}>Поиск друзей</button>
   </nav>
   <FriendSuggestions key={revision}/>
  </aside>}
 </section>;
}

function RequestPreview({userId,open,accepted}:{userId:number;open:()=>void;accepted:()=>void}){
 const [rows,setRows]=useState<UserCard[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 useEffect(()=>{
  const c=new AbortController();
  get<Page<UserCard>>("/friends/requests?direction=incoming&limit=2",c.signal)
    .then(r=>{if(!c.signal.aborted)setRows(r.items??[])})
    .catch(()=>{/* The full inbox still has retry and error handling. */});
  return ()=>c.abort();
 },[userId]);
 async function act(id:number,accept:boolean){
  if(busy)return;
  setBusy(true);setError(null);
  try{
   await post(`/users/${id}/friend`+(accept?"":"/reject"));
   setRows(old=>old.filter(r=>r.id!==id));
   if(accept){celebrate("friends");accepted();}
  }catch(e){setError(e)}finally{setBusy(false)}
 }
 if(!rows.length)return null;
 return <section class="friend-inbox">
  <h2>Заявки в друзья</h2>
  <ErrorLine error={error}/>
  {rows.map(u=><article key={u.id} class="friend-request">
   <a href={`/u/${u.username}`}><Avatar user={u} size={62}/><strong>{fullName(u)}</strong></a>
   <div><button class="primary" disabled={busy} onClick={()=>void act(u.id,true)}>Принять заявку</button>
   <button class="link" disabled={busy} onClick={()=>void act(u.id,false)}>Отклонить заявку</button></div>
  </article>)}
  <button class="all-requests" onClick={open}>Показать все заявки <Icon name="chevron"/></button>
 </section>;
}
function FriendsList({userId,self,tab,filter,group,onCount}:{userId:number;self:boolean;tab:string;filter:string;group:string;onCount:(name:string,n:number)=>void}){
 const [items,setItems]=useState<UserCard[]>([]),[next,setNext]=useState<number|null>(null),[loading,setLoading]=useState(true),[busy,setBusy]=useState<number|null>(null),[error,setError]=useState<unknown>(null);
 const alive=useRef(true),pending=useRef(false);
 const [online,setOnline]=useState<Set<number>|null>(null),[categories,setCategories]=useState<{id:number;categories:string[]}[]>([]);
 const isFriends=tab==="friends"||tab==="online";
 const endpoint=isFriends?`/users/${userId}/friends?`:`/friends/requests?direction=${tab}&`;
 async function load(after=0){if(pending.current)return;pending.current=true;setLoading(true);setError(null);try{let cursor=after;const all:UserCard[]=[],seen=new Set<number>();do{const data=await get<Page<UserCard>>(`${endpoint}limit=100&after=${cursor}`);if(!alive.current)return;all.push(...(data.items||[]));cursor=data.next_cursor??0;if(cursor&&seen.has(cursor))throw Error("Повтор страницы друзей. Повторите загрузку.");seen.add(cursor);if(all.length>10000)throw Error("Слишком большой список для этого экрана.")}while(cursor);setItems(all);setNext(null);if(self&&isFriends){const c=await get<{items:typeof categories}>("/friends/categories");if(alive.current)setCategories(c.items)}}catch(e){if(alive.current)setError(e)}finally{pending.current=false;if(alive.current)setLoading(false)}}
 useEffect(()=>{void load();return()=>{alive.current=false}},[]);
 useEffect(()=>{if(!loading)onCount(isFriends?"friends":tab,items.length)},[items,loading]);
 useEffect(()=>{if(!isFriends)return;let stop=false;setOnline(null);async function refresh(){if(document.hidden)return;try{const result=new Set<number>();for(let n=0;n<items.length;n+=100){const p=await post<{items:{user_id:number;online?:boolean}[]}>("/presence",{ids:items.slice(n,n+100).map(u=>u.id)});if(stop)return;p.items.filter(x=>x.online===true).forEach(x=>result.add(x.user_id))}if(!stop){setOnline(result);onCount("online",result.size)}}catch(e){if(!stop)setError(e)}}void refresh();const timer=setInterval(()=>void refresh(),30000);return()=>{stop=true;clearInterval(timer)}},[items]);
 async function act(id:number,action:string){if(busy!==null)return;if(action==="remove"&&!confirm("Удалить этого человека из друзей?"))return;setBusy(id);setError(null);try{if(action==="accept"){await post(`/users/${id}/friend`);celebrate("friends");}else if(action==="reject")await post(`/users/${id}/friend/reject`);else await del(`/users/${id}/friend`);if(alive.current)setItems(old=>old.filter(u=>u.id!==id))}catch(e){if(alive.current)setError(e)}finally{if(alive.current)setBusy(null)}}
 async function category(id:number,key:string,checked:boolean){if(busy!==null)return;setBusy(id);setError(null);const old=categories.find(x=>x.id===id)?.categories||[];try{const r=await put<{categories:string[]}>(`/friends/${id}/categories`,{categories:checked?[...old,key]:old.filter(x=>x!==key)});if(alive.current)setCategories(all=>[...all.filter(x=>x.id!==id),{id,categories:r.categories}])}catch(e){if(alive.current)setError(e)}finally{if(alive.current)setBusy(null)}}
 const visible=items.filter(u=>(tab!=="online"||online?.has(u.id))&&(!filter||`${fullName(u)} ${u.username}`.toLowerCase().includes(filter.toLowerCase()))&&(!group||categories.find(x=>x.id===u.id)?.categories.includes(group)));
 return <div><ErrorLine error={error}/>{!loading&&!items.length&&!error&&<Empty>{tab==="friends"?"Пока нет друзей. Найдите знакомых через поиск или загляните во входящие заявки.":"Здесь пока нет заявок."}</Empty>}
 {!loading&&items.length>0&&visible.length===0&&<Empty>{tab==="online"?online===null?"Проверяем статусы…":"Никто не показывает статус «Онлайн».":"В этом списке нет совпадений."}</Empty>}
 <div class="friends-rows">{visible.map(u=><article class="person-card" key={u.id}><a href={`/u/${u.username}`} class="person-identity"><span class="friend-avatar"><Avatar user={u} size={76}/>{online?.has(u.id)&&<span class="friend-online" aria-label="Онлайн"/>}</span><span><strong>{fullName(u)}</strong>{!/^id_[0-9a-f]{20,}$/i.test(u.username)&&<small title={"@"+u.username}>@{u.username}</small>}</span></a><div class={isFriends?"person-actions direct-actions":"person-actions"}>{isFriends?<><a class="ghost-link friend-message" href={`/im/u/${u.id}`} title="Написать сообщение" aria-label={`Написать сообщение · ${fullName(u)}`}><Icon name="message"/><span>Написать сообщение</span></a><button class="ghost friend-call" title="Позвонить" aria-label={`Позвонить · ${fullName(u)}`} onClick={()=>startCall(u)}><Icon name="phone"/><span>Позвонить</span></button></>:tab==="incoming"?<><button class="primary" disabled={busy!==null} onClick={()=>void act(u.id,"accept")}>Принять</button><button class="ghost" disabled={busy!==null} onClick={()=>void act(u.id,"reject")}>Отклонить</button></>:<button class="ghost" disabled={busy!==null} onClick={()=>void act(u.id,"cancel")}>Отменить заявку</button>}</div>{self&&isFriends&&<FriendMenu user={u} categories={categories.find(x=>x.id===u.id)?.categories||[]} busy={busy!==null} remove={()=>void act(u.id,"remove")} setCategory={(key,v)=>void category(u.id,key,v)}/>}</article>)}</div>
 {loading&&<Loading/>}{!loading&&(next!==null||error)&&<button class="ghost" onClick={()=>void load(next??0)}>{error?"Повторить":"Показать ещё"}</button>}</div>;
}
function FriendMenu({user,categories,busy,remove,setCategory}:{user:UserCard;categories:string[];busy:boolean;remove:()=>void;setCategory:(key:string,value:boolean)=>void}){
 const ref=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{const outside=(e:PointerEvent)=>{if(ref.current&&!ref.current.contains(e.target as Node))ref.current.open=false};const esc=(e:KeyboardEvent)=>{if(e.key==="Escape"&&ref.current?.open){ref.current.open=false;ref.current.querySelector('summary')?.focus()}};document.addEventListener('pointerdown',outside);document.addEventListener('keydown',esc);return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',esc)}},[]);
 return <details ref={ref} class="friend-menu"><summary aria-label={`Действия: ${fullName(user)}`}>⋯</summary><div><a href={`/friends?user=${user.id}`}>Посмотреть друзей</a><button class="friend-remove" disabled={busy} onClick={remove}>Удалить из друзей</button><details><summary>Настроить списки</summary><p class="muted">Метки видны только вам.</p>{groups.map(([key,label])=><label><input type="checkbox" disabled={busy} checked={categories.includes(key)} onChange={e=>setCategory(key,e.currentTarget.checked)}/>{label}</label>)}</details></div></details>;
}
function FriendSuggestions(){
 const [expanded,expand]=useState(false);
 const [items,setItems]=useState<(UserCard&{mutual_count:number})[]|null>(null),[error,setError]=useState<unknown>(null),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{let active=true;get<{items:NonNullable<typeof items>}>("/friends/suggestions").then(r=>{if(active)setItems(r.items)},e=>{if(active)setError(e)});return()=>{active=false}},[revision]);
 return <section><h2>Возможные друзья</h2><ErrorLine error={error}/>{error&&<button class="ghost" onClick={()=>{setError(null);setRevision(v=>v+1)}}>Повторить</button>}{items===null&&!error?<Loading/>:items?.length===0?<p class="muted">Пока нет рекомендаций по общим знакомствам. Найдите человека по имени.</p>:items?.slice(0,expanded?items.length:5).map(u=><article key={u.id}><a class="person-identity" href={`/u/${u.username}`}><Avatar user={u} size={44}/><span><strong>{fullName(u)}</strong><small>Общих друзей: {u.mutual_count}</small></span></a><button class="add-person" title="Добавить в друзья" aria-label={`Добавить в друзья · ${fullName(u)}`} disabled={busy} onClick={async()=>{if(busy)return;setBusy(true);setError(null);try{await post(`/users/${u.id}/friend`);celebrate("friends");setItems(old=>old?.filter(x=>x.id!==u.id)||[])}catch(e){setError(e)}finally{setBusy(false)}}}><Icon name="plus"/></button></article>)}
 {items&&items.length>5&&<button class="ghost all-suggestions" onClick={()=>expand(!expanded)}>{expanded?"Свернуть":"Показать всех"}</button>}</section>;
}

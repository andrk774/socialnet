import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { fullName, get, Page, UserCard } from "./api.js";
import { useLocale } from "./i18n.js";
import { Avatar } from "./ui.js";
import { Icon } from "./shellparts.js";

type Props={owner:number; call:(user:UserCard,video:boolean)=>void};

export function CallPicker({owner,call}:Props) {
  const en=useLocale()==="en";
  const root=useRef<HTMLDivElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const [open,setOpen]=useState(false);
  const [text,setText]=useState("");
  const [selected,select]=useState<UserCard|null>(null);
  const [friends,setFriends]=useState<UserCard[]>([]);
  const [results,setResults]=useState<UserCard[]>([]);
  const [loading,busy]=useState(false);
  const [searching,wait]=useState(false);
  const [failed,fail]=useState(false);
  const [searchFailed,failSearch]=useState(false);
  const [retry,reload]=useState(0);
  const query=text.trim().replace(/^@/,"").toLocaleLowerCase();
  const search=Array.from(query).length>=2;

  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    const {signal}=controller;
    const close=(e:Event)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};
    document.addEventListener("pointerdown",close);
    document.addEventListener("focusin",close);
    async function load() {
      const users=new Map<number,UserCard>();
      const seen=new Set<number>();
      let cursor=0;
      busy(true);fail(false);setFriends([]);
      try {
        do {
          const page:Page<UserCard>=await get(`/users/${owner}/friends?limit=100&after=${cursor}`,signal);
          if(signal.aborted)return;
          for(const u of page.items??[])if(u.id!==owner)users.set(u.id,u);
          setFriends([...users.values()]);
          cursor=page.next_cursor??0;
          if(cursor && seen.has(cursor))throw Error("Repeated cursor");
          seen.add(cursor);
        } while(cursor);
      } catch {if(!signal.aborted)fail(true);}
      finally {if(!signal.aborted)busy(false);}
    }
    void load();
    return ()=>{
      controller.abort();
      document.removeEventListener("pointerdown",close);
      document.removeEventListener("focusin",close);
    };
  },[open,owner,retry]);

  useEffect(()=>{
    setResults([]);failSearch(false);wait(search && open);
    if(!open||!search)return;
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try {
        const r=await get<Page<UserCard>>("/search?type=users&q="+encodeURIComponent(query),controller.signal);
        if(!controller.signal.aborted)setResults(r.items.filter(u=>u.id!==owner));
      } catch {if(!controller.signal.aborted)failSearch(true);}
      finally {if(!controller.signal.aborted)wait(false);}
    },300);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[open,owner,query,retry]);

  const matches=friends.filter(u=>!query || [fullName(u),u.username].some(s=>s.toLocaleLowerCase().includes(query)));
  const ids=new Set(matches.map(u=>u.id));
  const others=results.filter(u=>!ids.has(u.id));
  function choose(user:UserCard) {
    select(user);setText("");setOpen(false);
  }
  function row(user:UserCard,chosen=false) {
    const name=fullName(user);
    const audio=en?"Call":"Позвонить", video=en?"Video":"Видео";
    function dial(withVideo:boolean){choose(user);call(user,withVideo);}
    return <div key={user.id} class="call-history-row call-candidate" role="group" aria-label={name}>
      <button type="button" class="call-person" onClick={()=>{if(chosen)input.current?.focus();else choose(user);}}>
        <Avatar user={user} size={38}/><span><strong>{name}</strong><small>@{user.username}</small></span>
      </button>
      <button type="button" class="call-quick" aria-label={audio} title={audio+" · "+name} onClick={()=>dial(false)}><Icon name="phone"/></button>
      <button type="button" class="call-quick" aria-label={video} title={video+" · "+name} onClick={()=>dial(true)}>
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
          <rect x="2" y="5" width="14" height="14" rx="3"/><path d="m16 10 6-4v12l-6-4"/>
        </svg>
      </button>
    </div>;
  }
  function keydown(e:KeyboardEvent) {
    if(e.key==="Escape"&&open){e.preventDefault();input.current?.focus();setOpen(false);return;}
    if(!["ArrowDown","ArrowUp"].includes(e.key))return;
    e.preventDefault();
    if(!open){setOpen(true);return;}
    const rows=[...root.current!.querySelectorAll<HTMLButtonElement>(".call-results .call-person")];
    const n=rows.indexOf(document.activeElement as HTMLButtonElement);
    const index=e.key==="ArrowDown"?n+1:n<0?rows.length-1:n-1;
    (rows[index]??input.current)?.focus();
  }
  return <div ref={root} class="call-picker" onKeyDown={keydown}>
    <label for="call-query">{en?"Who would you like to call?":"Кому позвонить?"}</label>
    <div class="call-query" data-open={open}>
      <Icon name="search"/>
      <input id="call-query" type="search" autoComplete="off" maxLength={64} aria-label={en?"Find a person":"Поиск собеседника"}
        aria-controls={open?"call-results":undefined} value={text} placeholder={en?"Name or username":"Имя или логин"}
        onFocus={()=>setOpen(true)} onClick={()=>setOpen(true)} onInput={e=>{select(null);setText(e.currentTarget.value);setResults([]);setOpen(true);}}/>
      <button type="button" aria-expanded={open} aria-controls={open?"call-results":undefined}
        aria-label={en?"Friends list":"Список друзей"} onClick={()=>setOpen(!open)}><Icon name="chevron"/></button>
    </div>
    {open?<div id="call-results" class="call-results" role="region" aria-label={en?"People":"Собеседники"}>
      {matches.length>0&&<div class="call-caption">{en?"Friends":"Друзья"}</div>}
      {matches.map(u=>row(u))}
      {others.length>0&&<div class="call-caption">{en?"Other people":"Другие пользователи"}</div>}
      {others.map(u=>row(u))}
      {(failed||searchFailed)?<div class="call-hint" role="alert">{en?"Couldn’t load the list.":"Не удалось загрузить список."} <button type="button" class="link" onClick={()=>reload(n=>n+1)}>{en?"Try again":"Повторить"}</button></div>
        :loading||searching?<div class="call-hint" role="status">{en?"Searching…":"Поиск…"}</div>
        :!matches.length&&!others.length&&<div class="call-hint" role="status">{search?(en?"No matches":"Никого не нашли"):
          (en?"Type at least two characters to search all users.":"Введите от двух символов для поиска по всем пользователям.")}</div>}
    </div>:selected&&row(selected,true)}
  </div>;
}

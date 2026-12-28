import { AnimatedGift } from "./live-chat.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, Page, UserCard, Post, fullName } from "./api.js";
import { Avatar, useLoad, ErrorLine, Loading } from "./ui.js";
import { Composer, PostList } from "./posts.js";
import { Icon } from "./shellparts.js";
import { Gifts } from "./supportcoins.js";

interface Group { id:number; slug:string; name:string; description:string; avatar_url?:string }
interface GiftPreview {id:number; gift:{id:number; name:string}}
type Preview<T> = Page<T> & {total:number};

function FriendPreviews({id}:{id:number}) {
  type Summary=Preview<UserCard>&{online:UserCard[];online_total:number};
  const friends=useLoad(()=>get<Summary>(`/users/${id}/friends?preview=1`),[id]);
  const refresh=useRef(friends.reload);
  refresh.current=friends.reload;
  useEffect(()=>{
    const update=()=>{if(!document.hidden)refresh.current()};
    const timer=setInterval(update,60000);
    document.addEventListener("visibilitychange",update);
    return ()=>{clearInterval(timer);document.removeEventListener("visibilitychange",update)};
  },[id]);

  function group(label:string, people:UserCard[], total:number, active:boolean){
    return <section>
      <a class="profile-side-title" href={active?"/friends?tab=online":"/friends"}>{label}<span>{total}</span></a>
      {people.length?<div class="profile-faces">{people.slice(0,4).map(user=>
        <a key={user.id} href={`/u/${user.username}`} title={fullName(user)}>
          <span class="profile-face"><Avatar user={user} size={60}/>
            {active&&<i aria-label="Онлайн"/>}</span>
          <span>{user.first_name||user.username}</span>
        </a>)}</div>:<a class="profile-side-empty" href="/search?type=users">Найти друзей</a>}
    </section>;
  }
  return <div class="profile-side-panel">
    <ErrorLine error={friends.error}/>
    {friends.error?<button class="link" onClick={friends.reload}>Повторить</button>:!friends.data?<Loading/>:<>
      {!!friends.data.online_total&&group("Друзья онлайн",friends.data.online,friends.data.online_total,true)}
      {group("Друзья",friends.data.items,friends.data.total,false)}
    </>}
  </div>;
}

function GiftBox({gift}:{gift:GiftPreview["gift"]}) {
  if(window.MangoLive)return <AnimatedGift name={gift.name} size={68}/>;
  const colors=[["#d5325c","#ffafc4"],["#a84fb4","#ffba4a"],["#ed7047","#f5cf68"],["#337ac6","#5cb9e3"],["#f4a21c","#f96255"]];
  const [box,lid]=colors[(gift.id-1)%colors.length]||colors[0];
  return <svg role="img" aria-label={gift.name} viewBox="0 0 80 80">
    <title>{gift.name}</title>
    <ellipse cx="40" cy="70" rx="29" ry="5" fill="#1d3557" opacity=".09"/>
    <path d="M13 32 40 39 67 32V61L40 70 13 61Z" fill={box}/>
    <path d="M40 39 67 32V61L40 70Z" fill="#1d3557" opacity=".2"/>
    <path d="M9 23 40 16 71 23V34L40 43 9 34Z" fill={lid}/>
    <path d="M9 23 40 31 71 23V34L40 43 9 34Z" fill={box}/>
    <path d="M40 31 71 23V34L40 43Z" fill="#1d3557" opacity=".14"/>
    <path d="m21 26 29-8 8 2-30 8v38l-7-2z M58 26 30 18 22 20 51 28V66L58 64Z" fill="#ffdf7e"/>
    <path d="M40 22C7 24 21-8 40 22 62-7 74 23 40 22Z" fill="none" stroke="#f7a91e" strokeWidth="6" strokeLinejoin="round"/>
    <circle cx="40" cy="21" r="5" fill="#ffe692"/>
  </svg>;
}

function ProfileGifts({id}:{id:number}) {
  const list=useLoad(()=>get<Preview<GiftPreview>>(`/users/${id}/gifts?limit=3&with_total=1`),[id]);
  const modal=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(false);
  return <section class="profile-side-panel">
    <button type="button" class="profile-gift-button" aria-haspopup="dialog" onClick={()=>{setOpen(true);modal.current?.showModal()}}>
      <span class="profile-side-title">Подарки<span>{list.data?.total}</span></span>
      {!!list.data?.items.length&&<span class="profile-gift-row">{list.data.items.map(item=>
        <GiftBox key={item.id} gift={item.gift}/>)}</span>}
      {list.data?.total===0&&<span class="profile-side-empty">Здесь появятся ваши подарки</span>}
    </button>
    <ErrorLine error={list.error}/>
    <dialog ref={modal} class="music-dialog profile-gifts-dialog" aria-label="Мои подарки" onClose={()=>setOpen(false)}>
      <button class="music-dialog-close" type="button" aria-label="Закрыть" onClick={()=>modal.current?.close()}>×</button>
      <h2>Мои подарки</h2>
      {open&&<Gifts recipient={id}/>}
    </dialog>
  </section>;
}

function Subscriptions(){
  const groups=useLoad(()=>get<Preview<Group>>("/communities?limit=5&with_total=1"),[]);
  return <section class="profile-side-panel">
    <a class="profile-side-title" href="/communities">Подписки<span>{groups.data?.total}</span></a>
    <ErrorLine error={groups.error}/>
    {groups.data?.items.map(group=>
      <a key={group.id} class="profile-subscription" href={`/c/${group.slug}`}>
        {group.avatar_url?<img alt="" loading="lazy" src={group.avatar_url}/>:<span class="profile-group-letter">{group.name.slice(0,1)}</span>}
        <span><strong title={group.name}>{group.name}</strong>
          {group.description&&<small title={group.description}>{group.description}</small>}</span>
      </a>)}
    {groups.data?.total===0&&<a href="/communities" class="profile-side-empty">Найти сообщества</a>}
  </section>;
}

export function ProfileSidebar({id}:{id:number}) {
  const [open,setOpen]=useState(false);
  return <aside class="profile-sidebar" aria-label="Связи и подписки">
    <button type="button" class="profile-sidebar-toggle" aria-expanded={open} aria-controls="profile-side-links"
      onClick={()=>setOpen(!open)}>Друзья, подарки и подписки<Icon name="chevron"/></button>
    <div id="profile-side-links" class={open?"profile-side-links expanded":"profile-side-links"}>
      <a href="/music?section=year" class="profile-year-link">
        <svg width="26" height="26" viewBox="0 0 28 28" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <path d="m16 5 3 8 7 3-7 3-3 7-3-7-7-3 7-3Z"/><path fill="currentColor" stroke="none" d="m5 0 1.8 4L11 6 7 7.5 5 12 3.5 8 0 6l3.5-2Z"/>
        </svg>Мой год в музыке<Icon name="chevron"/>
      </a>
      <FriendPreviews id={id}/>
      <ProfileGifts id={id}/>
      <Subscriptions/>
      <a class="profile-digital" href={`/digital?author=${id}`}>Мои товары и платные подписки</a>
    </div>
  </aside>;
}

export function ProfileWall({id}:{id:number}){
  const [editor,edit]=useState(false),[mounted,mount]=useState(false),[mine,filter]=useState(false);
  const [searching,showSearch]=useState(false),[input,type]=useState(""),[query,find]=useState("");
  const append=useRef<((post:Post)=>void)|undefined>(undefined);
  const params=new URLSearchParams();
  if(mine)params.set("authored","1");
  if(query)params.set("q",query);
  const path=`/users/${id}/posts`+(params.size?"?"+params:"");
  useEffect(()=>{
    const timer=setTimeout(()=>find(input.trim()),250);
    return ()=>clearTimeout(timer);
  },[input]);
  useEffect(()=>{if(editor)document.getElementById("composer-text")?.focus()},[editor]);
  function dismiss(){type("");find("");showSearch(false)}
  return <section class="profile-wall">
    <div class="profile-create">
      <button type="button" class="profile-new-post" aria-expanded={editor} onClick={()=>{mount(true);edit(!editor)}}>
        <Icon name={editor?"close":"plus"}/>{editor?"Свернуть редактор":"Создать пост"}
      </button>
      <a href="/videos?tab=mine&create=clip" title="Создать клип" aria-label="Создать клип"><Icon name="clips"/></a>
      <a href="/articles/new" title="Написать статью" aria-label="Написать статью"><Icon name="file"/></a>
    </div>
    {mounted&&<div hidden={!editor}><Composer onPosted={p=>{append.current?.(p);dismiss();edit(false)}}/></div>}
    <div class="profile-wall-tools">
      <button class="profile-wall-tab" aria-pressed={!mine} onClick={()=>filter(false)}>Главная</button>
      <button class="profile-wall-tab" aria-pressed={mine} onClick={()=>filter(true)}>Мои посты</button>
      <button class="profile-wall-search" aria-label="Поиск по записям" aria-expanded={searching}
        onClick={()=>searching?dismiss():showSearch(true)}><Icon name="search"/></button>
      {searching&&<input autoFocus type="search" maxLength={100} aria-label="Найти запись" placeholder="Поиск по записям" value={input}
        onInput={e=>type(e.currentTarget.value)} onKeyDown={e=>{if(e.key==="Escape")dismiss()}}/>}
    </div>
    <PostList profileWall key={path} path={path} appendRef={append} empty={query?"Записи не найдены":"Здесь появятся ваши записи."}/>
  </section>;
}

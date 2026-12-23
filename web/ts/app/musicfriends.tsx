import { h, Fragment, ComponentChildren } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, Page, UserCard, fullName } from "./api.js";
import { Avatar, Empty, ErrorLine, Loading, useLoad } from "./ui.js";
import type { Track } from "./music.js";

import {compatibility} from "./musicrecommendations.js";

function FriendCard({user,open}:{user:UserCard;open:()=>void}) {
  const music=useLoad(()=>get<Page<Track>&{total:number}>(`/users/${user.id}/music?limit=1`),[user.id]);
  return <button class="music-friend" onClick={open}><Avatar user={user} size={64}/><span><strong>{fullName(user)}</strong><small>{music.error ? "Музыка недоступна" : music.data ? `Треков: ${music.data.total}` : "Загрузка…"}</small></span></button>;
}
function FriendTracks({user,rows,mine}:{mine:Track[];user:UserCard;rows:(tracks:Track[])=>ComponentChildren}) {
  const [before,setBefore]=useState<number|null>(null);
  const tracks=useLoad(()=>get<Page<Track>>(`/users/${user.id}/music?limit=50${before?`&before=${before}`:""}`),[user.id,before]);
  const match=!before&&tracks.data?compatibility(mine.slice(0,50),tracks.data.items):null;
  return <><h2>Музыка: {fullName(user)}</h2><ErrorLine error={tracks.error}/>
    {match&&!tracks.error&&<aside><strong>Музыкальная совместимость · {match.percent}%</strong>
      <p class="muted">Доля общих исполнителей среди всех исполнителей в последних 50 доступных треках каждого из вас.</p>
      {match.common.length>0&&<p>Вам обоим нравятся · {match.common.slice(0,8).join(", ")}</p>}
    </aside>}{!tracks.data&&!tracks.error?<Loading/>:tracks.data?.items.length?rows(tracks.data.items):!tracks.error&&<Empty>Пока нет доступных треков.</Empty>}
    <div class="music-friend-pages">{before&&<button class="ghost" onClick={()=>setBefore(null)}>В начало</button>}{tracks.data?.next_cursor!=null&&<button class="ghost" onClick={()=>setBefore(tracks.data!.next_cursor)}>Следующие треки</button>}</div></>;
}
export function MusicFriends({userId,rows,mine}:{mine:Track[];userId:number;rows:(tracks:Track[])=>ComponentChildren}) {
  const [expanded,setExpanded]=useState(false),[selected,setSelected]=useState<UserCard|null>(null);
  const [query,setQuery]=useState("");
  const friends=useLoad(async()=>{
    const items:UserCard[]=[];let after:number|null=null;
    do {const page:Page<UserCard>=await get(`/users/${userId}/friends?limit=50${after?`&after=${after}`:""}`);items.push(...page.items);after=page.next_cursor;}while(after!==null);
    return items;
  },[userId]);
  const [limit,setLimit]=useState(24);
  const filtered=(friends.data??[]).filter(u=>`${fullName(u)} ${u.username}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  return <div class="music-panel music-friends"><div class="music-section-head"><h2>Музыка друзей</h2><button class="link" onClick={()=>{setExpanded(!expanded);setSelected(null);setQuery("");}}>{expanded?"Свернуть":"Показать всех ›"}</button></div>
    <ErrorLine error={friends.error}/>{!friends.data&&!friends.error&&<Loading/>}
    {selected?<><button class="link" onClick={()=>setSelected(null)}>‹ Все друзья</button><FriendTracks mine={mine} key={selected.id} user={selected} rows={rows}/></>:<>
      {expanded&&<input type="search" placeholder="Поиск друзей" aria-label="Поиск друзей по имени" value={query} onInput={e=>{setQuery(e.currentTarget.value);setLimit(24);}}/>}
      <div class={expanded?"music-friends-grid":"music-friends-strip"}>{filtered.slice(0,expanded?limit:4).map(user=><FriendCard key={user.id} user={user} open={()=>{setSelected(user);setExpanded(true);}}/>)}</div>
      {friends.data&&!filtered.length&&<Empty>{query?"Друзья не найдены.":"Здесь появится музыка ваших друзей."}</Empty>}
      {expanded&&filtered.length>limit&&<button class="ghost" onClick={()=>setLimit(limit+24)}>Показать ещё</button>}
    </>}
  </div>;
}

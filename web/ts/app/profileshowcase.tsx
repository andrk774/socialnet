import { GuestPosts } from "./readersafety.js";
import {h, Fragment} from "../vendor/preact/index.js";
import {useEffect, useRef, useState} from "../vendor/preact/hooks.js";
import {del, fetchBlob, fullName, get, Page, put, saveFile, UserCard} from "./api.js";
import {Avatar, ErrorLine, Loading, useLoad} from "./ui.js";
import {usePlayback, togglePlayback} from "./playback.js";
import type {Track} from "./music.js";
import {ProfileCover,ProfileMotion} from "./profilecover.js";

const themes:Record<string,string>={default:"Стандартная",sea:"Море",plum:"Слива",sunset:"Закат",forest:"Лес"};
const blocks:Record<string,string>={about:"О себе",badges:"Достижения",interests:"Общие интересы",media:"Мои материалы (только я)",reviews:"Отзывы"};
const badges:Record<string,string>={portrait:"Есть аватар",first:"Первая открытая запись",author:"10 открытых записей",columnist:"100 открытых записей"};
const sectionNames:Record<string,string>={profile:"Профиль",contacts:"Контакты",interests:"Интересы",education:"Образование",career:"Карьера",military:"Военная служба",beliefs:"Жизненная позиция",relatives:"Родственники"};
interface Settings {theme:string;blocks:string[];cover_video:string;avatar_video:string;track:string;revision:number}
interface Preview extends UserCard {closed:boolean;status_text?:string;about?:string;city?:string;presence:{online?:boolean};relationship:{can_write:boolean}}
export interface Showcase {settings:Settings;cover_url?:string;avatar_url?:string;music?:Track;years:number;badges?:string[];common?:string[];preview?:Preview;sections?:string[]}
interface ShortVideo {id:string;title:string;duration_sec:number;audience:string;mp4_url?:string;status:string}
export function MusicStatus({track}:{track:Track}){
 const playback=usePlayback(),playing=playback?.id===track.id&&!playback.paused;
 return <button class="showcase-song" onClick={()=>togglePlayback([track],0)} aria-pressed={playing} title={playing?"Пауза":"Воспроизвести статус"}>{playing?"Ⅱ":"♫"} {track.artist} · {track.title}</button>;
}
export function ProfileBadges({view}:{view:Showcase}){
 const n=view.years;
 const year=n%10===1&&n%100!==11?"год":n%10>=2&&n%10<=4&&(n%100<12||n%100>14)?"года":"лет";
 return <section class="showcase-badges" aria-label="Достижения"><strong>Достижения</strong><span>{n?n+" "+year+" в SocialNet":"Первый год в SocialNet"}</span>
 {view.badges?.map(key=><span key={key}>{badges[key]}</span>)}</section>;
}

function Editor({id,plus,view,onSave}:{id:number;plus:boolean;view:Showcase;onSave:()=>void}){
 const [draft,change]=useState(view.settings),[error,fail]=useState<unknown>(null),[busy,wait]=useState(false);
 const library=useLoad(()=>Promise.all([get<{items:ShortVideo[]}>(`/users/${id}/videos`),get<{items:Track[]}>("/music/catalog")]),[id]);
 const videos=library.data?.[0].items.filter(v=>v.status==="ready"&&v.mp4_url&&v.duration_sec>0&&v.duration_sec<=60&&v.audience==="everyone")??[];
 const tracks=library.data?.[1].items??[];
 function move(i:number,direction:number){
  const blocks=[...draft.blocks];blocks.splice(i+direction,0,...blocks.splice(i,1));change({...draft,blocks});
 }
 async function save(){
  if(busy)return;wait(true);fail(null);
  try{await put("/users/me/showcase",draft);onSave()}catch(e){fail(e)}finally{wait(false)}
 }
 return <form onSubmit={e=>{e.preventDefault();void save()}}><fieldset disabled={busy}>
 <label>Цвет страницы<select value={draft.theme} onChange={e=>change({...draft,theme:e.currentTarget.value})}>{Object.entries(themes).map(([k,name])=><option value={k}>{name}</option>)}</select></label>
 <div class="showcase-swatch" data-showcase={draft.theme}/>
 <h3>Блоки и порядок на странице</h3>
 {[...draft.blocks,...Object.keys(blocks).filter(b=>!draft.blocks.includes(b))].map((b,i)=>{
  const active=draft.blocks.includes(b);
  return <div key={b} class="showcase-block"><label><input type="checkbox" checked={active} onChange={()=>change({...draft,blocks:active?draft.blocks.filter(k=>k!==b):[...draft.blocks,b]})}/> {blocks[b]}</label>
  {active&&<><button type="button" disabled={!i} aria-label={"Выше · "+blocks[b]} onClick={()=>move(i,-1)}>↑</button><button type="button" disabled={i===draft.blocks.length-1} aria-label={"Ниже · "+blocks[b]} onClick={()=>move(i,1)}>↓</button></>}</div>
 })}
 <p class="muted">Скрытие блоков меняет только оформление. <a href="/edit?section=interests">Настроить доступ к разделам</a></p>
 <h3>Медиа профиля</h3>
 <p class="muted">Подойдут ваши открытые ролики до минуты вне историй. Выбор из последних 50 видео. <a href="/videos?tab=mine">Видеотека</a></p>
 {(["cover_video","avatar_video"] as const).map(key=><label>{key==="cover_video"?"Видеообложка":"Анимированный аватар · Плюс"}
 <select value={draft[key]} disabled={key==="avatar_video"&&!plus} onChange={e=>change({...draft,[key]:e.currentTarget.value})}>
 <option value="">Оставить фото</option>{draft[key]&&!videos.some(x=>x.id===draft[key])&&<option value={draft[key]}>Текущее видео</option>}
 {videos.map(v=><option value={v.id}>{v.title} · {v.duration_sec} с</option>)}</select></label>)}
 <label>Музыкальный статус<select value={draft.track} onChange={e=>change({...draft,track:e.currentTarget.value})}><option value="">Без трека</option>
 {view.music&&!tracks.some(t=>t.id===view.music?.id)&&<option value={view.music.id}>{view.music.title}</option>}
 {tracks.map(t=><option value={t.id}>{t.artist} · {t.title}</option>)}</select></label>
 <ErrorLine error={library.error||error}/><button class="primary" disabled={busy}>Сохранить оформление</button>
 </fieldset></form>
}

function PreviewCard({id,mode}:{id:number;mode:string}){
 const info=useLoad(()=>get<Showcase>(`/users/${id}/showcase?preview=${mode}`),[id,mode]);
 const view=info.data,u=view?.preview;
 if(info.error)return <ErrorLine error={info.error}/>;
 if(!view||!u)return <Loading/>;
 return <div data-showcase={view.settings.theme} class="showcase-preview">
 {!u.closed&&<ProfileCover self={false} id={id} video={view.cover_url}/>}
 <div class="showcase-face"><Avatar user={u} size={96}/>{view.avatar_url&&<ProfileMotion portrait url={view.avatar_url}/>}</div>
 <h3>{fullName(u)}</h3><span>@{u.username}{u.presence?.online?" · в сети":""}</span>
 {u.closed?<p>Профиль закрыт</p>:<>
 {u.status_text&&<p>{u.status_text}</p>}{u.city&&<p>{u.city}</p>}{view.music&&<MusicStatus track={view.music}/>}
 {view.settings.blocks.map(k=>k==="about"&&u.about?<p>{u.about}</p>:k==="badges"?<ProfileBadges view={view}/>:null)}
 <strong>Доступны разделы</strong><p>{view.sections?.map(k=>sectionNames[k]).join(" · ")||"Нет открытых разделов"}</p></>}
 <p>{u.relationship.can_write?"Можно написать сообщение":"Сообщения недоступны"}</p>
 {!u.closed && mode==="guest" && <GuestPosts key={id} owner={id}/>}
 <small>Предпросмотр шапки страницы. Для каждой записи действуют её собственные настройки видимости.</small>
 </div>;
}

function ProfileQR(){
 const qr=useLoad(()=>fetchBlob("/api/v1/users/me/profile-qr.svg").then(b=>b.text()),[]);
 const [error,fail]=useState<unknown>(null);
 return <div class="showcase-qr">{qr.data&&<><img width="220" height="220" src={"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(qr.data)} alt="QR-код моей страницы"/><button onClick={()=>saveFile("/api/v1/users/me/profile-qr.svg","socialnet-profile.svg").catch(fail)}>Скачать SVG</button></>}<p>Код ведёт на страницу профиля. Настройки приватности сохраняются.</p><ErrorLine error={error||qr.error}/></div>;
}

interface Memory {id:number;created_at:string;text:string;photo?:string;video?:string;poster?:string}
function Archive({kind,day}:{kind:string;day:string}){
 const [before,setBefore]=useState<number[]>([]),[error,fail]=useState<unknown>(null);
 const cursor=before.at(-1);
 const page=useLoad(async()=>({cursor,result:await get<Page<Memory>>(`/users/me/memories?kind=${kind}&limit=8&day=${day}${cursor?"&before="+cursor:""}`)}),[cursor,day,kind]);
 const data={data:page.data?.cursor===cursor?page.data?.result:undefined,error:page.error,reload:page.reload};
 if(!data.data&&!data.error)return <Loading/>;
 const next=data.data?.next_cursor;
 return <div><ErrorLine error={error||data.error}/>
 {data.data?.items.length===0&&<p class="empty">За этот период нет воспоминаний.</p>}
 {data.data?.items.map(m=><article key={m.id} class="showcase-memory"><time>{new Date(m.created_at).toLocaleDateString("ru",{dateStyle:"long",timeZone:"UTC"})}</time>
 {m.photo&&<img loading="lazy" alt="Фото из архива" src={m.photo}/>}
 {m.video&&<video controls preload="none" playsInline src={m.video} poster={m.poster}/>}
 {m.text&&<p>{m.text}</p>}{kind==="posts"?<a href={"/p/"+m.id}>Открыть запись</a>:<button class="ghost" onClick={()=>{if(confirm("Удалить историю из архива навсегда?"))void del("/stories/"+m.id).then(data.reload,fail)}}>Удалить историю</button>}</article>)}
 <div class="row">{!!cursor&&<button onClick={()=>setBefore(before.slice(0,-1))}>Новее</button>}{next&&<button onClick={()=>setBefore([...before,next])}>Старше</button>}</div></div>;
}
function Memories(){
 const [kind,choose]=useState("posts"),[day,date]=useState(new Date().toISOString().slice(0,10));
 return <div><p>Личный архив. Выберите день, чтобы увидеть события в этот день за прошлые годы по UTC.</p>
 <div class="row"><select aria-label="Вид воспоминаний" value={kind} onChange={e=>{choose(e.currentTarget.value);date("")}}><option value="posts">Мои записи</option><option value="stories">Архив историй</option></select>
 <input aria-label="День воспоминаний" type="date" value={day} onChange={e=>date(e.currentTarget.value)}/>
 <button onClick={()=>date("")}>Все даты</button></div>
 <Archive key={day+kind} kind={kind} day={day.slice(5)}/></div>;
}

const panels:Record<string,string>={design:"Оформление",preview:"Как видят другие",memories:"Машина времени",qr:"QR-код"};
export function ShowcaseActions({id,plus,view,reload}:{id:number;plus:boolean;view:Showcase;reload:()=>void}){
 const [panel,set]=useState(""),[mode,choose]=useState("guest");
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(panel)dialog.current?.showModal()},[panel]);
 return <div class="showcase-actions">{Object.entries(panels).map(([key,title])=><button class="ghost" onClick={()=>set(key)}>{title}</button>)}
 {panel&&<dialog class="showcase-dialog" aria-label={panels[panel]} ref={dialog} onClose={()=>set("")}>
 <header><h2>{panels[panel]}</h2><button aria-label="Закрыть" onClick={()=>dialog.current?.close()}>×</button></header>
 {panel==="design"?<Editor id={id} plus={plus} view={view} onSave={()=>{reload();dialog.current?.close()}}/>:panel==="memories"?<Memories/>:panel==="qr"?<ProfileQR/>:<>
 <label>Посмотреть как<select value={mode} onChange={e=>choose(e.currentTarget.value)}><option value="guest">Пользователь вне друзей</option><option value="friend">Друг</option></select></label>
 <PreviewCard key={mode} id={id} mode={mode}/></>}</dialog>}</div>;
}

import {MusicPrompt} from "./musicprompt.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "../vendor/preact/hooks.js";
import { get,put } from "./api.js";
import { useLoad, Loading, ErrorLine, Empty } from "./ui.js";
import type { Track } from "./music.js";
import { recommend, moods, Wave, weeklyPlaylist } from "./musicrecommendations.js";

type Selection = {title:string;items:Track[]};

function SelectionDialog({selection,play,rows,onClose}:{selection:Selection;play:(tracks:Track[])=>void;rows:(tracks:Track[])=>h.JSX.Element;onClose:()=>void}) {
 const dialog=useRef<HTMLDialogElement>(null);
 const backdropPressed=useRef(false);
 useLayoutEffect(()=>{
  const element=dialog.current;
  if(!element)return;
  const previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const previousOverflow=document.body.style.overflow;
  element.showModal();
  document.body.style.overflow="hidden";
  element.querySelector<HTMLButtonElement>(".music-selection-close")?.focus({preventScroll:true});
  return ()=>{
   element.close();
   document.body.style.overflow=previousOverflow;
   if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});
  };
 },[]);
 const outside=(event:MouseEvent|PointerEvent)=>{
  const element=dialog.current;
  if(!element||event.target!==element)return false;
  const bounds=element.getBoundingClientRect();
  return event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom;
 };
 return <dialog ref={dialog} class="music-selection" aria-labelledby="music-selection-title" onClose={onClose}
  onPointerDown={event=>{backdropPressed.current=outside(event);}}
  onClick={event=>{if(backdropPressed.current&&outside(event))dialog.current?.close();backdropPressed.current=false;}}>
  <div class="music-selection-header">
   <header class="music-selection-heading">
    <span class="music-selection-cover" aria-hidden="true">{selection.items[0]?.cover_url?<img src={selection.items[0].cover_url} alt=""/>:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 17V5l11-2v12M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2"/><ellipse cx="17" cy="16" rx="3" ry="2"/></svg>}</span>
    <div class="music-selection-title"><small>ПОДБОРКА</small><h2 id="music-selection-title">{selection.title}</h2><span>Треков: {selection.items.length}</span></div>
    <button class="music-selection-close" type="button" aria-label="Закрыть подборку" title="Закрыть подборку" onClick={()=>dialog.current?.close()}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
   </header>
   <button class="music-selection-play" type="button" disabled={!selection.items.length} onClick={()=>play(selection.items)}><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>Слушать всё</button>
  </div>
  <div class="music-selection-body">{rows(selection.items)}</div>
 </dialog>;
}

interface YearSummary {
 year:number;days:number;tracks:number;
 top_tracks:{id:string;artist:string;title:string;days:number}[];
 top_artists:{artist:string;days:number}[];
}
export function YearInMusic(){
 const now=new Date().getUTCFullYear();
 const [year,select]=useState(now);
 const summary=useLoad(()=>get<YearSummary>("/music/year?year="+year),[year]);
 const data=summary.data?.year===year?summary.data:null;
 return <section class="music-panel">
   <div class="network-line"><h2>Мой год в музыке</h2>
    <select aria-label="Год прослушивания" style="width:auto" value={year} onChange={e=>select(Number(e.currentTarget.value))}>
     {Array.from({length:now-1999},(_,i)=><option key={now-i} value={now-i}>{now-i}</option>)}
    </select>
   </div>
   <ErrorLine error={summary.error}/>
   {!data&&!summary.error&&<Loading/>}
   {data&&(data.days>0?<div>
    <p>Дней с музыкой — <strong>{data.days}</strong>. Разных треков — <strong>{data.tracks}</strong>.</p>
    <p class="muted">Каждый трек учитывается один раз за день по UTC. Рейтинг строится по числу дней прослушивания.</p>
    <h3>Ваши достижения</h3>
    {[
      {title:"Первая запись",value:data.tracks,target:1},
      {title:"Неделя с музыкой",value:data.days,target:7},
      {title:"Месяц с музыкой",value:data.days,target:30},
      {title:"Сотня разных треков",value:data.tracks,target:100},
    ].map(b=><p key={b.title}>{b.value>=b.target?"✓ ":""}{b.title} · {Math.min(b.value,b.target)}/{b.target}</p>)}
    <h3>Чаще всего слушали</h3>
    <ol>{data.top_tracks.map(t=><li key={t.id}><a href={"/music?track="+encodeURIComponent(t.id)}>{t.title} · {t.artist}</a> <small>({t.days} дн.)</small></li>)}</ol>
    {data.top_artists.length>0&&<div><h3>Исполнители</h3><ol>{data.top_artists.map(a=><li key={a.artist}>{a.artist} · {a.days} дн.</li>)}</ol></div>}
   </div>:<p class="muted">За этот год пока нет прослушиваний.</p>)}
 </section>
}
interface Concert {date:string;place:string;venue:string;artist:string;ticket_url?:string}
function Concerts(){
 const concerts=useLoad(()=>get<{items:Concert[]}>("/music/concerts"),[]);
 const now=new Date();
 const today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
 const items=concerts.data?.items.filter(c=>new Date(c.date+"T00:00:00")>=today);
 return <section class="music-panel">
  <h2>Моя афиша</h2>
  <p class="muted">Концерты исполнителей из ваших подписок и музыки. Даты и ссылки добавляют загрузившие треки пользователи.</p>
  <ErrorLine error={concerts.error}/>
  {!items&&!concerts.error&&<Loading/>}
  {items&&!items.length&&<Empty>Ближайших концертов пока нет.</Empty>}
  {items?.map(c=><article key={JSON.stringify(c)}>
   <strong>{c.artist}</strong> · <time dateTime={c.date}>{new Date(c.date+"T00:00:00").toLocaleDateString()}</time>
   <p>{c.place} · {c.venue} {c.ticket_url?.startsWith("https://")&&<a href={c.ticket_url} rel="noopener noreferrer" target="_blank">Билеты ↗ {new URL(c.ticket_url).hostname}</a>}</p>
  </article>)}
 </section>;
}
const genres=["Поп","Рок","Инди","Хип-хоп","Электроника","Джаз","Метал","Фолк","Другое"];
export function MusicDiscovery({userId,mine,recent,tab,play,rows,startWave,waving,current,onHidden}:{current?:Track;onHidden:(id:string,hidden:boolean)=>void;startWave:(w:Wave|null)=>void;waving:boolean;userId:number;mine:Track[];recent:Track[];tab:string;play:(tracks:Track[])=>void;rows:(tracks:Track[])=>h.JSX.Element}) {
 useEffect(()=>{if(!document.getElementById("music-discovery-styles")){const link=document.createElement("link");link.id="music-discovery-styles";link.rel="stylesheet";link.href="/static/music-discovery.css";document.head.append(link)}},[]);
 const catalog=useLoad(()=>get<{items:Track[]}>("/music/catalog"),[userId]);
 const [selection,setSelection]=useState<Selection|null>(null);
 const prefs=useLoad(()=>get<{genres:Record<string,string>;hidden:string[];recent:Track[];subscriptions:string[]}>("/music/preferences"),[userId]);
 const [prefError,setPrefError]=useState<unknown>(null),[prefBusy,setPrefBusy]=useState(false);
 const tags=prefs.data?.genres??{};
 const latestHidden=useRef(onHidden);latestHidden.current=onHidden;
 const mounted=useRef(true);
 useEffect(()=>()=>{mounted.current=false},[]);
 async function preference(id:string,change:{genre?:string;hidden?:boolean}){if(prefBusy)return;setPrefBusy(true);setPrefError(null);try{await put(`/music/preferences/${id}`,change);if(mounted.current&&change.hidden!==undefined)latestHidden.current(id,change.hidden);prefs.reload()}catch(e){setPrefError(e)}finally{setPrefBusy(false)}}
 const items=catalog.data?.items??[];
 const [mode,setMode]=useState<Wave["mode"]>("balanced");
 const day=new Date().toLocaleDateString("en-CA");
 const history=[...new Map([...recent,...(prefs.data?.recent??[])].map(t=>[t.id,t])).values()];
 const visible=useMemo(()=>{
  if(!prefs.data)return [];
  const hidden=new Set(prefs.data.hidden);
  return items.filter(t=>!hidden.has(t.id));
 },[catalog.data,prefs.data]);
 const rec=useMemo(()=>recommend(visible,mine,history,`${userId}:${day}`,prefs.data),
  [visible,mine,recent,prefs.data,userId,day]);
 const week=Math.floor((Date.now()/86400000+3)/7);
 const weekly=useMemo(()=>prefs.data?weeklyPlaylist(visible,mine,history,prefs.data,userId+":"+week):[],[visible,mine,recent,prefs.data,userId,week]);
 const updates=items.filter(t=>prefs.data?.subscriptions.includes(t.artist.trim().toLowerCase()));
 const availableArtists=new Set(visible.map(t=>t.artist).filter(Boolean));
 const artists=[...new Set([...recent,...mine,...visible].map(t=>t.artist).filter(a=>availableArtists.has(a)))].slice(0,12);
 const open=(title:string,list:Track[])=>setSelection({title,items:list});
 const card=(title:string,list:Track[],subtitle:string)=><button class="discovery-card" type="button" aria-haspopup="dialog" disabled={!list.length} onClick={()=>open(title,list)}><strong>{title}</strong><span>{subtitle}</span><small>{list.length} треков · Открыть</small></button>;
 return <div class="music-discovery"><ErrorLine error={catalog.error||prefs.error||prefError}/>{!catalog.data&&!catalog.error&&<Loading/>}
 {(tab==="browse"||tab==="radio")&&<section class="music-panel">
   <h2>Моя волна</h2>
   <p>Бесконечная очередь из каталога. Новые треки подбираются по вашей музыке, истории, жанрам и подпискам.</p>
   <div style="display:flex;flex-wrap:wrap;gap:8px">
    <select aria-label="Настроение волны" style="width:auto" value={mode} onChange={e=>setMode(e.currentTarget.value as Wave["mode"])}>
     <option value="balanced">Всё вместе</option><option value="discover">Больше открытий</option><option value="familiar">Больше знакомого</option>
    </select>
    <button class="primary" disabled={visible.length<2||!prefs.data} onClick={()=>startWave({catalog:items,history:history,genres:tags,subscriptions:prefs.data!.subscriptions,hidden:prefs.data!.hidden,mode,seed:userId+":"+Date.now()})}>{waving?"Перезапустить волну":"Слушать волну"}</button>
    {waving&&<button class="ghost" onClick={()=>startWave(null)}>Остановить пополнение очереди</button>}
   </div>
   {waving&&current&&<aside>
    <p>Сейчас в волне · <strong>{current.artist} — {current.title}</strong></p>
    <p class="muted">{prefs.data?.subscriptions.includes(current.artist.trim().toLowerCase())?
     "Вы подписаны на этого исполнителя.":current.in_my_music?"Трек есть в вашей музыке.":
     mine.some(t=>t.artist.trim().toLowerCase()===current.artist.trim().toLowerCase())?"Вы добавляли записи этого исполнителя.":"Подборка из каталога с учётом вашего режима."}</p>
    <button type="button" class="link" disabled={prefBusy||!prefs.data}
     onClick={()=>void preference(current.id,{hidden:!prefs.data?.hidden.includes(current.id)})}>
     {prefs.data?.hidden.includes(current.id)?"Вернуть в рекомендации":"Больше не рекомендовать этот трек"}
    </button>
   </aside>}
   {prefs.data&&catalog.data&&visible.length<2&&<small>Нужно хотя бы два доступных трека.</small>}
   <h3>По настроению</h3>
   {prefs.data&&catalog.data&&<MusicPrompt key={userId} tracks={visible} tags={tags} open={open}/>}
   <p class="muted">По названиям треков и вашим жанрам.</p>
   <div class="discovery-cards">{moods.map(m=>card(m.title,visible.filter(t=>m.pattern.test(t.title+" "+(tags[t.id]??""))).slice(0,30),"Подборка по настроению"))}</div>
 </section>}
 {tab==="updates"&&<Concerts/>}
 {(tab==="home"||tab==="browse")&&<section class="music-panel"><h2>Собрано для вас</h2><p>Учитываем вашу музыку, историю прослушивания, жанры и подписки. Выбираем из 500 последних загрузок.</p><div class="discovery-cards">{card("Для вас",rec.forYou,"С учётом ваших прослушиваний")}{card("Открытия",rec.discover,"Вне библиотеки и недавней истории")}{card("Плейлист дня",rec.daily,day)}{card("Микс недели",weekly,"Знакомые песни и открытия по очереди")}</div></section>}
 {(tab==="browse"||tab==="updates")&&<section class="music-panel"><h2>{tab==="updates"?"Новые записи подписок":"Новое в каталоге"}</h2><p>Недавно добавленные в socialnet записи; дата загрузки может отличаться от даты выпуска.</p>{tab==="updates"?(prefs.data?.subscriptions.length?(updates.length?rows(updates):<Empty>В последних загрузках пока нет записей ваших исполнителей.</Empty>):<Empty>Подпишитесь на исполнителя на его странице, чтобы видеть новые записи здесь.</Empty>):items.length?rows(items.slice(0,8)):<Empty>В каталоге пока нет записей.</Empty>}</section>}
 {(tab==="home"||tab==="browse"||tab==="radio")&&<section class="music-panel"><h2>{tab==="radio"?"Радио по вашей музыке":"Микс по артистам"}</h2>{tab==="radio"&&<p>Музыкальные очереди из каталога socialnet.</p>}<div class="discovery-cards">{artists.map(artist=>{const list=visible.filter(t=>t.artist===artist);return <div key={artist}>{card(artist,list,"Микс по артисту")}{list[0]?.cover_url&&<img class="discovery-cover" src={list[0].cover_url} alt="" loading="lazy"/>}</div>;})}</div></section>}
 {(tab==="browse"||tab==="radio")&&<section class="music-panel"><h2>Жанры</h2><p>Назначьте жанры своим трекам — они появятся в подборках. Жанры сохраняются в аккаунте и доступны на других устройствах.</p><div class="discovery-cards">{genres.map(g=>card(g,visible.filter(t=>tags[t.id]===g),"Подборка по жанру"))}</div><details><summary>Настроить жанры</summary>{mine.map(t=><label class="genre-editor" key={t.id}>{t.artist} — {t.title}<select value={tags[t.id]||""} disabled={prefBusy||!prefs.data} onChange={e=>void preference(t.id,{genre:e.currentTarget.value})}><option value="">Не указан</option>{genres.map(g=><option value={g}>{g}</option>)}</select></label>)}</details></section>}
 <section class="music-panel"><details><summary>Настроить рекомендации</summary><p class="muted">Скрытые треки не попадут в волну, миксы и персональные подборки. Музыка останется в вашей библиотеке.</p>{items.map(t=><label class="genre-editor" key={t.id}><span>{t.artist} — {t.title}</span><input type="checkbox" aria-label={`Не рекомендовать: ${t.title}`} disabled={prefBusy||!prefs.data} checked={prefs.data?.hidden.includes(t.id)??false} onChange={e=>void preference(t.id,{hidden:e.currentTarget.checked})}/></label>)}</details></section>
 {selection&&<SelectionDialog selection={selection} play={play} rows={rows} onClose={()=>setSelection(null)}/>}
 </div>;
}

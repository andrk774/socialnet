import { h } from "../vendor/preact/index.js";
import { useEffect, useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get,put } from "./api.js";
import { useLoad, Loading, ErrorLine, Empty } from "./ui.js";
import type { Track } from "./music.js";
import { recommend } from "./musicrecommendations.js";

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
function YearInMusic(){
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
    <h3>Чаще всего слушали</h3>
    <ol>{data.top_tracks.map(t=><li key={t.id}><a href={"/music?track="+encodeURIComponent(t.id)}>{t.title} · {t.artist}</a> <small>({t.days} дн.)</small></li>)}</ol>
    {data.top_artists.length>0&&<div><h3>Исполнители</h3><ol>{data.top_artists.map(a=><li key={a.artist}>{a.artist} · {a.days} дн.</li>)}</ol></div>}
   </div>:<p class="muted">За этот год пока нет прослушиваний.</p>)}
 </section>
}
const genres=["Поп","Рок","Инди","Хип-хоп","Электроника","Джаз","Метал","Фолк","Другое"];
export function MusicDiscovery({userId,mine,recent,tab,play,rows}:{userId:number;mine:Track[];recent:Track[];tab:string;play:(tracks:Track[])=>void;rows:(tracks:Track[])=>h.JSX.Element}) {
 useEffect(()=>{if(!document.getElementById("music-discovery-styles")){const link=document.createElement("link");link.id="music-discovery-styles";link.rel="stylesheet";link.href="/static/music-discovery.css";document.head.append(link)}},[]);
 const catalog=useLoad(()=>get<{items:Track[]}>("/music/catalog"),[userId]);
 const [selection,setSelection]=useState<Selection|null>(null);
 const prefs=useLoad(()=>get<{genres:Record<string,string>;hidden:string[];recent:Track[];subscriptions:string[]}>("/music/preferences"),[userId]);
 const [prefError,setPrefError]=useState<unknown>(null),[prefBusy,setPrefBusy]=useState(false);
 const tags=prefs.data?.genres??{};
 async function preference(id:string,change:{genre?:string;hidden?:boolean}){if(prefBusy)return;setPrefBusy(true);setPrefError(null);try{await put(`/music/preferences/${id}`,change);prefs.reload()}catch(e){setPrefError(e)}finally{setPrefBusy(false)}}
 const items=catalog.data?.items??[];
 const day=new Date().toLocaleDateString("en-CA");
 const history=[...new Map([...recent,...(prefs.data?.recent??[])].map(t=>[t.id,t])).values()];
 const rec=recommend(items.filter(t=>!prefs.data?.hidden.includes(t.id)),mine,history,`${userId}:${day}`);
 const updates=items.filter(t=>prefs.data?.subscriptions.includes(t.artist.trim().toLowerCase()));
 const artists=[...new Set([...recent,...mine,...items].map(t=>t.artist).filter(Boolean))].slice(0,12);
 const open=(title:string,list:Track[])=>setSelection({title,items:list});
 const card=(title:string,list:Track[],subtitle:string)=><button class="discovery-card" type="button" aria-haspopup="dialog" disabled={!list.length} onClick={()=>open(title,list)}><strong>{title}</strong><span>{subtitle}</span><small>{list.length} треков · Открыть</small></button>;
 return <div class="music-discovery"><ErrorLine error={catalog.error||prefs.error||prefError}/>{!catalog.data&&!catalog.error&&<Loading/>}
 {(tab==="home"||tab==="overview")&&<section class="music-panel"><h2>Собрано для вас</h2><p>По вашей музыке и истории прослушивания аккаунта. Каталог: последние 500 загрузок.</p><div class="discovery-cards">{card("Для вас",rec.forYou,"С учётом ваших прослушиваний")}{card("Открытия",rec.discover,"Ещё не слушали и не добавляли")}{card("Плейлист дня",rec.daily,day)}</div></section>}
 {(tab==="home"||tab==="updates"||tab==="overview")&&<section class="music-panel"><h2>{tab==="updates"?"Новые записи подписок":"Новое в каталоге"}</h2><p>Недавно добавленные в socialnet записи; дата загрузки может отличаться от даты выпуска.</p>{tab==="updates"?(prefs.data?.subscriptions.length?(updates.length?rows(updates):<Empty>В последних загрузках пока нет записей ваших исполнителей.</Empty>):<Empty>Подпишитесь на исполнителя на его странице, чтобы видеть новые записи здесь.</Empty>):items.length?rows(items.slice(0,8)):<Empty>В каталоге пока нет записей.</Empty>}</section>}
 {(tab==="home"||tab==="radio"||tab==="overview")&&<section class="music-panel"><h2>{tab==="radio"?"Радио по вашей музыке":"Микс по артистам"}</h2>{tab==="radio"&&<p>Музыкальные очереди из каталога socialnet.</p>}<div class="discovery-cards">{artists.map(artist=>{const list=items.filter(t=>t.artist===artist);return <div key={artist}>{card(artist,list,"Микс по артисту")}{list[0]?.cover_url&&<img class="discovery-cover" src={list[0].cover_url} alt="" loading="lazy"/>}</div>;})}</div></section>}
 {(tab==="home"||tab==="radio"||tab==="overview")&&<section class="music-panel"><h2>Жанры</h2><p>Назначьте жанры своим трекам — они появятся в подборках. Жанры сохраняются в аккаунте и доступны на других устройствах.</p><div class="discovery-cards">{genres.map(g=>card(g,items.filter(t=>tags[t.id]===g),"Подборка по жанру"))}</div><details><summary>Настроить жанры</summary>{mine.map(t=><label class="genre-editor" key={t.id}>{t.artist} — {t.title}<select value={tags[t.id]||""} disabled={prefBusy||!prefs.data} onChange={e=>void preference(t.id,{genre:e.currentTarget.value})}><option value="">Не указан</option>{genres.map(g=><option value={g}>{g}</option>)}</select></label>)}</details></section>}
 {tab==="overview"&&<YearInMusic/>}
 <section class="music-panel"><details><summary>Настроить рекомендации</summary><p class="muted">Скрытые треки не попадут в «Для вас», «Открытия» и «Плейлист дня». Музыка останется в вашей библиотеке.</p>{items.map(t=><label class="genre-editor" key={t.id}><span>{t.artist} — {t.title}</span><input type="checkbox" aria-label={`Не рекомендовать: ${t.title}`} disabled={prefBusy||!prefs.data} checked={prefs.data?.hidden.includes(t.id)??false} onChange={e=>void preference(t.id,{hidden:e.currentTarget.checked})}/></label>)}</details></section>
 {selection&&<SelectionDialog selection={selection} play={play} rows={rows} onClose={()=>setSelection(null)}/>}
 </div>;
}

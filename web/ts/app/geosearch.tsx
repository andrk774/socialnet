import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ContentLocation, Photo, UserCard, fullName, get } from "./api.js";
import { CoordinateFields, GeoMap, LocateButton } from "./geopicker.js";
import { Avatar, Empty, ErrorLine, Time } from "./ui.js";
import { Icon } from "./shellparts.js";

interface Hit {kind:"photo"|"post";id:string;post_id?:number;author:UserCard;text:string;location:ContentLocation;created_at:string;distance_m:number;photo?:Photo}
interface Results {items:Hit[];next_offset:number|null}
const distance=(n:number)=>n<1000?`${Math.round(n)} м`:`${(n/1000).toLocaleString("ru",{maximumFractionDigits:1})} км`;
const day=(d:Date)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
function initialPoint():ContentLocation|null {
  const q=new URLSearchParams(location.search),lat=Number(q.get("lat")),lon=Number(q.get("lon"));
  return q.has("lat")&&q.has("lon")&&Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180?{lat,lon,name:""}:null;
}
export function GeoSearchPage() {
  const [point,setPoint]=useState(initialPoint),[radius,setRadius]=useState("5000"),[kind,setKind]=useState("all"),[sort,setSort]=useState("newest");
  const [from,setFrom]=useState(""),[until,setUntil]=useState(""),[q,setQ]=useState("");
  const [data,setData]=useState<Results|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
  const generation=useRef(0),latest=useRef("");
  const signature=JSON.stringify([point,radius,kind,sort,from,until,q]);latest.current=signature;
  useEffect(()=>{generation.current++;setData(null);setBusy(false);setError(null)},[signature]);
  useEffect(()=>()=>{generation.current++},[]);
  async function search(offset=0){
    if(!point)return;
    const current=signature,serial=++generation.current;setBusy(true);setError(null);
    try {
      if(from&&until&&from>until)throw new Error("Дата начала должна быть не позже даты окончания.");
      const params=new URLSearchParams({lat:String(point.lat),lon:String(point.lon),radius,kind,sort,q,offset:String(offset)});
      if(from)params.set("from",new Date(`${from}T00:00:00`).toISOString());
      if(until){const end=new Date(`${until}T00:00:00`);end.setDate(end.getDate()+1);params.set("until",end.toISOString())}
      const result=await get<Results>(`/search/geo?${params}`);
      if(serial!==generation.current||current!==latest.current)return;
      setData(previous=>offset&&previous?{...result,items:[...previous.items,...result.items.filter(x=>!previous.items.some(y=>y.kind===x.kind&&y.id===x.id))]}:result);
    }catch(e){if(serial===generation.current&&current===latest.current)setError(e)}finally{if(serial===generation.current)setBusy(false)}
  }
  function preset(days:number){if(!days){setFrom("");setUntil("");return}const end=new Date(),start=new Date();start.setDate(start.getDate()-days+1);setFrom(day(start));setUntil(day(end))}
  return <div class="geo-page">
    <header class="geo-hero"><div><span class="geo-eyebrow"><Icon name="map"/> ОТКРЫВАЙТЕ МЕСТА</span><h1>Истории рядом</h1><p>Фотографии и записи — в нужном месте и в нужное время.</p></div><a class="geo-back" href="/search">Обычный поиск ↗</a></header>
    <div class="geo-workspace"><div class="geo-map-card"><GeoMap point={point} radius={Number(radius)} markers={data?.items.map(x=>x.location)} onPick={setPoint}/><div class="geo-map-caption"><Icon name="map"/><span>{point?`${point.lat.toFixed(5)}, ${point.lon.toFixed(5)}`:"Выберите место на карте"}<small>{point?`Радиус поиска · ${distance(Number(radius))}`:"Или воспользуйтесь своим местоположением"}</small></span></div></div>
    <form class="geo-filters" onSubmit={e=>{e.preventDefault();void search()}}><h2>Область поиска</h2><LocateButton onLocate={setPoint}/><CoordinateFields point={point} onChange={setPoint}/>
      <label>Радиус<select aria-label="Радиус" value={radius} onChange={e=>setRadius(e.currentTarget.value)}>{[100,500,1000,5000,10000,50000,100000].map(n=><option key={n} value={String(n)}>{distance(n)}</option>)}</select></label>
      <fieldset><legend>Дата публикации или загрузки</legend><div class="geo-dates"><label>С<input type="date" value={from} max={until||undefined} onInput={e=>setFrom(e.currentTarget.value)}/></label><label>По<input type="date" value={until} min={from||undefined} onInput={e=>setUntil(e.currentTarget.value)}/></label></div><div class="geo-presets">{[[1,"Сегодня"],[7,"Неделя"],[30,"Месяц"],[0,"Всё время"]].map(([n,label])=><button type="button" key={n} class="link" onClick={()=>preset(Number(n))}>{label}</button>)}</div></fieldset>
      <label>Слова или хештег<input type="search" maxLength={100} value={q} placeholder="Например, #прогулка" onInput={e=>setQ(e.currentTarget.value)}/></label>
      <button type="submit" class="primary geo-submit" disabled={!point||busy}>{busy?"Ищем…":"Найти на карте"}<Icon name="search"/></button><ErrorLine error={error}/>
    </form></div>
    <section class="geo-results" aria-label="Результаты поиска"><header><div class="geo-tabs" role="group" aria-label="Тип материала">{[["all","Всё"],["photos","Фотографии"],["posts","Записи"]].map(([key,label])=><button key={key} type="button" aria-pressed={key===kind} class={key===kind?"on":""} onClick={()=>setKind(key)}>{label}</button>)}</div><label class="geo-sort"><span class="sr-only">Сортировка</span><select aria-label="Сортировка" value={sort} onChange={e=>setSort(e.currentTarget.value)}><option value="newest">Сначала новые</option><option value="distance">Ближе к точке</option></select></label></header>
    <p class="geo-privacy"><Icon name="shield"/> Только доступные вам материалы с указанным местом. Даты включают выбранные дни целиком.</p>
    <div role="status" aria-live="polite">{busy?"Поиск…":data?`Найдено${data.next_offset!==null?" не менее":""}: ${data.items.length}`:"Укажите место и нажмите «Найти на карте»."}</div>
    {data?.items.length===0&&<Empty>В этой области ничего не найдено. Увеличьте радиус или измените даты. У старых материалов место может быть не указано.</Empty>}
    <div class="geo-grid">{data?.items.map(hit=><article class="geo-result" id={`geo-${hit.kind}-${hit.id}`} key={`${hit.kind}-${hit.id}`}>
      <a class={hit.photo?"geo-result-cover":"geo-result-text"} href={hit.post_id?`/p/${hit.post_id}`:`/photos?photo=${hit.id}`}>{hit.photo?<img loading="lazy" decoding="async" src={hit.photo.thumb_url} alt={hit.text.slice(0,120)||"Фотография"}/>:<><Icon name="file"/><p>{hit.text.slice(0,240)||"Запись с вложениями"}</p></>}<span class="geo-distance">{distance(hit.distance_m)}</span></a>
      <div class="geo-result-body"><div class="geo-result-author"><Avatar user={hit.author} size={32}/><div><a href={`/u/${hit.author.username}`}>{fullName(hit.author)}</a><Time iso={hit.created_at}/></div></div><p><Icon name="map"/>{hit.location.name||`${hit.location.lat.toFixed(4)}, ${hit.location.lon.toFixed(4)}`}</p>{hit.photo&&hit.text&&<div class="geo-result-description">{hit.text.slice(0,160)}</div>}</div>
    </article>)}</div>
    {data?.next_offset!=null&&<button class="ghost geo-more" disabled={busy} onClick={()=>void search(data.next_offset!)}>Показать ещё</button>}
    </section>
  </div>;
}

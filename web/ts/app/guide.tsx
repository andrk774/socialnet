import {h} from "../vendor/preact/index.js";
import {useEffect,useMemo,useRef,useState} from "../vendor/preact/hooks.js";
import * as L from "../vendor/leaflet/leaflet-src.esm.js";
import {Route,get,UserCard} from "./api.js";
import {useMe} from "./session.js";
import {ErrorLine} from "./ui.js";
import {makeLeg,follow} from "./trail-guide.js";

type Pin={title:string;lat:number;lon:number;href:string;event:boolean};
type Event={id:number;title:string;starts_at:string;route_id?:string};
type Hit={location:{lat:number;lon:number;name?:string};author:UserCard;created_at:string};
type Fix={latitude:number;longitude:number;accuracy:number};
const meters=(n:number)=>n<1000?Math.round(n)+" м":(n/1000).toLocaleString("ru",{maximumFractionDigits:2})+" км";

export function TrailGuide({route,map}:{route:Route;map:L.LeafletMap}){
 const me=useMe();
 const [part,select]=useState(0),[reverse,flip]=useState(false),[fix,update]=useState<Fix|null>(null);
 const [tracking,watch]=useState(false),[gps,notify]=useState("");
 const [pins,show]=useState<Pin[]>([]),[busy,wait]=useState(false),[message,report]=useState(""),[error,fail]=useState<unknown>(null);
 const generation=useRef(0);
 const legs=useMemo(()=>(route.detail?.length?route.detail:[route.preview]).filter(s=>s.length>1),[route]);
 const leg=useMemo(()=>makeLeg(legs[part]||[],reverse),[legs,part,reverse]);
 const nav=useMemo(()=>fix&&leg?follow(leg,[fix.latitude,fix.longitude],fix.accuracy):null,[fix,leg]);
 useEffect(()=>{
  if(!tracking)return;
  let alive=true,id:number|undefined;
  function end(text:string){if(alive){update(null);watch(false);notify(text)}}
  function hide(){if(document.hidden)end("Навигация остановлена при сворачивании страницы.")}
  document.addEventListener("visibilitychange",hide);
  try{
   id=navigator.geolocation.watchPosition(p=>{
    if(!alive)return;
    const {latitude,longitude,accuracy}=p.coords;
    if(![latitude,longitude,accuracy].every(Number.isFinite)||accuracy<0||accuracy>80){update(null);notify("Слабый сигнал. Уточняем положение…");return}
    notify("");update({latitude,longitude,accuracy});
   },()=>end("Положение недоступно. Проверьте разрешение на геолокацию."),{enableHighAccuracy:true,timeout:15000,maximumAge:3000});
  }catch{end("На устройстве нет доступа к геолокации.")}
  return ()=>{alive=false;document.removeEventListener("visibilitychange",hide);if(id!==undefined)navigator.geolocation.clearWatch(id)};
 },[tracking]);
 useEffect(()=>{
  const g=L.layerGroup().addTo(map);
  for(const point of pins){
   const label=document.createElement("span");label.textContent=point.title;
   L.circleMarker([point.lat,point.lon],{color:point.event?"#c44118":"#7c3ac9",radius:10,weight:3,fillOpacity:.65}).addTo(g).bindTooltip(label);
  }
  if(fix){
   const label=document.createElement("span");label.textContent="Вы здесь";
   L.circleMarker([fix.latitude,fix.longitude],{color:"#106ed0",radius:8,weight:4,fillOpacity:.8}).addTo(g).bindTooltip(label,{permanent:true});
  }
  return ()=>{g.remove()};
 },[map,fix,pins]);
 useEffect(()=>()=>{generation.current++},[]);
 if(!leg)return null;
 const origin=leg.p[0];
 function clear(){generation.current++;show([]);wait(false);report("");fail(null)}
 async function load(){
  clear();const seq=generation.current;
  wait(true);
  try{
   const [events,contacts,places]=await Promise.all([
    get<{items:Event[]}>("/events"),
    me?get<{items:UserCard[]}>("/users/"+me.id+"/friends?limit=50"):Promise.resolve({items:[] as UserCard[]}),
    get<{items:Hit[]}>("/search/geo?"+new URLSearchParams({lat:String(origin[0]),lon:String(origin[1]),kind:"all",radius:"5000",sort:"newest",offset:"0"}))
   ]);
   if(seq!==generation.current)return;
   const friends=new Set(contacts.items.map(f=>f.id));
   const list:Pin[]=events.items.filter(x=>x.route_id===route.id).map(x=>({title:x.title+" · "+new Date(x.starts_at).toLocaleDateString("ru"),lat:origin[0],lon:origin[1],event:true,href:"/events/"+x.id}));
   for(const h of places.items){
    if(!friends.has(h.author.id)||!h.location)continue;
    const {lat,lon,name}=h.location;
    list.push({title:"@"+h.author.username+" · "+(name||"Геометка")+" · "+new Date(h.created_at).toLocaleDateString("ru"),lat,lon,event:false,href:"/search/geo?lat="+lat+"&lon="+lon});
   }
   show(list);report(list.length?"На карте · "+list.length:"Совпадений среди загруженных событий и мест нет.");
  }catch(e){if(seq===generation.current)fail(e)}finally{if(seq===generation.current)wait(false)}
 }
 function stop(){update(null);watch(false);notify("")}
 return <details class="card" data-trip="navigator" onToggle={e=>{if(!e.currentTarget.open){stop();clear()}}}>
  <summary><b>По треку · друзья и события</b>{tracking?" · Навигация включена":""}</summary>
  <p>Движение по записанному пути. Следите за препятствиями на местности. При разрыве трека выберите следующий участок вручную.</p>
  {legs.length>1&&<label>Участок<select value={part} onChange={e=>{clear();select(+e.currentTarget.value)}}>{legs.map((_,i)=><option value={i}>{i+1} из {legs.length}</option>)}</select></label>}
  <label><input type="checkbox" checked={reverse} onChange={()=>{clear();flip(!reverse)}}/> Обратный путь</label>
  <p>{meters(leg.length)} · Положение остаётся в браузере. Закрытие панели останавливает навигацию.</p>
  <button class="primary" type="button" onClick={()=>tracking?stop():watch(true)}>{tracking?"Остановить навигацию":"Идти по треку"}</button>
  <div role="status">{gps||tracking&&!fix&&"Определяем положение…"}
   {nav&&fix&&<div>
    <progress max={100} value={nav.percent}/><b> {nav.percent}% · Осталось {meters(nav.remaining)}</b>
    <p>{nav.done?"Конец участка":nav.off?"В стороне от трека на "+meters(nav.away)+". Направление к треку "+nav.direction+"°":"К следующей точке "+meters(nav.next)+" · "+nav.direction+"° от севера"+(Math.abs(nav.turn)>=35?(nav.turn>0?" · затем направо":" · затем налево"):"")}</p>
    <small>Точность ±{meters(fix.accuracy)}. На пересечениях сверьтесь с картой.</small>
   </div>}
  </div>
  <h3>События маршрута и места друзей</h3>
  <p>Оранжевым отмечено начало участка для событий этого маршрута. Фиолетовым показаны доступные геометки публикаций друзей до 5 км от старта. Текущее положение друзей скрыто. Поиск использует первые 50 друзей и последние результаты по месту.</p>
  <button type="button" disabled={busy} onClick={()=>void load()}>{busy?"Загрузка…":"Показать на карте"}</button>
  {(pins.length>0||busy)&&<button type="button" onClick={clear}>Убрать отметки</button>}
  <ErrorLine error={error}/><p role="status">{message}</p>
  {pins.map(pin=><div><button type="button" onClick={()=>map.setView([pin.lat,pin.lon],14)}>{pin.event?"Событие":"Место"}</button> <a href={pin.href}>{pin.title}</a></div>)}
 </details>
}

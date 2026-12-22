import {tr,useLocale} from "./i18n.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { ErrorLine, useLoad } from "./ui.js";

interface Period{active:number;joined:number;departed:number}
export interface Insights {
 hours:{weekday:number;hour:number;sessions:number}[];
 comparison:Period[];
 weeks:(Period & {monday:string})[];
 mix:{gender:string;band:string;size:number}[];
 participating:number;
 completeness:number;
 places:{country:string|null;city:string;amount:number}[];
}
const nouns={
 sessions:["сеанс","сеанса","сеансов"],
 visitors:["посетитель","посетителя","посетителей"],
 registrations:["регистрация","регистрации","регистраций"],
 hours:["час с посещениями","часа с посещениями","часов с посещениями"]
};
const plurals=new Intl.PluralRules("ru");
export function reportUnit(value:number, metric:keyof typeof nouns){
 const form=plurals.select(value);
 return nouns[metric][form==="one"?0:form==="few"?1:2];
}
const dayNames=["Пн","Вт","Ср","Чт","Пт","Сб","Вс"];
const measures=[["active","Посетители"],["joined","Регистрации"],["departed","Удаления"]] as const;
function WeeklyReports({weeks}:{weeks:Insights["weeks"]}){
 return <details class="ai-weeks"><summary>Еженедельные отчёты · {weeks.length}</summary>
 <p>Формируются автоматически за полную неделю с понедельника, по UTC. Доступны последние 12 отчётов.</p>
 {weeks.map(w=><div key={w.monday}><b>Неделя с {w.monday}</b>
 {measures.map(([k,l])=><span key={k}>{l} · {w[k]}</span>)}</div>)}</details>;
}
export function Comparison({a,days}:{a:Insights;days:number}){
 const [now,prev]=a.comparison||[];
 if(!now||!prev)return null;
 return <article class="ai-compare"><h3>Сравнение периодов</h3>
 <p>Последние {days} дн. с учётом сегодняшнего дня и предыдущие {days} дн.</p>
 {measures.map(([key,name])=>{
 const diff=now[key]-prev[key];
 return <div key={key} class="ai-values"><span>{name}</span><strong>{prev[key]} → {now[key]}</strong>
 <span class={diff?"ai-diff":""}>{diff>0?"+":""}{diff}</span></div>;
 })}
 <WeeklyReports weeks={a.weeks}/></article>;
}
export function Hours({a}:{a:Insights}){
 const [choice,set]=useState(0);
 const slots=Array<number>(168).fill(0);
 for(const v of a.hours||[])slots[(v.weekday-1)*24+v.hour]=v.sessions;
 const peak=Math.max(...slots,1);
 const describe=(i:number)=>dayNames[Math.floor(i/24)]+" · "+String(i%24).padStart(2,"0")+":00 UTC · "+slots[i]+" "+reportUnit(slots[i],"sessions");
 return <article class="ai-hours"><h3>Активность по часам</h3>
 <p>Учитывается один сеанс человека в течение часа. Более насыщенный цвет означает больше сеансов.</p>
 <div class="ai-hourbox"><div class="ai-axis"><span/>{[0,4,8,12,16,20].map(n=><span key={n}>{n}</span>)}</div>
 {dayNames.map((d,k)=><div key={d} class="ai-time"><span>{d}</span>{slots.slice(k*24,k*24+24).map((v,hour)=>{
 const i=k*24+hour;
 return <button type="button" key={hour} title={describe(i)} aria-label={describe(i)} tabIndex={choice===i?0:-1}
 onClick={()=>set(i)} onFocus={()=>set(i)} onMouseEnter={()=>set(i)}
 onKeyDown={e=>{const jump:Record<string,number>={ArrowLeft:-1,ArrowRight:1,ArrowUp:-24,ArrowDown:24};if(jump[e.key]){
 e.preventDefault();e.currentTarget.closest(".ai-hourbox")?.querySelectorAll("button")[(i+jump[e.key]+168)%168].focus();}}}
 aria-pressed={i===choice} style={{"--intensity":(v?16+Math.round(84*v/peak):6)+"%"}}/>;
 })}</div>)}</div><output>{describe(choice)}</output></article>;
}
type Point=[string,string[],number,number];
interface Atlas{regions:[...Point,string][];towns:Point[]}
type Pin={id:string;title:string;count:number;x:number;y:number};
const lower=(s:string)=>s.toLocaleLowerCase("ru").replaceAll("ё","е").trim();
const aliases:Record<string,string>={"рф":"россия","российская федерация":"россия","сша":"соединенные штаты америки","белоруссия":"беларусь"};
function Geo({a}:{a:Insights & {groups:{kind:string;label:string;count:number}[]}}){
 const [atlas,load]=useState<Atlas|null>(null);
 const [error,setError]=useState(false);
 const [city,mode]=useState(false);
 const [key,choose]=useState("");
 const [zoom,setZoom]=useState(1);
 useEffect(()=>{const ctl=new AbortController();
 fetch("/static/audience-atlas.json",{signal:ctl.signal}).then(r=>{if(!r.ok)throw Error();return r.json();}).then(load).catch(()=>{if(!ctl.signal.aborted)setError(true);});
 return ()=>ctl.abort();},[]);
 const byCountry=(name:string)=>atlas?.regions.find(row=>row[1].some(l=>lower(l)===(Object.hasOwn(aliases,lower(name))?aliases[lower(name)]:lower(name))));
 const pins:Pin[]=[];
 if(atlas&&city){
  for(const place of a.places||[]){
   const country=place.country?byCountry(place.country):undefined;
   if(place.country&&!country)continue;
   const towns=atlas.towns.filter(t=>(!country||country[0]===t[0])&&t[1].some(l=>lower(l)===lower(place.city)));
   if(towns.length===1)pins.push({id:"t"+pins.length,title:[place.city,place.country].filter(Boolean).join(", "),count:place.amount,x:towns[0][2],y:towns[0][3]});
  }
 }else if(atlas){
  for(const g of a.groups.filter(g=>g.kind==="country")){
   const row=byCountry(g.label);
   if(row){const existing=pins.find(p=>p.id===row[0]);if(existing)existing.count+=g.count;
    else pins.push({id:row[0],title:g.label,count:g.count,x:row[2],y:row[3]});}
  }
 }
 const selected=pins.find(p=>p.id===key)||pins[0];
 const w=720/zoom,hh=360/zoom;
 const crop=(v:number,len:number,max:number)=>Math.max(0,Math.min(max-len,v-len/2));
 return <article class="ai-geo">
 <h3>География аудитории</h3><div class="ai-toggle">{["Страны","Города"].map((l,i)=><button type="button" key={l} aria-pressed={city===!!i} onClick={()=>{mode(!!i);choose("");setZoom(1);}}>{l}</button>)}</div>
 {error?<p role="alert">Карта недоступна. Данные есть в списках ниже.</p>:!atlas?<p>Загрузка карты…</p>:<>
 <svg viewBox={[crop(selected?.x||360,w,720),crop(selected?.y||180,hh,360),w,hh].join(" ")} aria-label="Карта открытых сведений профиля" role="img">
 {atlas.regions.map(r=><path key={r[0]} d={r[4]} fill-rule="evenodd" class={pins.some(p=>p.id===r[0])?"ai-populated":""}/>)}
 {pins.map(p=><circle key={p.id} cx={p.x} cy={p.y} r={(5+Math.min(7,Math.sqrt(p.count)))/zoom} onClick={()=>choose(p.id)} class={selected===p?"ai-chosen":""}><title>{p.title} · {p.count}</title></circle>)}
 </svg>
 {selected?<div class="ai-target"><select aria-label="Место на карте" value={selected.id} onChange={e=>choose(e.currentTarget.value)}>{pins.map(p=><option value={p.id} key={p.id}>{p.title} · {p.count}</option>)}</select><button type="button" onClick={()=>setZoom(zoom===1?3:1)}>{zoom===1?"Ближе":"Весь мир"}</button></div>:<p>Нет мест с однозначным названием в справочнике.</p>}
 <small>Показаны центры стран и городов из открытых профилей. Справочник Natural Earth. Геолокация устройств не используется.</small></>}
 </article>;
}
export function Demographics({a}:{a:Insights & {groups:{kind:string;label:string;count:number}[]}}){
 return <div class="au-grid"><Geo a={a}/><article><h3>Заполнение профиля</h3>
 <strong class="ai-percent">{a.completeness}%</strong><progress max={100} value={a.completeness} aria-label="Средняя заполненность"/>
 <p>Средняя доля заполненных полей из пяти — имя, фамилия, аватар, описание и город.</p>
 <h3>Пол по возрастным группам</h3><p>Согласие дали {a.participating}. Значения меньше пяти скрыты.</p>
 {a.mix?.length?a.mix.map(g=><div key={g.band+g.gender} class="ai-values"><span>{g.band}</span><span>{g.gender}</span><b>{g.size}</b></div>):<small>Пока нет достаточно больших групп.</small>}
 </article></div>;
}

export function AudienceChoice(){
 useLocale();
 const {data,error,reload}=useLoad(()=>get<{enabled:boolean}>("/users/me/audience-consent"),[]);
 const [busy,wait]=useState(false);const [failed,fail]=useState<unknown>(null);
 return <section class="audience-choice">
 <label><input type="checkbox" disabled={!data||busy} checked={!!data?.enabled} onChange={async e=>{
  const enabled=e.currentTarget.checked;wait(true);fail(null);
  try{await put("/users/me/audience-consent",{enabled});reload();}catch(err){fail(err);}finally{wait(false);}
 }}/> {tr("Участвовать в демографической статистике")}</label>
 <p class="muted">{tr("Разрешаю учитывать возраст и пол в сводных отчётах для администрации, даже если я скрыл их в профиле. Для авторов учитываются только общедоступные поля. Настройки видимости не меняются. Если снять отметку, данные перестанут учитываться в новых расчётах.")}</p>
 {busy&&<small>{tr("Сохранение…")}</small>}<ErrorLine error={failed||error}/></section>;
}

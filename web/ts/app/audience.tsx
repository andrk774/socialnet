import {tr,useLocale} from "./i18n.js";
import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useState } from "../vendor/preact/hooks.js";
import { reportUnit, Hours, Comparison, Demographics, AudienceChoice, Insights } from "./audience-insights.js";
import { get, post } from "./api.js";
import { Loading, ErrorLine, useLoad } from "./ui.js";

interface Group {kind:string;label:string;count:number}
interface Audience extends Insights {
 total:number;age_count:number;mean_age:number|null;week:number;month:number;
 reporters:number;mean_minutes:number|null;groups:Group[];
 retention:{n:number;cohort:number;returned:number}[];
 series:{d:string;active:number;joined:number}[];
}
interface Details{
 age:number|null; account_days:number;gender:string|null;city:string|null;country:string|null;region:string|null;
 activity:{d:string;hours:number}[];
 devices:{platform:string;os:string;model:string;version:string;last:string}[];
 actions:{id:number;created_at:string;actor_id:number;action:string;status:number}[]|null;
}
const names:Record<string,string>={registration:"Источники регистраций",traffic:"Источники сеансов",departure:"Причины ухода",age:"Возраст",gender:"Пол",country:"Страны",region:"Регионы",city:"Города",sections:"Время в разделах, мин",platform:"Платформы",model:"Модели телефонов",os:"Операционные системы",version:"Версии приложения"};
const section:Record<string,string>={feed:"Лента",music:"Музыка",clips:"Клипы",messages:"Сообщения",video:"Видео",search:"Поиск",profile:"Профиль",groups:"Сообщества",other:"Другие разделы"};
const channels:Record<string,string>={direct:"Прямой переход",mail:"Почта",search:"Поиск",other:"Другое",social:"Соцсети",invite:"Приглашение",unknown:"Без данных",privacy:"Приватность",quality:"Стабильность",time:"Занимает много времени",unused:"Больше не пользуюсь",content:"Контент"};
const label=(g:Group)=>g.kind==="sections"?section[g.label]||"Другие разделы":["traffic","registration","departure"].includes(g.kind)?channels[g.label]||"Без данных":g.label;
const num=(n:number|null)=>n===null?"—":n.toLocaleString("ru-RU");
const percent=(n:number,d:number)=>d?num(Math.round(n/d*1000)/10)+"%":"—";
const short=(d:string)=>d.slice(8,10)+"."+d.slice(5,7);
function Chart({rows,unit}:{rows:{date:string;value:number}[];unit:Parameters<typeof reportUnit>[1]}){
 const top=Math.max(1,...rows.map(r=>r.value));
 const [selected,set]=useState(rows.length-1);
 const row=rows[selected]||rows[rows.length-1];
 if(!row)return null;
 return <div class="au-chart">
  <span aria-live="polite">{short(row.date)} · <b>{num(row.value)}</b> {reportUnit(row.value,unit)}</span>
  <div>{rows.map((r,i)=><button type="button" key={r.date} title={r.date+" · "+r.value}
   aria-label={r.date+", "+r.value+" "+reportUnit(r.value,unit)} aria-pressed={r.date===row.date}
   onFocus={()=>set(i)} onMouseEnter={()=>set(i)} onClick={()=>set(i)}>
   <span style={{height:Math.max(2,100*r.value/top)+"%"}}/></button>)}</div>
  <small>{short(rows[0].date)}<span>{short(rows[rows.length-1].date)}</span></small>
 </div>;
}
function exportExcel(a:Audience,days:number) {
 const esc=(s:string)=>s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
 type Value=string|number|null;
 // All labels are typed string cells, even when a profile field begins with '='.
 function sheet(name:string,rows:Value[][]){
  const columns=rows[0].map(()=>'<Column ss:Width="170"/>').join("");
  return '<Worksheet ss:Name="'+name+'"><Table>'+columns+rows.map(row=>'<Row>'+row.map(v=>'<Cell><Data ss:Type="'+(typeof v==="number"?"Number":"String")+'">'+esc(String(v??"—"))+'</Data></Cell>').join("")+'</Row>').join("")+'</Table></Worksheet>';
 }
 const xml='<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">'+
  sheet("Сводка",[["Показатель","Значение"],["Период, дней UTC",days],["Пользователи",a.total],["Возраст известен",a.age_count],["Средний возраст",a.mean_age],["Заполненность, %",a.completeness],["Согласие на статистику",a.participating],["Активные за 7 дней",a.week],["Активные за 30 дней",a.month],["Участники измерения",a.reporters],["Минут за активный день",a.mean_minutes]])+
  sheet("Распределение",[["Группа","Категория","Значение"],...a.groups.map(g=>[names[g.kind],label(g),g.count])])+
  sheet("Активность",[["Дата UTC","Посетители","Новые аккаунты"],...a.series.map(r=>[r.d,r.active,r.joined])])+
  sheet("Возвращаемость",[["День","Группа","Вернулись","Доля"],...a.retention.map(r=>[r.n,r.cohort,r.returned,percent(r.returned,r.cohort)])]) +
  sheet("По часам",[["День недели, пн = 1","Час UTC","Сеансы"],...(a.hours||[]).map(r=>[r.weekday,r.hour,r.sessions])])+
  sheet("Возраст и пол",[["Возраст","Пол","Человек"],...(a.mix||[]).map(g=>[g.band,g.gender,g.size])])+
  sheet("Периоды",[["Период","Посетители","Регистрации","Удаления"],...(a.comparison||[]).map((w,i)=>[i?"Предыдущий":"Текущий",w.active,w.joined,w.departed]),...(a.weeks||[]).map(w=>[w.monday,w.active,w.joined,w.departed])])+'</Workbook>';
 const url=URL.createObjectURL(new Blob([xml],{type:"application/vnd.ms-excel;charset=utf-8"}));
 const link=document.createElement("a");link.href=url;link.download="SocialNet-audience-"+days+"d.xml";link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}

export function AudiencePanel(){
 const [days,setDays]=useState(30);
 return <section class="audience-report">
  <header><h2>Аудитория</h2>
   <select value={days} aria-label="Период отчёта" onChange={e=>setDays(Number(e.currentTarget.value))}>
    {[7,30,90].map(n=><option key={n} value={n}>{n} дней</option>)}
   </select>
  </header>
  <Report key={days} days={days}/>
 </section>;
}
function Report({days}:{days:number}){
 const {data:a,error,reload}=useLoad(()=>get<Audience>("/admin/audience?days="+days),[days]);
 const [joined,setJoined]=useState(false);
 if(error)return <><ErrorLine error={error}/><button onClick={reload}>Повторить</button></>;
 if(!a)return <Loading/>;
 function group(kind:string){
  const rows=a!.groups.filter(g=>g.kind===kind);
  const population=["sections","traffic","registration","departure"].includes(kind)?rows.reduce((n,g)=>n+g.count,0):["model","os","version","platform"].includes(kind)?a!.reporters:a!.total;
  return <article key={kind}><h3>{names[kind]}</h3>
   {!rows.length&&<p>Нет данных за выбранный период.</p>}
   {rows.map(g=><div class="au-row" key={g.label}><span>{label(g)}</span><strong>{num(g.count)} · {percent(g.count,population)}</strong>
   <progress aria-label={label(g)} value={g.count} max={Math.max(1,population)}/></div>)}
  </article>;
 }
 return <>
  <header><span>По UTC</span>
   <button type="button" class="ghost" onClick={()=>exportExcel(a,days)}>Excel XML</button>
   <button type="button" class="primary" onClick={()=>window.print()}>Печать / PDF</button>
  </header>
  <div class="au-kpis">{[["Всего",a.total],["Активны за 7 дней",a.week],["Активны за 30 дней",a.month],["Средний возраст",a.mean_age]].map(([title,value])=>
    <article key={String(title)}>{title}<strong>{num(value as number|null)}</strong></article>)}</div>
  <div class="au-grid">
   <article><h3>{joined?"Регистрации":"Посетители по дням"}</h3>
    <button class="ghost" onClick={()=>setJoined(!joined)}>{joined?"Показать посещения":"Показать регистрации"}</button>
    <Chart rows={a.series.map(r=>({date:r.d,value:joined?r.joined:r.active}))} unit={joined?"registrations":"visitors"}/>
   </article>
   <article><h3>Возвращаемость</h3>
    {a.retention.map(r=><div class="au-row" key={r.n}><span>День {r.n}</span><strong>{r.returned} из {r.cohort} · {percent(r.returned,r.cohort)}</strong><progress aria-label={"День "+r.n} value={r.returned} max={r.cohort||1}/></div>)}
    <small>Из тех, кто был активен в день регистрации. В расчёте только завершённые дни UTC.</small>
   </article>
  </div>
  <p>За 7 и 30 дней учитывается последняя активность. На графике посещений и в расчёте возвратов используются зарегистрированные сеансы сайта и приложения.</p>
  <div class="au-grid"><Comparison a={a} days={days}/><Hours a={a}/></div>
  <h3>Переходы и уход</h3>
  <p>Категории регистраций и добровольные ответы при удалении собираются с запуска отчёта. У старых клиентов источник может быть неизвестен.</p>
  <div class="au-grid">{["traffic","registration","departure"].map(group)}</div>
  <h3>Профили</h3>
  <p>Возраст известен у {num(a.age_count)} из {num(a.total)}. Возраст и пол учитываются с согласия. Для них показаны группы от 5 человек. География берётся из открытых профилей. В списках до 15 значений.</p>
  {a.completeness!==undefined&&<Demographics a={a}/>}
  <div class="au-grid">{["age","gender","country","region","city"].map(group)}</div>
  <h3>Устройства и использование</h3>
  <p>Участников, включивших статистику, за период — {num(a.reporters)}. Среднее время за активный день — {num(a.mean_minutes)} мин. У одного человека может быть несколько устройств.</p>
  {a.reporters>0&&<div class="au-grid">{["sections","platform","model","os","version"].map(group)}</div>}
 </>;
}

export function UserAudience({id}:{id:number}){
 const {data:d,error}=useLoad(()=>get<Details|null>(`/admin/users/${id}/audience`),[id]);
 if(error)return <ErrorLine error={error}/>;
 if(d===undefined)return <Loading/>;
 if(!d)return null;
 return <section class="audience-report"><article>
  <h3>Профиль и активность</h3>
  <p>Возраст в годах — {num(d.age)} · Пол — {d.gender||"не указан"} · Дней с регистрации — {num(d.account_days)}</p>
  <p>{[d.city,d.region,d.country].filter(Boolean).join(" · ")||"Нет открытых данных о месте проживания"}</p>
  <h4>Часы с посещениями за 30 дней</h4>
  <Chart rows={d.activity.map(r=>({date:r.d,value:r.hours}))} unit="hours"/>
  <h4>Устройства за 30 дней</h4>
  {d.devices.length?d.devices.map(v=><p>{[v.model,v.os||v.platform,v.version&&"SocialNet "+v.version].filter(Boolean).join(" · ")} — {new Date(v.last).toLocaleDateString("ru")}</p>):<p>Нет данных от устройств с включённой статистикой.</p>}
  {d.actions&&<details><summary>Действия администраторов · последние 50</summary>
   {!d.actions.length&&<p>Нет записей в доступном журнале.</p>}
   {d.actions.map(n=><p key={n.id}>{new Date(n.created_at).toLocaleString("ru")} · сотрудник №{n.actor_id}<br/>{n.action} · {n.status}</p>)}
  </details>}
 </article></section>;
}

const key=(id:number)=>"social-screen-minutes-"+id;
function enabled(id:number){try{return localStorage.getItem(key(id))==="1";}catch{return false;}}
export function UsagePreference({id}:{id:number}){
 useLocale();
 const [on,set]=useState(enabled(id));
 const [error,fail]=useState(false);
 return <div><AudienceChoice/><label><input type="checkbox" checked={on} onChange={e=>{
  const v=e.currentTarget.checked;
  try {localStorage.setItem(key(id),v?"1":"0");set(v);fail(false);window.dispatchEvent(new Event("social-usage"));} catch {fail(true);}
 }}/> {tr("Статистика использования на этом устройстве")}</label>
 <p class="muted">{tr("Раз в минуту передавать администрации открытый раздел и тип платформы. Данные связаны с аккаунтом и хранятся до 90 дней. Содержимое страниц не передаётся.")}</p>
 {error&&<p role="alert">{tr("Браузер не разрешил сохранить настройку.")}</p>}</div>;
}
export function useScreenSamples(id:number|undefined) {
 useEffect(()=>{
  if(!id)return;
  let timer=0;
  const sync=()=>{
   window.clearInterval(timer);
   if(document.visibilityState!=="visible"||!enabled(id))return;
   timer=window.setInterval(()=>{
    if(document.visibilityState!=="visible"||!enabled(id))return;
    const path=location.pathname.split("/")[1];
    const sections:Record<string,string>={feed:"feed",music:"music",clips:"clips",im:"messages",search:"search",videos:"video",communities:"groups",profile:"profile"};
    const os=/Android/.test(navigator.userAgent)?"Android":/iPhone|iPad/.test(navigator.userAgent)?"iOS":"";
    void post("/users/me/screen-minute",{section: Object.hasOwn(sections,path)?sections[path]:"other",platform:"Web",model:"",version:"",os}).catch(()=>{});
   },60000);
  };
  sync(); document.addEventListener("visibilitychange",sync);window.addEventListener("storage",sync);window.addEventListener("social-usage",sync);
  return ()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",sync);window.removeEventListener("storage",sync);window.removeEventListener("social-usage",sync);};
 },[id]);
}

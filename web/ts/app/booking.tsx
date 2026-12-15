import {h,Fragment} from '../vendor/preact/index.js';
import {useEffect,useState} from '../vendor/preact/hooks.js';
import {get,post} from './api.js';
import {translate as t,useLocale} from './i18n.js';
import {ErrorLine} from './ui.js';
type Slot={id:number;owner_id:number;title:string;starts_at:string;ends_at:string;username:string;closed:boolean;booking_id:number|null};
type Booking=Slot&{slot_id:number;guest_id:number;guest_name:string;owner_name:string;note:string;status:string};
type Data={slots:Slot[];schedule:Slot[];bookings:Booking[]};
const when=(s:Slot)=>`${new Date(s.starts_at).toLocaleString()} — ${new Date(s.ends_at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}`;
import { calendarEvent } from "./calendar-event.js";

function downloadEvent(booking:Booking){
 const file=new Blob([calendarEvent(booking,location.hostname)],{type:"text/calendar;charset=utf-8"});
 const link=document.createElement("a");
 link.download="socialnet-"+booking.id+".ics";
 link.href=URL.createObjectURL(file);
 link.click();
 setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

export function BookingPage({myId}:{myId:number}){
 const [data,setData]=useState<Data|null>(null),[tab,setTab]=useState('slots'),[error,setError]=useState<unknown>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 useLocale();
 const [frequency,setFrequency]=useState("");
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
 const load=()=>get<Data>('/booking').then(setData);
 useEffect(()=>{let live=true;get<Data>('/booking').then(x=>{if(live)setData(x)},e=>{if(live)setError(e)});return()=>{live=false}},[]);
 const act=async(path:string,body?:unknown)=>{if(busy)return;setBusy(true);setError(null);setNotice('');try{const result=await post<{ids?:number[]} | undefined>(path,body);await load();setNotice(result?.ids?t('booking.created',{count:result.ids.length}):t('booking.saved'))}catch(e){setError(e)}finally{setBusy(false)}};
 return <section class="discover"><header class="discover-hero"><div><span class="discover-eyebrow">MANGO BOOKING</span><h1>Запись и расписание</h1><p>Выберите свободное время или откройте свои часы для записи. Время показано в вашем часовом поясе.</p></div></header>
 <nav aria-label="Запись">{[['slots','Свободное время'],['bookings','Мои записи'],['schedule','Моё расписание']].map(([id,label])=><button class={tab===id?'primary':'ghost'} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</nav>
 <ErrorLine error={error}/><p role="status">{notice}</p>{!data?<p>Загрузка…</p>:<>
 {tab==='schedule'&&<form class="discover-editor" onSubmit={e=>{
   e.preventDefault();
   const f=new FormData(e.currentTarget);
   const start=new Date(String(f.get('start'))),end=new Date(String(f.get('end')));
   if(!Number.isFinite(start.getTime())||!Number.isFinite(end.getTime())||start>=end){
    setNotice(t('booking.invalid'));return;
   }
   const recurrence=frequency?{frequency,count:Number(f.get('count')),time_zone:zone}:undefined;
   void act('/booking/slots',{title:f.get('title'),starts_at:start.toISOString(),ends_at:end.toISOString(),recurrence});
  }}>
  <fieldset disabled={busy}>
   <label>{t("booking.title")}<input name="title" required maxLength={160}/></label>
   <label>{t("booking.start")}<input name="start" type="datetime-local" required/></label>
   <label>{t("booking.end")}<input name="end" type="datetime-local" required/></label>
   <label>{t("booking.repeat")}
    <select name="frequency" value={frequency} onChange={e=>setFrequency((e.target as HTMLSelectElement).value)}>
     <option value="">{t("booking.once")}</option>
     <option value="daily">{t("booking.daily")}</option>
     <option value="weekly">{t("booking.weekly")}</option>
    </select>
   </label>
   {frequency&&<><label>{t("booking.count")}<input name="count" type="number" min={2} max={26} step={1} required defaultValue="4"/></label>
    <p>{t("booking.seriesHint",{zone})}</p></>}
   <p>{t("booking.hint")}</p>
   <button type="submit" class="primary">{t(frequency?"booking.publishSeries":"booking.publish")}</button>
  </fieldset>
 </form>}
 <div class="discover-grid">{tab==='bookings'?data.bookings.map(b=><article class="discover-card" key={b.id}><div class="discover-card-body"><h2>{b.title}</h2><p>{when(b)}</p><p>{b.owner_id===myId?'Гость: '+b.guest_name:'Организатор: '+b.owner_name}</p>{b.note&&<p>{b.note}</p>}<p>{b.status==='booked'?'Подтверждена':'Отменена'}</p>{b.status==='booked'&&(b.owner_id===myId||b.guest_id===myId)&&<button class="ghost" onClick={()=>downloadEvent(b)}>В календарь (.ics)</button>}{b.status==='booked'&&<button disabled={busy} onClick={()=>void act('/booking/'+b.id+'/cancel')}>Отменить запись</button>}</div></article>):(tab==='schedule'?data.schedule:data.slots).map(s=><article class="discover-card" key={s.id}><div class="discover-card-body"><h2>{s.title}</h2><p>{when(s)}</p>{s.username&&<p>{s.username}</p>}{tab==='schedule'?<><p>{s.closed?'Закрыто':s.booking_id?'Занято':'Свободно'}</p>{!s.closed&&<button disabled={busy} onClick={()=>void act('/booking/slots/'+s.id+'/close')}>Закрыть интервал и отменить запись</button>}</>:s.owner_id===myId?<p>Ваш интервал</p>:<button class="primary" disabled={busy} onClick={()=>void act('/booking/slots/'+s.id+'/reserve',{note:''})}>Записаться</button>}</div></article>)}</div>
 {(tab==='slots'?data.slots:tab==='schedule'?data.schedule:data.bookings).length===0&&<p>Пока нет записей.</p>}</>}
 </section>
}

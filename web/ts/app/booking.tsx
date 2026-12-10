import {h,Fragment} from '../vendor/preact/index.js';
import {useEffect,useState} from '../vendor/preact/hooks.js';
import {get,post} from './api.js';
import {ErrorLine} from './ui.js';
type Slot={id:number;owner_id:number;title:string;starts_at:string;ends_at:string;username:string;closed:boolean;booking_id:number|null};
type Booking=Slot&{slot_id:number;guest_id:number;guest_name:string;owner_name:string;note:string;status:string};
type Data={slots:Slot[];schedule:Slot[];bookings:Booking[]};
const when=(s:Slot)=>`${new Date(s.starts_at).toLocaleString()} — ${new Date(s.ends_at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}`;
export function BookingPage({myId}:{myId:number}){
 const [data,setData]=useState<Data|null>(null),[tab,setTab]=useState('slots'),[error,setError]=useState<unknown>(null),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 const load=()=>get<Data>('/booking').then(setData);
 useEffect(()=>{let live=true;get<Data>('/booking').then(x=>{if(live)setData(x)},e=>{if(live)setError(e)});return()=>{live=false}},[]);
 const act=async(path:string,body?:unknown)=>{if(busy)return;setBusy(true);setError(null);setNotice('');try{await post(path,body);await load();setNotice('Сохранено')}catch(e){setError(e)}finally{setBusy(false)}};
 return <section class="discover"><header class="discover-hero"><div><span class="discover-eyebrow">MANGO BOOKING</span><h1>Запись и расписание</h1><p>Выберите свободное время или откройте свои часы для записи. Время показано в вашем часовом поясе.</p></div></header>
 <nav aria-label="Запись">{[['slots','Свободное время'],['bookings','Мои записи'],['schedule','Моё расписание']].map(([id,label])=><button class={tab===id?'primary':'ghost'} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>)}</nav>
 <ErrorLine error={error}/><p role="status">{notice}</p>{!data?<p>Загрузка…</p>:<>
 {tab==='schedule'&&<form class="discover-editor" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);void act('/booking/slots',{title:f.get('title'),starts_at:new Date(String(f.get('start'))).toISOString(),ends_at:new Date(String(f.get('end'))).toISOString()})}}><fieldset disabled={busy}><label>Название встречи<input name="title" required maxLength={160}/></label><label>Начало<input name="start" type="datetime-local" required/></label><label>Окончание<input name="end" type="datetime-local" required/></label><p>От 15 минут до 8 часов. Интервалы не должны пересекаться.</p><button type="submit" class="primary">Открыть время для записи</button></fieldset></form>}
 <div class="discover-grid">{tab==='bookings'?data.bookings.map(b=><article class="discover-card" key={b.id}><div class="discover-card-body"><h2>{b.title}</h2><p>{when(b)}</p><p>{b.owner_id===myId?'Гость: '+b.guest_name:'Организатор: '+b.owner_name}</p>{b.note&&<p>{b.note}</p>}<p>{b.status==='booked'?'Подтверждена':'Отменена'}</p>{b.status==='booked'&&<button disabled={busy} onClick={()=>void act('/booking/'+b.id+'/cancel')}>Отменить запись</button>}</div></article>):(tab==='schedule'?data.schedule:data.slots).map(s=><article class="discover-card" key={s.id}><div class="discover-card-body"><h2>{s.title}</h2><p>{when(s)}</p>{s.username&&<p>{s.username}</p>}{tab==='schedule'?<><p>{s.closed?'Закрыто':s.booking_id?'Занято':'Свободно'}</p>{!s.closed&&<button disabled={busy} onClick={()=>void act('/booking/slots/'+s.id+'/close')}>Закрыть интервал и отменить запись</button>}</>:s.owner_id===myId?<p>Ваш интервал</p>:<button class="primary" disabled={busy} onClick={()=>void act('/booking/slots/'+s.id+'/reserve',{note:''})}>Записаться</button>}</div></article>)}</div>
 {(tab==='slots'?data.slots:tab==='schedule'?data.schedule:data.bookings).length===0&&<p>Пока нет записей.</p>}</>}
 </section>
}

import {h, Fragment} from "../vendor/preact/index.js";
import {useEffect, useRef, useState} from "../vendor/preact/hooks.js";
import {ApiError, del, get, post, put} from "./api.js";
import {useMe} from "./session.js";
import {ErrorLine, Loading} from "./ui.js";

const sections = {
  logins: ["Входы и IP", "Адрес сети, примерное место входа и устройство. Местоположение может отличаться при использовании VPN или мобильной сети."],
  search: ["Поиск", "Только сохранённые запросы общего поиска. Владелец аккаунта может отключить историю и удалить записи."],
  videos: ["Видео", "Последние позиции просмотра доступных обоим видео. Позиция плеера не показывает, сколько времени человек смотрел видео."],
  music: ["Музыка", "Одна запись на трек за день по UTC. Текущий трек виден при включённой трансляции и свежем сигнале плеера."]
} as const;
type Section=keyof typeof sections;
const media=["videos","music"] as const;
type Media=typeof media[number];
type Sharing=Record<Media,string|null>;
const events: Record<string,string> = {
  register:"Регистрация",login:"Вход",login_new_device:"Новое устройство",login_oidc:"Вход через Mango ID",
  login_mobile:"Mango ID · мобильное приложение",login_failed:"Неудачная попытка", "2fa_failed":"Неудачная проверка 2FA"
};
type Row = {at?:string;created_at?:string;type?:string;agent?:string;ip?:string;place?:string;
  title?:string;artist?:string;query?:string;position?:number;duration?:number;day?:string};
type Result={items:Row[];geo_available?:boolean;playing?:{title:string;artist:string;saved_at:string}};
type Review={id:string;expires_at:string;subject_id:number;scope:Section};
const service="/staff/private/reviews";
const sharing="/users/me/support-sharing";
const stamp=(v:string)=>new Date(v).toLocaleString("ru-RU",{dateStyle:"medium",timeStyle:"medium"});
const clock=(n=0)=>Math.floor(n/60)+":"+String(n%60).padStart(2,"0");
function device(ua="") {
  const system=["Android","iPhone","iPad","Windows","Macintosh","Linux"].find(key=>ua.includes(key));
  const browser=/Edg\//.test(ua)?"Edge":/Firefox\//.test(ua)?"Firefox":/Chrome\//.test(ua)?"Chrome":/Safari\//.test(ua)?"Safari":/okhttp/i.test(ua)?"Приложение":"";
  return [system,browser].filter(Boolean).join(" · ")||"Устройство неизвестно";
}

function ActivityRows({scope,result}:{scope:Section;result:Result}){
  const [filter,setFilter]=useState("");
  const [live,setLive]=useState(false);
  const track=result.playing;
  useEffect(()=>{
    if(!track)return;
    const ms=Date.parse(track.saved_at)+18000-Date.now();
    setLive(ms>0);
    const timer=setTimeout(()=>setLive(false),Math.max(ms,0));
    return ()=>clearTimeout(timer);
  },[track]);
  const visible=result.items.filter(row=>[row.query,row.title,row.artist,row.ip,row.place,row.agent,events[row.type||""],row.day]
    .some(value=>value?.toLowerCase().includes(filter.toLowerCase().trim()))||!filter.trim());
  return <>
    {scope==="logins"&&!result.geo_available&&<p class="muted">Город недоступен. Локальная база GeoIP не подключена.</p>}
    {scope==="music"&&<p class="activity-now">{live&&track
      ?<>Играло на момент проверки · <strong dir="auto">{track.artist} — {track.title}</strong> · {stamp(track.saved_at)}</>
      :"Свежих данных о текущем треке нет."}</p>}
    {result.items.length>0&&<label>Фильтр по загруженным записям
      <input type="search" autoComplete="off" value={filter} onInput={e=>setFilter(e.currentTarget.value)}/></label>}
    <p class="muted" role="status">{result.items.length?"Показано "+visible.length+" из "+result.items.length:"Доступных записей нет."}</p>
    <ol class="activity-records">{visible.map((row,i)=><li key={i}>
      {scope==="logins"?<>
        <strong>{events[row.type||""]||"Вход"}</strong>
        <span><bdi>{row.ip||"IP не записан"}</bdi> · {row.place||"Место неизвестно"}</span>
        <span>{device(row.agent)}</span>
        {row.agent&&<details><summary>Сведения клиента</summary><bdi>{row.agent}</bdi></details>}
      </>:scope==="videos"?<>
        <strong dir="auto">{row.title||"Видео"}</strong>
        <span>Позиция {clock(row.position)}{row.duration?" из "+clock(row.duration):""}</span>
      </>:scope==="music"?<strong dir="auto">{row.artist} — {row.title}</strong>:<strong dir="auto">{row.query}</strong>}
      <small>{row.day?row.day.split("-").reverse().join(".")+" UTC":stamp(row.at||row.created_at||"")}</small>
    </li>)}</ol>
  </>;
}

export function StaffActivity({id}:{id:number}){
  const actor=useMe();
  const allowed=(Object.keys(sections) as Section[]).filter(k=>actor?.permissions?.includes("private."+k+".read"));
  if(actor?.role!=="admin"||!actor.permissions?.includes("users.read")||!allowed.length||actor.id===id)return null;
  return <ActivityPanel key={actor.id+"-"+id+"-"+allowed.join()} id={id} allowed={allowed}/>;
}
function ActivityPanel({id,allowed}:{id:number;allowed:Section[]}){
  const [scope,setScope]=useState<Section|null>(null);
  const [reason,setReason]=useState("");
  const [review,setReview]=useState<Review|null>(null);
  const [result,setResult]=useState<Result|null>(null);
  const [error,setError]=useState<unknown>(null);
  const [busy,setBusy]=useState(false);
  const active=useRef<Review|null>(null),version=useRef(0);
  function release(){
    version.current++;
    const r=active.current;
    active.current=null;
    if(r)void del(service+"/"+r.id).catch(()=>{});
  }
  function clear(next:Section|null=null){
    release();setResult(null);setReview(null);setScope(next);setBusy(false);setError(null);setReason("");
  }
  useEffect(()=>{
    const hide=()=>{if(document.hidden)clear()};
    const leave=()=>clear();
    window.addEventListener("pagehide",leave);
    document.addEventListener("visibilitychange",hide);
    return ()=>{window.removeEventListener("pagehide",leave);document.removeEventListener("visibilitychange",hide);release()};
  },[]);
  useEffect(()=>{
    if(!review)return;
    const timeout=setTimeout(()=>{clear();setError(new Error("Срок просмотра истёк."))},Math.max(0,Date.parse(review.expires_at)-Date.now()));
    const controller=new AbortController();
    let checking=false;
    const timer=setInterval(async()=>{
      if(checking||active.current!==review)return;
      checking=true;
      try{await get(service+"/"+review.id+"/access/"+review.scope,controller.signal)}
      catch{
        if(active.current===review){
          clear();setError(new Error("Доступ не подтверждён. Просмотр закрыт."));
        }
      }finally{checking=false}
    },15000);
    return ()=>{clearTimeout(timeout);clearInterval(timer);controller.abort()};
  },[review]);
  async function read(){
    if(!scope||busy)return;
    const seq=++version.current;
    setBusy(true);setError(null);setResult(null);
    try{
      const r=active.current||await post<Review>(service,{subject_id:id,scope,reason:reason.trim()});
      if(seq!==version.current){void del(service+"/"+r.id).catch(()=>{});return}
      active.current=r;
      if(r.subject_id!==id||r.scope!==scope||!(Date.parse(r.expires_at)>Date.now()))throw Error("Просмотр недоступен");
      setReview(r);setReason("");
      const data=await get<Result>(service+"/"+r.id+"/"+scope);
      if(seq===version.current&&Date.parse(r.expires_at)>Date.now())setResult(data);
    }catch(e){
      if(seq===version.current){
        clear(scope);
        setError(e instanceof ApiError&&e.code==="sharing_required"
          ?new Error("Нужно разрешение пользователя в разделе «Настройки → Приватность → Помощь с видео и музыкой»."):e);
      }
    }finally{if(seq===version.current)setBusy(false)}
  }
  return <section class="sn-activity" aria-label="Активность пользователя">
    <h3>Активность пользователя</h3>
    <p class="muted">До 100 записей за 30 дней. Для каждого раздела укажите основание. Просмотр фиксируется в журнале.</p>
    <div class="activity-picker">{allowed.map(k=><button key={k} class="ghost" type="button"
      aria-pressed={scope===k} onClick={()=>clear(k===scope?null:k)}>{sections[k][0]}</button>)}</div>
    {scope&&<p>{sections[scope][1]}</p>}
    <ErrorLine error={error}/>
    {scope&&!review&&<form onSubmit={e=>{e.preventDefault();void read()}}>
      <label>Основание просмотра<textarea autoComplete="off" value={reason} disabled={busy} required minLength={10}
        maxLength={1000} placeholder="Номер обращения и причина без личных данных" onInput={e=>setReason(e.currentTarget.value)}/></label>
      <button class="primary" type="submit" disabled={busy||reason.trim().length<10}>Открыть записи</button>
    </form>}
    {review&&<><div class="activity-picker">
      <button class="ghost" type="button" disabled={busy} onClick={()=>void read()}>Обновить записи</button>
      <button class="ghost" type="button" onClick={()=>clear()}>Закрыть просмотр</button>
    </div><small>Доступ до {stamp(review.expires_at)}. При смене вкладки браузера данные скроются.</small></>}
    {busy&&<Loading/>}
    {result&&scope&&<ActivityRows result={result} scope={scope}/>}
  </section>;
}

export function ActivitySharing(){
  const user=useMe();
  return user?<SharingForm key={user.id}/>:null;
}
function SharingForm(){
  const [state,setState]=useState<Sharing|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState<unknown>(null);
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{
    const controller=new AbortController();
    void get<Sharing>(sharing,controller.signal).then(setState,e=>{if(!controller.signal.aborted)setError(e)});
    const timer=setInterval(()=>setNow(Date.now()),5000);
    return ()=>{clearInterval(timer);controller.abort()};
  },[]);
  async function change(scope:Media,enabled:boolean){
    if(enabled&&!confirm("Разрешить уполномоченным администраторам просмотр раздела «"+sections[scope][0]+"» на 30 минут?"))return;
    setBusy(true);setError(null);
    try{setState(await put<Sharing>(sharing,{scope,enabled}));setNow(Date.now())}
    catch(e){setError(e)}finally{setBusy(false)}
  }
  return <section class="sn-activity">
    <h2>Помощь с видео и музыкой</h2>
    <p>При обращении в поддержку можно на 30 минут открыть администраторам до 100 записей за последние 30 дней. Доступ можно отозвать в любой момент. Каждое обращение к данным записывается в журнал.</p>
    <p class="muted">Для видео видны названия и позиции просмотра. Для музыки — треки по дням и текущая композиция при включённой трансляции.</p>
    <ErrorLine error={error}/>
    {state&&media.map(k=>{
      const until=state[k],active=until!==null&&Date.parse(until)>now;
      return <div key={k} class="activity-grant">
        <div><strong>{sections[k][0]}</strong><small>{active?"Разрешено до "+stamp(until):"Доступ закрыт"}</small></div>
        <button type="button" class="ghost" disabled={busy} onClick={()=>void change(k,!active)}>{active?"Отозвать доступ":"Разрешить на 30 минут"}</button>
      </div>
    })}
  </section>;
}

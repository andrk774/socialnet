import {suggest} from "./trail-guide.js";
import { h } from "../vendor/preact/index.js";
import { useState, useEffect } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { useLoad, ErrorLine } from "./ui.js";
import { translate as t, useLocale } from "./i18n.js";

type Meeting=Parameters<typeof suggest>[0][number];
const changed="sn-reminder";
export function Calendar({community,due=false}:{community?:number;due?:boolean}){
  const locale=useLocale();
  const path=due?"/events/due":community?`/communities/${community}/events`:"/events";
  const [items,setItems]=useState<Meeting[]>([]);
  const [error,setError]=useState<unknown>(null);
  useEffect(()=>{
    let seq=0;
    setItems([]);
    async function reload(){
      if(document.hidden)return;
      const request=++seq;
      try{
        const data=await get<{items:Meeting[]}>(path);
        if(request===seq){setItems(data.items??[]);setError(null);}
      }catch(e){if(request===seq){setItems([]);setError(e);}}
    }
    void reload();
    const timer=window.setInterval(reload,60000);
    document.addEventListener("visibilitychange",reload);
    window.addEventListener(changed,reload);
    return ()=>{seq++;clearInterval(timer);document.removeEventListener("visibilitychange",reload);window.removeEventListener(changed,reload);};
  },[path]);
  if(due&&!items.length)return null;
  const day=(e:Meeting)=>new Date(e.starts_at).toLocaleDateString(locale,{dateStyle:"full"});
  return <section class="card" aria-live="polite">
    <h2>{t(due?"calendar.soon":community?"calendar.group":"calendar.mine")}</h2>
    <ErrorLine error={error}/>
    {!due&&items.length>0&&<EventGuide items={items}/>}
    {!items.length&&!error&&<p>{t("calendar.empty")}</p>}
    {items.map((e,i)=><div key={e.id}>
      {(!i||day(items[i-1])!==day(e))&&<h3>{day(e)}</h3>}
      <a href={"/events/"+e.id}><time dateTime={e.starts_at}>{new Date(e.starts_at).toLocaleTimeString(locale,{timeStyle:"short"})}</time> · {e.title}</a>
    </div>)}
  </section>;
}

export function Reminder({id}:{id:number}){
  useLocale();
  const path=`/events/${id}/reminder`;
  const data=useLoad(()=>get<{minutes:number}>(path),[path]);
  const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
  async function save(minutes:number){
    setBusy(true);setError(null);
    try{await put(path,{minutes});data.reload();window.dispatchEvent(new Event(changed));}
    catch(e){setError(e);}finally{setBusy(false);}
  }
  const value=data.data?.minutes;
  return <div>
    <ErrorLine error={error||data.error}/>
    {value!==undefined&&<label>{t("calendar.before")} <select disabled={busy} value={value} onChange={e=>void save(+e.currentTarget.value)}>
      {[...new Set([0,5,15,30,60,120,1440,10080,value])].sort((a,b)=>a-b).map(n=><option value={n}>{n||t("calendar.off")}</option>)}
    </select></label>}
  </div>;
}
function EventGuide({items}:{items:Meeting[]}){
 const [words,find]=useState(""),[day,when]=useState(""),[kind,type]=useState(""),[places,group]=useState(0),[free,avoid]=useState(false);
 const results=suggest(items,{words,day,places,free,kind});
 return <details data-trip="suggest">
  <summary><b>Подобрать событие</b> · {results.length} из {items.length}</summary>
  <p>Подбор по открытому календарю. Выше идут совпадения в названии, затем ближайшие события. Занятость учитывает отметки «Иду». Без времени окончания считаем встречу часовой.</p>
  <label>Место, интерес или сообщество<input type="search" maxLength={150} placeholder="Например, озеро, музыка" value={words} onInput={e=>find(e.currentTarget.value)}/></label>
  <label>Тип события<select value={kind} onChange={e=>type(e.currentTarget.value)}><option value="">Любой</option><option value="hike">Поход</option><option value="event">Встреча</option></select></label>
  <label>Когда<input type="date" value={day} onInput={e=>when(e.currentTarget.value)}/></label>
  <label>Мест для группы<select value={places} onChange={e=>group(+e.currentTarget.value)}>{[0,1,2,3,4,5,6,8,10].map(n=><option value={n}>{n||"Неважно"}</option>)}</select></label>
  <label><input type="checkbox" checked={free} onChange={e=>avoid(e.currentTarget.checked)}/> Без совпадений по времени</label>
  <button type="button" onClick={()=>{find("");when("");type("");group(0);avoid(false)}}>Сбросить подбор</button>
  {!results.length&&<p>Попробуйте другую дату или меньше условий.</p>}
  {results.map(({e,overlap,hits})=><article key={e.id}>
   <a href={"/events/"+e.id}>{e.title}</a> · {new Date(e.starts_at).toLocaleString("ru",{dateStyle:"medium",timeStyle:"short"})}
   <p>{[e.place,hits.length?"Совпало · "+hits.join(", "):"",e.capacity!=null?"Мест · "+Math.max(0,e.capacity-(e.going_count||0)):"",overlap?"Есть пересечение с вашей встречей":""].filter(Boolean).join(" · ")}</p>
  </article>)}
 </details>
}

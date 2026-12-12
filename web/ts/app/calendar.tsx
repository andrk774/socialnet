import { h } from "../vendor/preact/index.js";
import { useState, useEffect } from "../vendor/preact/hooks.js";
import { get, put } from "./api.js";
import { useLoad, ErrorLine } from "./ui.js";
import { translate as t, useLocale } from "./i18n.js";

interface Meeting {id:number;title:string;starts_at:string}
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

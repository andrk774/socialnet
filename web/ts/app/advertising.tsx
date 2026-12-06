import { h, Fragment } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { get, post, put } from "./api.js";
import { ErrorLine, Loading } from "./ui.js";
import { useMe } from "./session.js";

interface Settings { enabled:boolean; cpm_kopecks:number; mode:"test" }
interface Campaign { target_city:string; id:number; title:string; body:string; target_url:string; advertiser:string; budget_kopecks:number; cpm_kopecks:number; spent_milli_kopecks:number; impressions:number; clicks:number; starts_at:string; ends_at:string; status:string; review_note:string; owner_id:number }
const status:Record<string,string>={draft:"Черновик",pending:"На модерации",active:"Одобрена",paused:"Приостановлена",rejected:"Отклонена"};
const money=(kopecks:number)=>new Intl.NumberFormat("ru-RU",{style:"currency",currency:"RUB",maximumFractionDigits:2}).format(kopecks/100);
const localTime=(d:Date)=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);

export function AdvertisingPage({staff=false}:{staff?:boolean}) {
 const me=useMe();
 const [settings,setSettings]=useState<Settings|null>(null);
 const [items,setItems]=useState<Campaign[]>([]);
 const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const [ready,setReady]=useState(false),[editing,setEditing]=useState<Campaign|null>(null),[formKey,setFormKey]=useState(0);
 const [note,setNote]=useState<Record<number,string>>({});
 const prefix=staff?"/mod/ads":"/ads";
 async function load(){const [s,list]=await Promise.all([get<Settings>("/ads/settings"),get<{items:Campaign[]}>(prefix+"/campaigns")]);setSettings(s);setItems(list.items);setReady(true);}
 useEffect(()=>{load().catch(setError);},[staff]);
 async function action(c:Campaign,act:string){setBusy(true);setError(null);try{await post(`${prefix}/campaigns/${c.id}/action`,{action:act,note:note[c.id]||""});await load();}catch(e){setError(e);}finally{setBusy(false);}}
 async function save(e:SubmitEvent){e.preventDefault();const form=e.currentTarget as HTMLFormElement;const f=new FormData(form);setBusy(true);setError(null);try{
  const body={target_city:f.get("target_city"),title:f.get("title"),body:f.get("body"),advertiser:f.get("advertiser"),target_url:f.get("target_url"),budget_kopecks:Math.round(Number(f.get("budget"))*100),starts_at:new Date(String(f.get("start"))).toISOString(),ends_at:new Date(String(f.get("end"))).toISOString()};
  if(editing)await put(`/ads/campaigns/${editing.id}`,body);else await post("/ads/campaigns",body);
  setEditing(null);setFormKey(n=>n+1);await load();
 }catch(e){setError(e);}finally{setBusy(false);}}
 const total=items.reduce((v,c)=>({views:v.views+c.impressions,clicks:v.clicks+c.clicks,spent:v.spent+c.spent_milli_kopecks}),{views:0,clicks:0,spent:0});
 return <section class="ads-page">
  <header class="ads-heading"><div><span class="ads-badge">Тестовый режим · без списаний</span><h1>{staff?"Модерация рекламы":"Кабинет рекламодателя"}</h1><p>Кампании, показы в ленте и понятная статистика.</p></div>{!staff&&(me?.role==="admin"||me?.role==="moderator")&&<a class="link" href="/admin?tab=ads">Модерация →</a>}</header>
  <p class="ads-disclosure">Деньги и монеты из кошелька не списываются. Расход рассчитывается по тестовому тарифу CPM. Можно выбрать город из профиля аудитории. Пустой город означает показ всем; скрытые данные не используются.</p>
  <ErrorLine error={error}/>
  {!ready&&!error&&<Loading/>}
  {settings&&<div class="ads-tariff"><strong>{settings.enabled?"Показ тестовой рекламы включён":"Показ рекламы выключен"}</strong><span>Текущий тестовый тариф: {money(settings.cpm_kopecks)} за 1000 показов</span></div>}
  {staff&&me?.role==="admin"&&settings&&<form class="ads-settings" onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);setBusy(true);setError(null);try{await put("/admin/ads/settings",{enabled:f.has("enabled"),cpm_kopecks:Math.round(Number(f.get("cpm"))*100)});await load();}catch(x){setError(x);}finally{setBusy(false);}}}>
   <label><input name="enabled" type="checkbox" defaultChecked={settings.enabled}/> Показывать тестовые объявления</label><label>Тестовый CPM, ₽<input name="cpm" type="number" min="0" max="100000" step="0.01" defaultValue={settings.cpm_kopecks/100} required/></label><button class="primary" disabled={busy}>Сохранить тариф</button><small>Новый тариф применяется при отправке черновика на модерацию. У действующих кампаний тариф сохраняется.</small>
  </form>}
  <div class="ads-metrics"><div><span>Показы</span><strong>{total.views}</strong></div><div><span>Клики</span><strong>{total.clicks}</strong></div><div><span>CTR</span><strong>{total.views?(100*total.clicks/total.views).toFixed(2):"0"}%</strong></div><div><span>Тестовый расход</span><strong>{money(total.spent/1000)}</strong></div></div>
  {!staff&&<details class="ads-create" open={!!editing} key={formKey}><summary>{editing?"Редактирование кампании":"+ Новая кампания"}</summary><form onSubmit={save} class="ads-form">
   <label>Заголовок<input name="title" maxLength={80} required defaultValue={editing?.title||""}/></label>
   <label>Текст объявления<textarea name="body" maxLength={500} required rows={3} defaultValue={editing?.body||""}/></label>
   <label>Рекламодатель<input name="advertiser" maxLength={120} required defaultValue={editing?.advertiser||""}/></label>
   <label>HTTPS-ссылка<input name="target_url" type="url" pattern="https://.*" maxLength={2048} required placeholder="https://example.com" defaultValue={editing?.target_url||""}/></label>
   <label>Город аудитории<input name="target_city" maxLength={100} placeholder="Все города" defaultValue={editing?.target_city||""}/></label>
   <label>Тестовый бюджет, ₽<input name="budget" type="number" min="0.01" max="10000000" step="0.01" required defaultValue={editing?editing.budget_kopecks/100:1000}/></label>
   <div class="ads-dates"><label>Начало<input name="start" type="datetime-local" required defaultValue={localTime(editing?new Date(editing.starts_at):new Date())}/></label><label>Окончание<input name="end" type="datetime-local" required defaultValue={localTime(editing?new Date(editing.ends_at):new Date(Date.now()+7*86400000))}/></label></div>
   <small>После сохранения отправьте кампанию на модерацию. Объявление появится только после одобрения и в указанный период.</small><button class="primary" disabled={busy}>Сохранить черновик</button>{editing&&<button type="button" onClick={()=>{setEditing(null);setFormKey(n=>n+1)}}>Отмена</button>}
  </form></details>}
  {ready&&!items.length&&<div class="ads-empty"><h2>Здесь появятся кампании</h2><p>{staff?"Объявления от рекламодателей будут доступны для проверки здесь.":"Создайте первое объявление, задайте срок и отправьте на проверку."}</p></div>}
  <div class="ads-campaigns">{items.map(c=><article class="ads-campaign" key={c.id}>
   <header><span class={`ads-status ads-${c.status}`}>{status[c.status]||c.status}</span><small>№{c.id}{new Date(c.ends_at)<new Date()?" · срок завершён":""}{c.spent_milli_kopecks+c.cpm_kopecks>c.budget_kopecks*1000?" · бюджет исчерпан":""}</small></header>
   <div class="ads-preview"><small>Тестовая реклама · {c.advertiser}</small><h2>{c.title}</h2><p>{c.body}</p><a href={c.target_url} target="_blank" rel="noopener noreferrer">Открыть ссылку ↗</a></div>
   <dl><div><dt>Период</dt><dd>{new Date(c.starts_at).toLocaleDateString("ru")} — {new Date(c.ends_at).toLocaleDateString("ru")}</dd></div><div><dt>Тариф за 1000 показов</dt><dd>{money(c.cpm_kopecks)}</dd></div><div><dt>Бюджет / тестовый расход</dt><dd>{money(c.budget_kopecks)} / {money(c.spent_milli_kopecks/1000)}</dd></div><div><dt>Показы / клики / CTR</dt><dd>{c.impressions} / {c.clicks} / {c.impressions?(100*c.clicks/c.impressions).toFixed(2):"0"}%</dd></div></dl>
   {c.review_note&&<p class="ads-review">Комментарий модератора: {c.review_note}</p>}
   <div class="ads-actions">{!staff&&<>
    {(c.status==="draft"||c.status==="rejected")&&<button disabled={busy} onClick={()=>{setEditing(c);setFormKey(n=>n+1);}}>Редактировать</button>}
    {c.status==="draft"&&<button class="primary" disabled={busy||!settings?.cpm_kopecks} onClick={()=>action(c,"submit")}>На модерацию</button>}
    {c.status==="active"&&<button disabled={busy} onClick={()=>action(c,"pause")}>Приостановить</button>}
    {c.status==="paused"&&<button disabled={busy} onClick={()=>action(c,"resume")}>Возобновить</button>}
   </>}{staff&&<>
    <label>Комментарий<input value={note[c.id]||""} maxLength={1000} onInput={e=>setNote({...note,[c.id]:e.currentTarget.value})}/></label>
    {c.status==="pending"&&<button class="primary" disabled={busy||c.owner_id===me?.id} onClick={()=>action(c,"approve")}>Одобрить</button>}
    {["pending","active","paused"].includes(c.status)&&<button disabled={busy||!note[c.id]?.trim()} onClick={()=>action(c,"reject")}>Отклонить / остановить</button>}
   </>}</div>
  </article>)}</div>
 </section>;
}

interface Delivery { token:string; title:string; body:string; target_url:string; advertiser:string }
export function AdvertisementSlot() {
 const [ad,setAd]=useState<Delivery|null>(null);const ref=useRef<HTMLElement>(null);const seen=useRef(false);
 useEffect(()=>{let alive=true;post<Delivery|null>("/ads/serve").then(v=>{if(alive)setAd(v)}).catch(()=>{});return()=>{alive=false}},[]);
 useEffect(()=>{
  if(!ad||!ref.current)return;
  let timer:number|undefined,visible=false,stopped=false,pending=false;
  function cancel(){window.clearTimeout(timer);timer=undefined;}
  function check(){cancel();if(!visible||document.hidden||seen.current||pending||stopped)return;timer=window.setTimeout(()=>{pending=true;post("/ads/events",{token:ad!.token,kind:"impression"}).then(()=>{seen.current=true}).catch(()=>{}).finally(()=>{pending=false})},1100)}
  const observer=new IntersectionObserver(entries=>{visible=entries.some(e=>e.isIntersecting&&e.intersectionRatio>=.5);check()},{threshold:[0,.5,1]});observer.observe(ref.current);document.addEventListener("visibilitychange",check);
  return()=>{stopped=true;cancel();observer.disconnect();document.removeEventListener("visibilitychange",check)};
 },[ad]);
 if(!ad)return null;
 return <aside class="ads-feed-card" ref={ref} aria-label="Тестовая реклама"><small>Тестовая реклама · {ad.advertiser}</small><h2>{ad.title}</h2><p>{ad.body}</p><a class="primary" href={ad.target_url} target="_blank" rel="noopener noreferrer" onClick={()=>{if(seen.current)void post("/ads/events",{token:ad.token,kind:"click"}).catch(()=>{})}}>Подробнее ↗</a></aside>;
}

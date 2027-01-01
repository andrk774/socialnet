import { celebrate } from "./socialmotion.js";
import {h,Fragment} from "../vendor/preact/index.js";
import {useEffect,useState} from "../vendor/preact/hooks.js";
import {get,put,post,type FeedPreferencesData as Preferences} from "./api.js";
import {ErrorLine,useLoad} from "./ui.js";


type Community={id:number;slug:string;name:string;description:string;members_count:number};
const topics=["музыка","путешествия","технологии","игры","спорт","фото","кино","книги","карьера"];
export function FeedWelcome({onSaved,empty}:{onSaved:()=>void;empty:boolean}){
 const [prefs,setPrefs]=useState<Preferences>(),[selected,setSelected]=useState<string[]>([]),[news,setNews]=useState(false),[communities,setCommunities]=useState<Community[]>([]),[joined,setJoined]=useState<number[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[open,setOpen]=useState(false),[saved,setSaved]=useState(false);
 useEffect(()=>{let alive=true;void Promise.all([get<Preferences>("/feed/preferences"),get<{enabled:boolean}>("/feed/news/preferences"),get<{items:Community[]}>("/discover/communities")]).then(([p,n,c])=>{if(!alive)return;setPrefs(p);setSelected(p.topics);setOpen(!p.onboarding_done&&!p.topics.length);setNews(n.enabled);setCommunities(c.items)},e=>{if(alive)setError(e)});return()=>{alive=false}},[]);
 async function save(){if(!prefs||busy)return;setBusy(true);setError(null);try{const updated={...prefs,topics:selected,hidden_topics:prefs.hidden_topics.filter(tag=>!selected.includes(tag)),
    reduced_topics:prefs.reduced_topics?.filter(tag=>!selected.includes(tag))};
    await put("/feed/preferences",updated);setPrefs(updated);const n=await get<Record<string,unknown>>("/feed/news/preferences");await put("/feed/news/preferences",{...n,enabled:news});setSaved(true);setOpen(false);window.dispatchEvent(new Event("sn-news-preferences"));onSaved()}catch(e){setError(e)}finally{setBusy(false)}}
 async function join(id:number){if(busy)return;setBusy(true);setError(null);try{await post(`/communities/${id}/join`);celebrate("subscriptions");setJoined(old=>[...old,id]);onSaved()}catch(e){setError(e)}finally{setBusy(false)}}
 return <section class="feed-welcome"><div class="welcome-heading"><div><strong>{prefs&&!prefs.onboarding_done?"Соберите свою ленту":"Ваши интересы"}</strong><small>{saved?"Настройки сохранены": "Темы, сообщества и новости, которые выбираете вы"}</small></div><button class="ghost" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?"Свернуть":"Настроить"}</button></div><ErrorLine error={error}/>{open&&prefs&&<div class="welcome-body"><h2>Что вам интересно?</h2><div class="interest-chips">{[...new Set([...topics,...selected])].map(t=><button aria-pressed={selected.includes(t)} onClick={()=>setSelected(old=>old.includes(t)?old.filter(x=>x!==t):[...old,t])}>{t}</button>)}</div><label class="news-check"><input type="checkbox" checked={news} onChange={e=>setNews(e.currentTarget.checked)}/>Показывать «Новости с ИИ» в моей ленте</label><button class="primary" disabled={busy} onClick={()=>void save()}>{busy?"Сохраняем…":"Сохранить интересы"}</button></div>}
 {(empty||open)&&<div class="welcome-body">
 <Discovery empty={empty}/>
 {communities.length>0&&<><h2>Сообщества для знакомства</h2><p class="muted">Открытые сообщества с учётом сохранённых интересов и числа участников.</p><div class="welcome-communities">{communities.slice(0,open?6:3).map(c=><article key={c.id}><a href={`/c/${c.slug}`}><span class="community-monogram" aria-hidden="true">{c.name[0]}</span><strong>{c.name}</strong></a><small>{c.members_count} участников</small><button class="ghost" disabled={busy||joined.includes(c.id)} onClick={()=>void join(c.id)}>{joined.includes(c.id)?"Вы подписаны":"Подписаться"}</button></article>)}</div></>}</div>}</section>;
}

interface Selection {
  popular:{id:number;title:string;reactions:number;comments:number}[];
  authors:{name:string;username:string;posts:number}[];
}
function Discovery({empty}:{empty:boolean}){
  const results=useLoad(()=>get<Selection>("/feed/discover"),[]);
  const {popular=[],authors=[]}=results.data??{};
  return <div class="feed-discovery">
    {empty&&popular.length>0&&<>
      <h2>Популярное за неделю</h2>
      <small>Открытые записи из других лент по числу реакций и комментариев</small>
      {popular.map(p=><a class="discovery-link" key={p.id} href={`/p/${p.id}`}>
        <strong>{p.title}</strong><small>Реакции · {p.reactions}　Комментарии · {p.comments}</small>
      </a>)}
    </>}
    {authors.length>0&&<>
      <h2>Авторы для вас</h2>
      <div class="discovery-authors">{authors.map(a=><a key={a.username} href={`/u/${encodeURIComponent(a.username)}`}>
        <strong>{a.name||"@"+a.username}</strong>
        <small>@{a.username} · Записей за месяц — {a.posts}</small>
      </a>)}</div>
    </>}
    {results.error?<button class="link" onClick={results.reload}>Повторить загрузку рекомендаций</button>:null}
    {empty&&<a href="/search">Найти людей и сообщества →</a>}
  </div>;
}

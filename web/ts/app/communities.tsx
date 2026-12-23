import { celebrate } from "./socialmotion.js";
import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { Page, get, post } from "./api.js";
import { Empty, ErrorLine, Loading, useLoad } from "./ui.js";
import { useMe } from "./session.js";
import { translate as t, useLocale } from "./i18n.js";
import { catalog } from "./i18n-catalog.js";
import { Icon } from "./shellparts.js";

interface Community { id:number;name:string;slug:string;description:string;my_role:string;visibility:string;members_count:number }
export function rememberCommunity(c: Community,userId:number) {
  try {const key=`sn-communities-${userId}`;const old=JSON.parse(localStorage.getItem(key)??"[]");localStorage.setItem(key,JSON.stringify([c,...(Array.isArray(old)?old:[]).filter((x:Community)=>x.id!==c.id)].slice(0,6)));}catch{}
}
const templates = ["club", "school", "company"] as const;
type Template = typeof templates[number] | "";
const emptyCommunity = {name:"", slug:"", description:"", visibility:"open"};

export function CommunitiesPage() {
  const locale = useLocale();
  const [template, setTemplate] = useState<Template>("");
  const [descriptionEdited, setDescriptionEdited] = useState(false);
  function chooseTemplate(next: Template) {
    setTemplate(next);
    setF(prev => ({...prev,
      description: descriptionEdited ? prev.description : next ? catalog[`createGroup.${next}.about`][locale] : "",
      visibility: next === "school" || next === "company" ? "closed" : prev.visibility
    }));
  }
  const me=useMe();
  const invites=useLoad(()=>get<{items:Community[]}>("/community-invitations"),[]);
  const list=useLoad(async()=>{const all:Community[]=[];let cursor:number|null=null;do{const p:Page<Community>=await get(`/communities?limit=50${cursor?`&after=${cursor}`:""}`);all.push(...p.items);cursor=p.next_cursor;}while(cursor);return all;},[]);
  const popular=useLoad(()=>get<{items:Community[]}>("/communities/popular"),[]);
  const [q,setQ]=useState("");const [search,setSearch]=useState<Community[]|null>(null);const [searching,setSearching]=useState(false);
  const [managed,setManaged]=useState(false);const [error,setError]=useState<unknown>(null);const [busy,setBusy]=useState(false);
  const [recent,setRecent]=useState<Community[]>(()=>{try{const v=JSON.parse(localStorage.getItem(`sn-communities-${me?.id}`)??"[]");return Array.isArray(v)?v.filter(c=>typeof c?.slug==="string"&&typeof c?.name==="string"):[];}catch{return [];}});
  const [f,setF]=useState(emptyCommunity);const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{let active=true;setSearch(null);setError(null);if(q.trim().length<2){setSearching(false);return;}setSearching(true);const timer=setTimeout(()=>{get<{items:Community[]}>(`/search?type=communities&limit=50&q=${encodeURIComponent(q.trim())}`).then(r=>{if(active)setSearch(r.items);},e=>{if(active)setError(e);}).finally(()=>{if(active)setSearching(false);});},300);return()=>{active=false;clearTimeout(timer);};},[q]);
  async function create(e:Event){e.preventDefault();if(busy)return;setBusy(true);setError(null);try{await post("/communities",template ? {...f,template,template_locale:locale} : f);
    setF(emptyCommunity);setTemplate("");setDescriptionEdited(false);dialog.current?.close();list.reload();popular.reload();}catch(e){setError(e);}finally{setBusy(false);}}
  async function join(c:Community){if(busy)return;setBusy(true);setError(null);try{await post(`/communities/${c.id}/join`);celebrate("subscriptions");list.reload();popular.reload();}catch(e){setError(e);}finally{setBusy(false);}}
  const mine=list.data??[];const admins=mine.filter(c=>["owner","admin","editor"].includes(c.my_role));const items=q.trim().length>=2?(search??[]):managed?admins:mine;
  function card(c:Community,compact=false){return <div class="community-tile" key={c.id}><a class="community-avatar" href={`/c/${encodeURIComponent(c.slug)}`} aria-label={c.name}>{c.name.slice(0,1).toUpperCase()}</a><a class="community-description" href={`/c/${encodeURIComponent(c.slug)}`}><strong>{c.name}</strong><span class="muted">{compact?`${c.members_count} участников`:c.visibility==="closed"?"Закрытое сообщество":c.description||`${c.members_count} участников`}</span></a>{compact&&!c.my_role&&<button disabled={busy} aria-label={`Вступить в ${c.name}`} onClick={()=>join(c)}><Icon name="plus"/></button>}</div>;}
  return <section class="community-directory"><div class="community-main"><ErrorLine error={invites.error}/>{!!invites.data?.items.length&&<section class="library-panel"><h2>Приглашения в сообщества</h2>{invites.data.items.map(c=><article class="community-tile"><a href={`/c/${c.slug}`}>{c.name}</a><button onClick={()=>post(`/communities/${c.id}/invitation`,{accept:true}).then(()=>{invites.reload();list.reload()},setError)}>Принять</button><button onClick={()=>post(`/communities/${c.id}/invitation`,{accept:false}).then(invites.reload,setError)}>Отклонить</button></article>)}</section>}<h1 class="sr-only">Сообщества</h1><div class="library-panel"><label class="community-search"><Icon name="search"/><input type="search" placeholder="Поиск сообществ" aria-label="Поиск сообществ" maxLength={64} value={q} onInput={e=>setQ((e.target as HTMLInputElement).value)}/></label>{q.length===1&&<p class="muted">Введите не менее двух символов.</p>}</div>
    {recent.length>0&&<section class="library-panel"><div class="library-toolbar"><h2>Недавно посещали</h2><button aria-label="Очистить недавно посещённые" onClick={()=>{setRecent([]);try{localStorage.removeItem(`sn-communities-${me?.id}`);}catch{}}}>×</button></div><div class="community-recent">{recent.map(c=><a href={`/c/${encodeURIComponent(c.slug)}`}><span class="community-avatar">{c.name.slice(0,1)}</span><span>{c.name}</span></a>)}</div></section>}
    <section class="library-panel"><nav class="library-tabs" aria-label="Мои сообщества"><button aria-pressed={!managed} onClick={()=>{setManaged(false);setQ("");}}>Все сообщества {mine.length}</button><button aria-pressed={managed} onClick={()=>{setManaged(true);setQ("");}}>Управляемые {admins.length}</button></nav><ErrorLine error={error||list.error}/>{searching||!list.data&&!list.error?<Loading/>:items.length?<div class="community-grid">{items.map(c=>card(c))}</div>:<Empty>{q.trim().length>=2?"Сообщества не найдены.":managed?"Вы пока не управляете сообществами.":"Найдите сообщество или создайте своё."}</Empty>}</section>
    </div><aside class="community-side"><div class="library-panel"><button class="primary" onClick={()=>dialog.current?.showModal()}>{t("createGroup.title")}</button><a class="community-events" href="/hikes">Мероприятия и походы →</a></div><section class="library-panel"><h2>Популярное</h2><ErrorLine error={popular.error}/>{popular.data?popular.data.items.length?popular.data.items.map(c=>card(c,true)):<Empty>Открытых сообществ пока нет.</Empty>:!popular.error&&<Loading/>}</section></aside>
    <dialog class="music-dialog community-create" ref={dialog} aria-labelledby="community-create-title">
      <form onSubmit={create} class="stack">
        <h2 id="community-create-title">{t("createGroup.title")}</h2>
        <label>{t("createGroup.preset")}
          <select disabled={busy} value={template} onChange={e=>chooseTemplate((e.target as HTMLSelectElement).value as Template)}>
            <option value="">{t("createGroup.none")}</option>
            {templates.map(key=><option value={key} key={key}>{t("createGroup."+key)}</option>)}
          </select>
        </label>
        <label>{t("createGroup.name")}<input required disabled={busy} maxLength={100} value={f.name} onInput={e=>setF({...f,name:(e.target as HTMLInputElement).value})}/></label>
        <label>{t("createGroup.address")}<input required disabled={busy} pattern="[A-Za-z0-9_]{3,32}" title={t("createGroup.addressHint")} value={f.slug} onInput={e=>setF({...f,slug:(e.target as HTMLInputElement).value})}/></label>
        <label>{t("createGroup.description")}
          <textarea disabled={busy} rows={3} maxLength={2000} value={f.description} onInput={e=>{
            setDescriptionEdited(true);
            setF({...f,description:(e.target as HTMLTextAreaElement).value});
          }}/>
        </label>
        <label>{t("createGroup.visibility")}<select disabled={busy} value={f.visibility} onChange={e=>setF({...f,visibility:(e.target as HTMLSelectElement).value})}>
          <option value="open">{t("createGroup.open")}</option>
          <option value="closed">{t("createGroup.closed")}</option>
        </select></label>
        {template && <section class="community-preview" aria-live="polite">
          <p>{t("createGroup.preview")} <strong>{t(f.visibility==="open"?"createGroup.public":"createGroup.members")}</strong></p>
          {(["first","second"] as const).map(key=><details key={key}>
            <summary>{catalog[`createGroup.${template}.${key}.title`][locale]}</summary>
            <p>{catalog[`createGroup.${template}.${key}.body`][locale]}</p>
          </details>)}
        </section>}
        <ErrorLine error={error}/>
        <div class="library-actions">
          <button class="primary" disabled={busy}>{t("createGroup.submit")}</button>
          <button type="button" disabled={busy} onClick={()=>dialog.current?.close()}>{t("createGroup.cancel")}</button>
        </div>
      </form>
    </dialog>
  </section>;
}

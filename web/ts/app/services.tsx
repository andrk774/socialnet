import {h,Fragment} from "../vendor/preact/index.js";
import {useEffect,useLayoutEffect,useState} from "../vendor/preact/hooks.js";
import {me} from "./session.js";
import {get} from "./api.js";
import {navigate,usePath} from "./router.js";
import {ErrorLine,Loading,useLoad} from "./ui.js";
import {useNetwork,blocked} from "./network.js";
import {services as builtinServices} from "./servicecatalog.js";
import {AndroidLabPanel,androidLabService,useAndroidLab} from "./androidlab.js";
import {appColor,StoreBrand,StoreCard,StoreFacts,StoreGlyph,StoreIcon,StoreListing,storeKinds} from "./storeparts.js";

const tabs=[["home","Для вас"],["miniapp","Приложения"],["game","Игры"],["plugin","Плагины"],["saved","Избранное"]];
const fleetURL="/static/games/fleet/index.html";
const serviceUrl=(url:string)=>`/services/${url.slice(1)}`;
function read(key:string):string[]{try{const a:unknown=JSON.parse(localStorage.getItem(key)??"[]");return Array.isArray(a)?a.filter((v):v is string=>typeof v==="string"&&(builtinServices.some(s=>s.url===v)||v===androidLabService.url||v===fleetURL||/^\/mini-apps\/\d+$/.test(v))):[]}catch{return []}}

export function ServicesPage({slug}:{slug?:string}){
 const design=useNetwork();
 const lab=useAndroidLab(),services=(lab.ready?[androidLabService,...builtinServices]:builtinServices).filter(s=>!blocked(design,s.url));
 const path=usePath(),params=new URLSearchParams(path.split("?")[1]??"");
 const tab=tabs.some(([id])=>id===params.get("tab"))?params.get("tab")!:"home";
 const category=params.get("category")??"",q=params.get("q")??"";
 const prefix=`sn-services-${me()?.id??0}`;
 const [favorites,setFavorites]=useState(()=>read(prefix+"-favorites")),[recent,setRecent]=useState(()=>read(prefix+"-recent")),[notice,setNotice]=useState("");
 const [draft,setDraft]=useState(q);
 useLayoutEffect(()=>setDraft(q),[q]);
 const kind=["miniapp","game","plugin"].includes(tab)?tab:"";
 // Query on the server as well: the directory is paginated/limited, so filtering
 // only a previously loaded first page would silently hide matching apps.
 const endpoint=`/app-directory?view=catalog&kind=${kind}&category=${encodeURIComponent(category)}&q=${encodeURIComponent(q)}`;
 const [catalog,setCatalog]=useState<{key:string;items:StoreListing[];error:unknown}|null>(null),[attempt,setAttempt]=useState(0);
 useEffect(()=>{let live=true;void get<{items:StoreListing[]}>(endpoint).then(d=>{if(live)setCatalog({key:endpoint,items:d.items,error:null})},error=>{if(live)setCatalog({key:endpoint,items:[],error})});return()=>{live=false}},[endpoint,attempt]);
 const categories=useLoad(()=>get<Record<string,string[]>>("/app-directory/categories"),[]);
 const current=catalog?.key===endpoint?catalog:null;
 const query=q.trim().toLocaleLowerCase("ru");
 const matches=(name:string,text:string,cat:string)=>`${name} ${text} ${cat}`.toLocaleLowerCase("ru").includes(query);
 function filter(next:{tab?:string;category?:string;q?:string},replace=false){
  const p=new URLSearchParams();const t=next.tab??tab,c=next.category??category,s=next.q??q;
  if(t!=="home")p.set("tab",t);if(c)p.set("category",c);if(s)p.set("q",s);
  navigate(`/services${p.size?`?${p}`:""}`,replace);
 }
 useEffect(()=>{if(draft===q)return;const timer=window.setTimeout(()=>filter({q:draft},true),250);return()=>clearTimeout(timer)},[draft,q,tab,category]);
 function save(key:string,value:string[]){try{localStorage.setItem(prefix+key,JSON.stringify(value))}catch{setNotice("Не удалось сохранить выбор на этом устройстве.")}}
 function favorite(url:string){const next=favorites.includes(url)?favorites.filter(x=>x!==url):[...favorites,url];setFavorites(next);save("-favorites",next)}
 function visit(url:string){const next=[url,...recent.filter(x=>x!==url)].slice(0,6);setRecent(next);save("-recent",next)}
 const availableCategories=Array.from(new Set([...(tab==="game"||tab==="home"?["Стратегии","Головоломки"]:[]),...(tab==="home"||tab==="saved"||tab==="miniapp"?services.map(s=>s.category):[]),...(kind?categories.data?.[kind]??[]:Object.values(categories.data??{}).flat())]));
 const builtins=services.filter(s=>(tab==="home"||tab==="miniapp"||tab==="saved"&&favorites.includes(s.url))&&(!category||category===s.category)&&matches(s.name,s.text,s.category));
 const apps=(current?.items??[]).filter(a=>tab!=="saved"||favorites.includes(`/mini-apps/${a.id}`));
 const showFleet=(tab==="home"||tab==="game"||tab==="saved"&&favorites.includes(fleetURL))&&
  (!category||category==="Стратегии")&&matches("Ледовый рейд","Морской бой Battleships Дуэль Сонар Офлайн","Стратегии");
 const offlineGame=(tab==="home"||tab==="game")&&(!category||category==="Головоломки")&&matches("Офлайн-игры: Тетрис, Змейка, 2048, Сапёр, Судоку","Игры без интернета, скачивание и сохранение партий","Головоломки");
 const serviceCard=(s:typeof services[number])=><StoreCard key={s.url} name={s.name} description={s.text} category={s.category} url={serviceUrl(s.url)} icon={s.icon} color={s.color} saved={favorites.includes(s.url)} onSave={()=>favorite(s.url)} onVisit={()=>visit(s.url)} tag={s.url===androidLabService.url?"Mango · устройство подключено":"От socialnet"}/>;
 const appCard=(a:StoreListing)=><StoreCard key={a.id} name={a.name} description={a.description} category={a.category} url={`/mini-apps/${a.id}`} icon={a.kind==="game"?"game":a.kind==="plugin"?"plugin":"apps"} color={appColor(a.id)} saved={favorites.includes(`/mini-apps/${a.id}`)} onSave={()=>favorite(`/mini-apps/${a.id}`)} tag={storeKinds[a.kind]??"Приложение"}/>;
 const selected=slug?services.find(s=>s.url===`/${slug}`):undefined;
 const header=<header class="store-header"><StoreBrand/><a class="store-developer-link" href="/developers?tab=apps">Разработчикам</a></header>;
 if(slug==="android-lab")return <section class="app-store">{lab.monitor}{header}<a class="store-back" href="/services">Все приложения</a><AndroidLabPanel lab={lab}/></section>;
 if(slug)return <section class="app-store">{lab.monitor}{header}<a class="store-back" href="/services">Все приложения</a>{selected?<>
  <div class="store-detail-heading"><div><span class="store-eyebrow">СЕРВИС SOCIALNET</span><h1>{selected.name}</h1><p class="store-publisher">socialnet</p><p>{selected.text}</p></div><StoreIcon name={selected.icon} color={selected.color} large/></div>
  <StoreFacts category={selected.category} kind="Встроенный сервис" access="Без установки"/>
  <div class="store-actions"><a class="store-primary" href={selected.url} onClick={()=>visit(selected.url)}>Открыть сервис</a><button class="store-secondary" aria-pressed={favorites.includes(selected.url)} onClick={()=>favorite(selected.url)}><StoreGlyph name="bookmark"/>{favorites.includes(selected.url)?"В избранном":"В избранное"}</button></div>
  <div class="store-detail-banner" style={{"--app-color":selected.color}}><StoreIcon name={selected.icon} color={selected.color} large/><div><span>Всегда под рукой</span><h2>{selected.text}</h2><p>Всё в вашем аккаунте socialnet</p></div></div>
  <section class="store-section"><h2>Об этом сервисе</h2><p class="store-description">{selected.text}. Откройте сервис и продолжайте работу в своём аккаунте — устанавливать отдельное приложение не нужно.</p></section>
  <section class="store-section"><h2>Также в категории «{selected.category}»</h2><div class="store-grid">{services.filter(s=>s.category===selected.category&&s.url!==selected.url).slice(0,3).map(serviceCard)}</div></section>
 </>:<div class="store-empty"><StoreGlyph name="search"/><h1>Сервис не найден</h1><p>Вернитесь в каталог, чтобы выбрать приложение.</p></div>}{notice&&<p role="status">{notice}</p>}</section>;
 const browsing=tab==="home"&&!q&&!category;
 return <section class="app-store">{lab.monitor}{header}
  <form class="store-search" role="search" onSubmit={e=>{e.preventDefault();filter({q:draft},true)}}><StoreGlyph name="search"/><input type="search" aria-label="Поиск приложений" placeholder="Поиск приложений, игр и сервисов" value={draft} onInput={e=>setDraft(e.currentTarget.value)}/>{draft&&<button type="button" aria-label="Очистить поиск" onClick={()=>{setDraft("");filter({q:""},true)}}>×</button>}</form>
  <nav class="store-tabs" aria-label="Разделы магазина">{tabs.map(([id,title])=><button key={id} aria-pressed={tab===id} class={tab===id?"active":""} onClick={()=>filter({tab:id,category:""})}>{title}</button>)}</nav>
  <div class="store-categories" aria-label="Категории приложений"><button aria-pressed={!category} onClick={()=>filter({category:""})}>Все категории</button>{availableCategories.map(c=><button key={c} aria-pressed={category===c} onClick={()=>filter({category:c})}>{c}</button>)}</div>
  {notice&&<p class="store-notice" role="status">{notice}</p>}
  {browsing&&<>
   <section class="store-hero"><div class="store-hero-copy"><span class="store-eyebrow">ВАШЕ ПРОСТРАНСТВО ВОЗМОЖНОСТЕЙ</span><h1>Маленькие приложения.<br/>Большие возможности.</h1><p>Общайтесь, открывайте новое и находите инструменты для своих идей. Всё — в socialnet.</p><a href="/services/music" class="store-hero-action">Открыть музыку</a><span class="store-hero-caption">Ваша библиотека, плейлисты и любимые треки</span></div><div class="store-hero-art" aria-hidden="true"><span class="store-orbit"/><span class="store-art-tile store-art-music"><StoreGlyph name="music"/></span><span class="store-art-tile store-art-chat"><StoreGlyph name="message"/></span><span class="store-art-tile store-art-play"><StoreGlyph name="video"/></span><span class="store-art-tile store-art-photo"><StoreGlyph name="photo"/></span><span class="store-art-dot"/></div></section>
   <div class="store-collections"><a href="/services?category=%D0%9E%D0%B1%D1%89%D0%B5%D0%BD%D0%B8%D0%B5"><StoreGlyph name="message"/><span><strong>Ближе друг к другу</strong><small>Сообщения, звонки и сообщества</small></span></a><a href="/services?category=%D0%98%D0%BD%D1%81%D1%82%D1%80%D1%83%D0%BC%D0%B5%D0%BD%D1%82%D1%8B"><StoreGlyph name="studio"/><span><strong>Для ваших идей</strong><small>Создавайте и собирайте важное</small></span></a></div>
   {recent.length>0&&<section class="store-section"><div class="store-section-heading"><h2>Недавно открывали</h2><span>Продолжайте с того же места</span></div><div class="store-grid">{recent.map(url=>services.find(s=>s.url===url)).filter((s):s is typeof services[number]=>!!s).map(serviceCard)}</div></section>}
  </>}
  <section class="store-section"><div class="store-section-heading"><div><h2>{q?`Результаты поиска «${q}»`:category|| (tab==="saved"?"Ваше избранное":tab==="game"?"Игры":tab==="plugin"?"Плагины для сообществ":"Приложения на каждый день")}</h2><p>{browsing?"Полезное, интересное и просто нужное":tab==="saved"?"Сохранено на этом устройстве":"Найдите то, что подходит именно вам"}</p></div>{(q||category)&&<button class="store-text-button" onClick={()=>{setDraft("");filter({category:"",q:""})}}>Сбросить фильтры</button>}</div>
   <div class="store-grid">
    {showFleet&&<StoreCard name="Ледовый рейд" description="Морской бой с сонаром и залпом. Против компьютера или вдвоём на одном устройстве." category="Стратегии" url={fleetURL} icon="game" color="#126588" saved={favorites.includes(fleetURL)} onSave={()=>favorite(fleetURL)} tag="Играть · доступно офлайн"/>}
    {offlineGame&&<article class="store-card"><a class="store-card-link" data-external href="/static/games/index.html"><StoreIcon name="game" color="#bda04d"/><div class="store-card-copy"><h3>Офлайн-игры</h3><span class="store-card-category">Головоломки</span><p>Ледовый рейд, Тетрис, Змейка, 2048, Сапёр и Судоку. Скачайте игры для запуска без интернета.</p><span class="store-card-tag">6 игр · сохранение партий · управление загрузками</span></div></a></article>}{builtins.map(serviceCard)}{!browsing&&apps.map(appCard)}</div>
   {!current&&<Loading/>}
   {current?.error&&<div class="store-notice"><ErrorLine error={current.error}/><button class="store-secondary" onClick={()=>setAttempt(x=>x+1)}>Повторить загрузку каталога</button></div>}
   {current&&!current.error&&!showFleet&&!offlineGame&&!builtins.length&&!apps.length&&<div class="store-empty"><StoreGlyph name={tab==="saved"?"bookmark":"search"}/><h3>{tab==="saved"&&!q&&!category?"Соберите свою коллекцию":"Пока ничего не найдено"}</h3><p>{tab==="saved"&&!q&&!category?"Нажмите на закладку рядом с приложением, чтобы сохранить его здесь.":"Попробуйте другой запрос или выберите другую категорию."}</p>{(q||category)&&<button class="store-secondary" onClick={()=>{setDraft("");filter({q:"",category:""})}}>Показать все</button>}</div>}
  </section>
  {browsing&&apps.length>0&&<section class="store-section"><div class="store-section-heading"><div><h2>Открывайте новые приложения</h2><p>От разработчиков сообщества</p></div><a href="/services?tab=miniapp">Все приложения</a></div><div class="store-grid">{apps.slice(0,6).map(appCard)}</div></section>}
  <footer class="store-footer"><StoreGlyph name="apps"/><div><strong>Есть идея для приложения?</strong><p>Создайте свой сервис для сообщества socialnet.</p></div><a href="/developers?tab=apps">Кабинет разработчика</a></footer>
 </section>;
}

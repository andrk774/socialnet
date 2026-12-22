import {botDirectory,openBotPanel} from "./botpanel.js";
import {HostedCreate,HostedEditor,HostedCode} from "./hostedapps.js";
import {MiniRuntime} from "./miniruntime.js";
import {AndroidRuntime} from "./androidruntime.js";
import {StoreBrand,StoreFacts,StoreIcon,appColor,storeKinds} from "./storeparts.js";
import {h,Fragment} from "../vendor/preact/index.js";
import {useState} from "../vendor/preact/hooks.js";
import {get,post,put,del} from "./api.js";
import {useMe} from "./session.js";
import {ErrorLine,Loading,useLoad,RichText} from "./ui.js";

interface Block{kind:string;text:string;url?:string}
interface Listing{id:number;owner_id:number;name:string;no_code:boolean;kind:string;category:string;description:string;launch_url:string;published:boolean;blocks:Block[];revision:number;editor:boolean;hosted_code:HostedCode|null}
const kinds:Record<string,string>={miniapp:"Мини-приложение",game:"Игра",plugin:"Плагин для сообществ"};

function DirectoryBots(){
 const [filter,setFilter]=useState("");
 const matches=botDirectory.filter(b=>(b.name+" "+b.about).toLowerCase().includes(filter.trim().toLowerCase()));
 return <details class="directory-bots"><summary>Служебные боты Mango</summary>
 <input type="search" placeholder="Найти помощника" aria-label="Найти помощника" value={filter} onInput={e=>setFilter(e.currentTarget.value)}/>
 {matches.map(bot=><button key={bot.id} type="button" onClick={()=>openBotPanel("",bot.id)}>
 <strong>{bot.name}</strong><small>{bot.about}</small></button>)}
 {!matches.length&&<small>Нет совпадений</small>}
 <small>Откроется панель портала. Доступ зависит от учётной записи и настроек ботов.</small></details>;
}

export function AppDirectory({onCreate}:{onCreate:()=>void}){
 const [view,setView]=useState("all"),[kind,setKind]=useState(""),[category,setCategory]=useState(""),[q,setQ]=useState(""),[selected,setSelected]=useState(0),[creating,setCreating]=useState(false),[hostedCreating,setHostedCreating]=useState(false),[name,setName]=useState(""),[newCategory,setNewCategory]=useState("Другое"),[error,setError]=useState<unknown>(null),[busy,setBusy]=useState(false);
 const categories=useLoad(()=>get<Record<string,string[]>>("/app-directory/categories"),[]);
 const list=useLoad(()=>get<{items:Listing[]}>(`/app-directory?view=${view}&kind=${kind}&category=${encodeURIComponent(category)}&q=${encodeURIComponent(q)}`),[view,kind,category,q]);
 function select(v:string,k=""){setView(v);setKind(k);setCategory("");setSelected(0);setCreating(false);setHostedCreating(false)}
 return <div class="developer-doc-layout"><aside class="library-panel"><nav>{[["all","Все приложения"],["owned","Созданные"],["managed","В управлении"],["invitations","Приглашения"],["catalog","Каталог приложений"]].map(([v,title])=><button class={view===v&&!kind?"active":""} onClick={()=>select(v)}>{title}</button>)}<button onClick={()=>select("catalog","plugin")}>Плагины сообществ</button></nav><DirectoryBots/><hr/><button class="primary" onClick={()=>{setSelected(0);setCreating(false);setHostedCreating(true)}}>Создать с JavaScript</button><button class="ghost" onClick={onCreate}>Подключить внешний сайт</button><button class="ghost" onClick={()=>{setSelected(0);setHostedCreating(false);setCreating(true)}}>Создать без кода</button><p><a href="/developers?tab=oauth">Настройки OAuth и ключи</a></p><p class="hint">Редакторы управляют карточкой и содержимым. Ключи и адреса возврата доступны только владельцу.</p></aside>
 <section class="library-panel"><ErrorLine error={error??categories.error}/>{hostedCreating?<HostedCreate onCancel={()=>setHostedCreating(false)} onCreated={id=>{setHostedCreating(false);setSelected(id);list.reload()}}/>:creating?<form class="stack" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);try{const a=await post<{id:number}>("/app-directory/nocode",{name,category:newCategory});setCreating(false);setSelected(a.id);list.reload()}catch(e){setError(e)}finally{setBusy(false)}}}><h1>Создание без кода</h1><p>Страница с текстом и кнопками-ссылками внутри socialnet. Произвольный HTML и скрипты не выполняются.</p><label>Название приложения<input required minLength={3} maxLength={34} value={name} onInput={e=>setName(e.currentTarget.value)}/></label><label>Категория<select value={newCategory} onChange={e=>setNewCategory(e.currentTarget.value)}>{categories.data?.miniapp.map(c=><option>{c}</option>)}</select></label><button disabled={busy}>Создать страницу</button></form>:selected?<ListingEditor key={selected} id={selected} categories={categories.data??{}} onBack={()=>{setSelected(0);list.reload()}}/>:<><p><a href="/services">Открыть магазин приложений</a></p><h1>{view==="catalog"?"Каталог приложений":view==="invitations"?"Приглашения":view==="managed"?"Приложения в управлении":"Мои приложения"}</h1><div class="stack"><label>Поиск приложений<input type="search" value={q} onInput={e=>setQ(e.currentTarget.value)}/></label><label>Тип приложения<select value={kind} onChange={e=>{setKind(e.currentTarget.value);setCategory("")}}><option value="">Все типы</option>{Object.entries(kinds).map(([k,t])=><option value={k}>{t}</option>)}</select></label>{kind&&<label>Категория<select value={category} onChange={e=>setCategory(e.currentTarget.value)}><option value="">Все категории</option>{categories.data?.[kind]?.map(c=><option>{c}</option>)}</select></label>}</div><ErrorLine error={list.error}/>{!list.data&&!list.error?<Loading/>:list.data?.items.length===0?<p class="empty">Здесь пока пусто. Создайте приложение или измените фильтры.</p>:list.data?.items.map(a=><article class="developer-app" key={a.id}><h2>{a.name}</h2><p class="muted">{kinds[a.kind]} · {a.category} · {a.published?"Опубликовано":"Черновик"}{a.hosted_code?" · HTML/CSS/JS":a.no_code?" · Без кода":""}</p><p>{a.description}</p>{view==="invitations"?<div class="row"><button onClick={()=>post(`/app-directory/${a.id}/invitation`,{accept:true}).then(list.reload,setError)}>Принять приглашение</button><button onClick={()=>post(`/app-directory/${a.id}/invitation`,{accept:false}).then(list.reload,setError)}>Отклонить</button></div>:<div class="row">{view!=="catalog"&&<button onClick={()=>setSelected(a.id)}>Настроить</button>}{a.published&&<a href={`/mini-apps/${a.id}`}>Открыть приложение</a>}</div>}</article>)}</>}</section></div>
}

function ListingEditor({id,categories,onBack}:{id:number;categories:Record<string,string[]>;onBack:()=>void}){
 const data=useLoad(()=>get<Listing>(`/app-directory/${id}`),[id]);
 if(data.error)return <ErrorLine error={data.error}/>;if(!data.data)return <Loading/>;
 return <EditForm key={`${id}:${data.data.revision}`} initial={data.data} categories={categories} reload={data.reload} onBack={onBack}/>;
}
function EditForm({initial,categories,reload,onBack}:{initial:Listing;categories:Record<string,string[]>;reload:()=>void;onBack:()=>void}){
 const me=useMe();const owner=me?.id===initial.owner_id;const [a,setA]=useState(initial),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[username,setUsername]=useState("");
 const editors=useLoad(()=>owner?get<{items:{username:string;accepted:boolean}[]}>(`/app-directory/${a.id}/editors`):Promise.resolve({items:[]}),[a.id,owner]);
 function block(i:number,patch:Partial<Block>){setA({...a,blocks:a.blocks.map((b,j)=>j===i?{...b,...patch}:b)})}
 return <><button class="link" onClick={onBack}>← К списку</button><h1>{a.name}</h1><ErrorLine error={error}/><form class="stack" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setError(null);try{await put(`/app-directory/${a.id}`,a);reload()}catch(e){setError(e)}finally{setBusy(false)}}}>
 <label>Тип приложения<select disabled={a.no_code&&!a.hosted_code} value={a.kind} onChange={e=>{const kind=e.currentTarget.value;setA({...a,kind,category:categories[kind]?.[0]??""})}}>{Object.entries(kinds).filter(([k])=>!a.hosted_code||k!=="plugin").map(([k,t])=><option value={k}>{t}</option>)}</select></label>
 <label>Категория<select value={a.category} onChange={e=>setA({...a,category:e.currentTarget.value})}>{categories[a.kind]?.map(c=><option>{c}</option>)}</select></label>
 <label>Описание<textarea rows={4} maxLength={3000} value={a.description} onInput={e=>setA({...a,description:e.currentTarget.value})}/></label>
 {!a.no_code&&<label>Адрес запуска (HTTPS)<input type="url" value={a.launch_url} onInput={e=>setA({...a,launch_url:e.currentTarget.value})}/></label>}
 {a.hosted_code&&<HostedEditor code={a.hosted_code} onChange={hosted_code=>setA({...a,hosted_code})} id={a.id} revision={initial.revision} name={a.name}/>}
 {a.no_code&&!a.hosted_code&&<section><h2>Содержимое страницы</h2>{a.blocks.map((b,i)=><fieldset><legend>Блок {i+1}</legend><label>Вид блока<select value={b.kind} onChange={e=>block(i,{kind:e.currentTarget.value})}><option value="text">Текст</option><option value="link">Кнопка-ссылка</option></select></label><label>Текст блока<textarea required maxLength={2000} value={b.text} onInput={e=>block(i,{text:e.currentTarget.value})}/></label>{b.kind==="link"&&<label>Ссылка HTTPS<input type="url" required value={b.url??""} onInput={e=>block(i,{url:e.currentTarget.value})}/></label>}<div class="row"><button type="button" disabled={i===0} onClick={()=>{const blocks=[...a.blocks];[blocks[i-1],blocks[i]]=[blocks[i],blocks[i-1]];setA({...a,blocks})}}>Выше</button><button type="button" onClick={()=>setA({...a,blocks:a.blocks.filter((_,j)=>j!==i)})}>Удалить блок</button></div></fieldset>)}<button type="button" disabled={a.blocks.length>=30} onClick={()=>setA({...a,blocks:[...a.blocks,{kind:"text",text:""}]})}>Добавить блок</button></section>}
 <label><input type="checkbox" disabled={!owner} checked={a.published} onChange={e=>setA({...a,published:e.currentTarget.checked})}/> Опубликовать в каталоге</label>{!owner&&<p>Для сохранения изменений опубликованной карточки сначала снимите её с публикации с помощью владельца.</p>}
 <button class="primary" disabled={busy}>Сохранить карточку</button><a href={`/mini-apps/${a.id}`}>Предпросмотр</a></form>
 {owner&&<details><summary>Редакторы приложения</summary><p>Приглашение появляется в кабинете адресата. Оно не даёт доступа к OAuth-ключам.</p><ErrorLine error={editors.error}/><form class="row" onSubmit={e=>{e.preventDefault();void post(`/app-directory/${a.id}/editors`,{username}).then(()=>{setUsername("");editors.reload()},setError)}}><input aria-label="Имя пользователя редактора" required value={username} onInput={e=>setUsername(e.currentTarget.value)}/><button>Пригласить редактора</button></form>{editors.data?.items.map(x=><p>@{x.username} — {x.accepted?"Принято":"Ожидает ответа"} <button onClick={()=>post(`/app-directory/${a.id}/editors`,{username:x.username,remove:true}).then(editors.reload,setError)}>Отозвать доступ</button></p>)}</details>}
 {owner&&<button class="link" onClick={()=>{if(confirm("Удалить приложение, его карточку, приглашения и отозвать OAuth-доступ?"))void del(`/apps/${a.id}`).then(onBack,setError)}}>Удалить приложение</button>}
 </>
}

export function AppLaunch({id}:{id:number}){
 const user=useMe();
 const data=useLoad(()=>get<Listing>(`/app-directory/${id}`),[id]);
 const a=data.data?.id===id?data.data:undefined;
 const groups=useLoad(()=>a?.kind==="plugin"?get<{items:{id:number;name:string;my_role:string}[]}>("/communities?limit=100"):Promise.resolve({items:[]}),[a?.kind]);
 const [community,setCommunity]=useState(""),[error,setError]=useState<unknown>(null),[done,setDone]=useState(false),[busy,setBusy]=useState(false);
 return <section class="app-store store-app-detail"><header class="store-header"><StoreBrand/><a class="store-developer-link" href="/developers?tab=apps">Кабинет разработчика</a></header><a class="store-back" href="/services">Все приложения</a><ErrorLine error={error??data.error}/>
 {!a&&!data.error?<Loading/>:a&&<>
  <div class="store-detail-heading"><div><span class="store-eyebrow">{storeKinds[a.kind]??"ПРИЛОЖЕНИЕ"}{!a.published?" · Предпросмотр черновика":" · В КАТАЛОГЕ SOCIALNET"}</span><h1>{a.name}</h1><p class="store-publisher">{a.category}</p><p>{a.description||"Приложение сообщества socialnet"}</p></div><StoreIcon name={a.kind==="game"?"game":a.kind==="plugin"?"plugin":"apps"} color={appColor(a.id)} large/></div>
  <StoreFacts category={a.category} kind={storeKinds[a.kind]??a.kind} access={a.hosted_code?"Код в SocialNet":a.no_code?"Страница в socialnet":"В браузере"}/>
  <div class="store-actions"><button class="store-primary" disabled={!a.no_code&&!a.launch_url} onClick={()=>{const target=document.getElementById("store-app-content");target?.scrollIntoView({behavior:"smooth",block:"start"});target?.focus({preventScroll:true})}}>Перейти к приложению</button>{(a.editor||a.owner_id===user?.id)&&<a class="store-secondary" href="/developers?tab=apps">Управление приложением</a>}</div>
  <AndroidRuntime key={a.id} id={a.id} name={a.name}/>
  <div class="store-detail-columns"><div><section class="store-section"><h2>Об этом приложении</h2><div class="store-description">{a.description?<RichText text={a.description}/>:<p>Разработчик пока не добавил описание.</p>}</div><span class="store-category-label">{a.category}</span></section>
   <section class="store-runtime store-section" id="store-app-content" tabIndex={-1}><h2>{a.no_code?a.name:"Запуск приложения"}</h2>{a.hosted_code?<MiniRuntime key={`${a.id}:${a.revision}`} url={`/app-directory/${a.id}/launch`} name={a.name} hosted/>:a.no_code?a.blocks.length?a.blocks.map((b,i)=>b.kind==="text"?<p key={i} class="post-text"><RichText text={b.text}/></p>:<p key={i}><a class="store-primary" href={b.url} target="_blank" rel="noopener noreferrer">{b.text}</a></p>):<p>В приложении пока нет содержимого.</p>:a.launch_url?<MiniRuntime key={a.launch_url} url={a.launch_url} name={a.name}/>:<p class="store-notice">Разработчик ещё не указал адрес запуска.</p>}</section>
  </div><aside class="store-detail-aside"><h2>Информация</h2><dl><dt>Тип</dt><dd>{storeKinds[a.kind]}</dd><dt>Категория</dt><dd>{a.category}</dd><dt>Публикация</dt><dd>{a.published?"Доступно в каталоге":"Черновик"}</dd></dl><p>{a.hosted_code?"HTML, CSS и JavaScript хранятся в SocialNet и запускаются в изолированном окне без доступа к аккаунту.":a.no_code?"Текст и ссылки открываются на странице socialnet.":"Внешнее приложение открывается отдельно. Доступ к вашему аккаунту автоматически не предоставляется."}</p></aside></div>
  {a.kind==="plugin"&&a.published&&<section class="store-section"><h2>Добавить в сообщество</h2><ErrorLine error={groups.error}/><form class="stack" onSubmit={async e=>{e.preventDefault();if(busy)return;setBusy(true);setError(null);try{await post(`/communities/${community}/apps`,{app_id:id});setDone(true)}catch(e){setError(e)}finally{setBusy(false)}}}><label>Сообщество<select aria-label="Сообщество" required value={community} onChange={e=>{setCommunity(e.currentTarget.value);setDone(false)}}><option value="">Выберите сообщество</option>{groups.data?.items.filter(c=>["owner","admin"].includes(c.my_role)).map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><p class="hint">Плагин появится в разделе приложений выбранного сообщества.</p><button class="store-primary" disabled={!community||busy}>{busy?"Добавляем…":"Добавить плагин"}</button>{done&&<p role="status">Плагин добавлен</p>}</form></section>}
 </>}</section>;
}
export function CommunityApps({id}:{id:number}){
 const list=useLoad(()=>get<{items:{id:number;name:string;description:string}[];can_manage:boolean}>(`/communities/${id}/apps`),[id]);const [error,setError]=useState<unknown>(null);
 if(!list.data?.items.length&&!list.data?.can_manage)return null;
 return <section class="library-panel"><h2>Приложения сообщества</h2><ErrorLine error={error??list.error}/>{list.data?.items.map(a=><p><a href={`/mini-apps/${a.id}`}>{a.name}</a>{list.data?.can_manage&&<button onClick={()=>post(`/communities/${id}/apps`,{app_id:a.id,remove:true}).then(list.reload,setError)}>Убрать</button>}</p>)}{list.data?.can_manage&&<a href="/developers?tab=apps">Выбрать плагин в каталоге</a>}</section>
}

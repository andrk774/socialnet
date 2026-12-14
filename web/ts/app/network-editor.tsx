import {h} from "../vendor/preact/index.js";
import {useEffect,useState} from "../vendor/preact/hooks.js";
import {ApiError,get,put} from "./api.js";
import {ErrorLine} from "./ui.js";
import {Design, Published, defaults, modules, choices, label, publishNetwork} from "./network.js";

const endpoint="/admin/network-design";
const palettes:Record<string,string>={blue:"Океан",forest:"Лес",plum:"Ирис",sunset:"Закат"};
const presets=[
  {name:"Для друзей",home:["photos","music","clips","games"],palette:"blue"},
  {name:"Клуб",home:["communities","hikes","photos","booking"],palette:"forest"},
  {name:"Медиатека",home:["music","videos","spoken","live"],palette:"plum"},
  {name:"Для бизнеса",home:["market","booking","forms","studio"],palette:"sunset"}
];
function toggle(list:string[],id:string){
  return list.includes(id)?list.filter(k=>k!==id):[...list,id];
}
function exportDesign(d:Design) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:"application/json"}));
  const link=document.createElement("a");
  link.href=url;link.download="socialnet-design.json";link.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function validList(v:unknown,available:string[]):v is string[]{
  return Array.isArray(v)&&v.every(k=>available.includes(k))&&v.length===new Set(v).size;
}
function importDesign(d:Design):Design {
  if(!d||!validList(d.home,choices)||d.home.length>6||!validList(d.disabled,modules)||
     d.home.some(k=>d.disabled.includes(k))||!Object.hasOwn(palettes,d.palette)||
     typeof d.name!=="string"||typeof d.mark!=="string"||typeof d.tagline!=="string"||
     !d.name.trim()||!d.mark.trim()||d.name.length>32||[...d.mark].length>2||d.tagline.length>120)
    throw new Error("Проверьте формат шаблона SocialNet и список разделов.");
  return {name:d.name,mark:d.mark,tagline:d.tagline,palette:d.palette,home:d.home,disabled:d.disabled};
}

export function NetworkEditor(){
  const [published,setPublished]=useState<Published>();
  const [draft,setDraft]=useState<Design>(defaults);
  const [error,setError]=useState<unknown>(null);
  const [message,say]=useState(""), [busy,setBusy]=useState(false);
  const [reload,refresh]=useState(0);
  function accept(data:Published){
    setPublished(data);setDraft(data.design);publishNetwork(data);
  }
  useEffect(()=>{
    const c=new AbortController();
    setBusy(true);setError(null);say("");
    void get<Published>(endpoint,c.signal).then(v=>{if(!c.signal.aborted)accept(v)})
      .catch(e=>{if(!c.signal.aborted)setError(e)}).finally(()=>{if(!c.signal.aborted)setBusy(false)});
    return ()=>c.abort();
  },[reload]);
  function edit(fields:Partial<Design>){say("");setDraft({...draft,...fields})}
  async function save(revert=false){
    if(!published||busy)return;
    if(revert&&!confirm("Вернуть прежнее оформление, главную страницу и набор модулей для всех участников?"))return;
    if(!revert&&draft.disabled.some(k=>!published.design.disabled.includes(k))&&
       !confirm("Отключить выбранные модули для всех участников? Данные сохранятся."))return;
    setBusy(true);setError(null);say("");
    try{
      const body=revert?{revert:true}:{design:{...draft,name:draft.name.trim(),mark:draft.mark.trim(),tagline:draft.tagline.trim()}};
      const next=await put<Published>(endpoint,{revision:published.revision,...body});
      accept(next);say(revert?"Предыдущая версия восстановлена.":"Изменения опубликованы.");
    }catch(e){setError(e)}finally{setBusy(false)}
  }
  async function open(file:File){
    setBusy(true);setError(null);
    try{
      if(file.size>16384)throw new Error("Размер шаблона не должен превышать 16 КБ.");
      setDraft(importDesign(JSON.parse(await file.text())));
      say("Шаблон загружен. Проверьте изменения перед публикацией.");
    }catch(e){setError(new ApiError(422,"design_import",e instanceof SyntaxError?"Файл не содержит JSON.":e instanceof Error?e.message:"Не удалось прочитать файл."))}
    finally{setBusy(false)}
  }
  function move(index:number,offset:number){
    const home=[...draft.home];
    home.splice(index+offset,0,...home.splice(index,1));edit({home});
  }
  return <section class="music-panel network-editor" id="network-editor">
    <div class="network-line"><h2>Оформление и разделы</h2>
      <button class="ghost" disabled={busy} onClick={()=>refresh(reload+1)}>Загрузить с сервера</button></div>
    {published&&<form onSubmit={e=>{e.preventDefault();void save()}}>
      <fieldset disabled={busy}>
        <div class="network-preview" data-network={draft.palette}>
          <div><b>{draft.mark}</b><strong>{draft.name}</strong></div>
          <p>{draft.tagline||"На связи с важным"}</p>
          <div>{draft.home.map(k=><span key={k}>{label(k)}</span>)}</div>
        </div>
        <div class="network-line">{presets.map(p=><button type="button" class="ghost" key={p.name}
          onClick={()=>edit({home:p.home.filter(k=>!draft.disabled.includes(k)),palette:p.palette})}>{p.name}</button>)}</div>
        <div class="network-fields">
          <label>Название сети<input required maxLength={32} value={draft.name} onInput={e=>edit({name:e.currentTarget.value})}/></label>
          <label>Знак<input required maxLength={2} value={draft.mark} onInput={e=>edit({mark:e.currentTarget.value})}/></label>
          <label>Палитра<select value={draft.palette} onChange={e=>edit({palette:e.currentTarget.value})}>{Object.entries(palettes).map(([id,title])=><option value={id} key={id}>{title}</option>)}</select></label>
        </div>
        <label>Приветствие<input placeholder="На связи с важным" maxLength={120} value={draft.tagline} onInput={e=>edit({tagline:e.currentTarget.value})}/></label>
        <h3>Главная · {draft.home.length} из 6</h3>
        <div class="network-line">{choices.filter(k=>!draft.disabled.includes(k)).map(k=>
          <button type="button" class="ghost" key={k} disabled={draft.home.length>=6&&!draft.home.includes(k)}
            aria-pressed={draft.home.includes(k)} onClick={()=>edit({home:toggle(draft.home,k)})}>{label(k)}</button>)}</div>
        {draft.home.length>1&&<ol>{draft.home.map((k,i)=><li key={k}>
          <div class="network-line"><span>{label(k)}</span>
            <button class="ghost" type="button" aria-label={label(k)+" выше"} disabled={!i} onClick={()=>move(i,-1)}>↑</button>
            <button class="ghost" type="button" aria-label={label(k)+" ниже"} disabled={i===draft.home.length-1} onClick={()=>move(i,1)}>↓</button>
          </div></li>)}</ol>}
        <h3>Модули сети</h3>
        <p class="muted">При отключении раздел исчезнет из меню сайта, его API станет недоступен. Данные сохранятся. Проверьте открытые заказы и записи до отключения.</p>
        <div class="network-modules">{modules.map(k=><label key={k}><input type="checkbox" checked={!draft.disabled.includes(k)}
          onChange={()=>edit({disabled:toggle(draft.disabled,k),home:draft.home.filter(x=>x!==k)})}/>{label(k)}</label>)}</div>
        <a href="/services?tab=plugin">Каталог плагинов</a>
        <details><summary>Перенести шаблон</summary>
          <p>Файл содержит оформление, ссылки и выбранные модули.</p>
          <button type="button" class="ghost" onClick={()=>exportDesign(draft)}>Скачать JSON</button>
          <label>Открыть шаблон<input type="file" accept=".json,application/json" onChange={e=>{const file=e.currentTarget.files?.[0];e.currentTarget.value="";if(file)void open(file)}}/></label>
        </details>
        <div class="network-line"><button type="submit" class="primary" disabled={JSON.stringify(draft)===JSON.stringify(published.design)}>Опубликовать</button>
          {published.previous&&<button type="button" class="ghost" onClick={()=>void save(true)}>Вернуть предыдущую версию</button>}
          <span class="muted">Версия {published.revision}</span></div>
      </fieldset>
    </form>}
    <div role="status">{busy?"Подождите…":message}</div><ErrorLine error={error}/>
  </section>
}

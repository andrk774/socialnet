import { h, Fragment } from "../vendor/preact/index.js";
import { useLayoutEffect, useState } from "../vendor/preact/hooks.js";
import { get, put, post } from "./api.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";
import { tr, Locale, useLocale, setLocale, loadLocale } from "./i18n.js";

interface Row {key:string;source:string;value:string;revision:number;reviewed_revision:number;published_revision:number;published_value:string;updated_at:string|null}
interface Pack {locale:string;items:Row[];permissions:{edit:boolean;publish:boolean}}
export function LanguagePicker(){const locale=useLocale();return <label class="settings-row"><span>Язык / Language</span><select value={locale} onChange={e=>void setLocale(e.currentTarget.value as Locale)}><option value="ru">Русский</option><option value="en">English</option></select></label>;}
export function LocalizationPanel(){
 useLocale();
 const [locale,setLanguage]=useState<Locale>("en"),[filter,setFilter]=useState(""),[key,setKey]=useState("");
 const pack=useLoad(()=>get<Pack>(`/admin/localization/${locale}`),[locale]);
 const row=pack.data?.locale===locale?pack.data.items.find(r=>r.key===key):undefined;
 return <section class="support-page localization-page"><h1>{tr("Переводы интерфейса")}</h1><p class="muted">{tr("Черновик → проверка → публикация. До публикации пользователи видят прежний текст. Здесь перечислены подключённые к словарю строки интерфейса.")}</p>
 <div class="support-filters"><label>{tr("Язык перевода")}<select value={locale} onChange={e=>{setLanguage(e.currentTarget.value as Locale);setKey("");}}><option value="ru">Русский</option><option value="en">English</option></select></label><label>{tr("Найти строку")}<input type="search" value={filter} onInput={e=>setFilter(e.currentTarget.value)}/></label><button class="ghost" onClick={()=>pack.reload()}>{tr("Обновить")}</button></div>
 <ErrorLine error={pack.error}/>{!pack.data&&!pack.error?<Loading/>:pack.data?.locale===locale&&<div class="localization-layout"><ul class="plain-list localization-keys">{pack.data.items.filter(r=>(r.key+" "+r.source+" "+r.value).toLowerCase().includes(filter.toLowerCase())).map(r=><li key={r.key}><button class={key===r.key?"primary":"ghost"} onClick={()=>setKey(r.key)}><strong>{r.key}</strong><small>{r.source}</small><span>{r.revision===0?tr("Встроенный текст"):r.published_revision===r.revision?tr("Опубликован"):r.reviewed_revision===r.revision?tr("Проверен"):tr("Черновик")}</span></button></li>)}</ul>{row?<TranslationEditor key={`${locale}:${row.key}`} locale={locale} row={row} permissions={pack.data.permissions} reload={pack.reload}/>:<p>{tr("Выберите строку для просмотра и редактирования.")}</p>}</div>}
 </section>;
}
function TranslationEditor({locale,row,permissions,reload}:{locale:Locale;row:Row;permissions:Pack["permissions"];reload:()=>void}){
 const [value,setValue]=useState(row.value),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[notice,setNotice]=useState("");
 // Synchronize before the form becomes interactive: a deferred effect could
 // overwrite the first keystrokes with the previous server value.
 useLayoutEffect(()=>{setValue(row.value);setError(null);},[row.revision]);
 async function action(kind:"edit"|"review"|"publish"){
  if(busy)return;setBusy(true);setError(null);setNotice("");
  try{const path=`/admin/localization/${locale}/${encodeURIComponent(row.key)}`;
   if(kind==="edit")await put(path,{value,revision:row.revision});else await post(`${path}/${kind}`,{revision:row.revision});
   setNotice(kind==="publish"?"Перевод опубликован.":kind==="review"?"Проверка сохранена.":"Черновик сохранён.");reload();if(kind==="publish")void loadLocale();
  }catch(e){setError(e);}finally{setBusy(false);}
 }
 const dirty=value!==row.value;
 return <form class="translation-editor" onSubmit={e=>{e.preventDefault();void action("edit");}}><h2>{row.key}</h2><label>{tr("Исходный текст")}<blockquote>{row.source}</blockquote></label><label>{tr("Перевод")}<textarea maxLength={4000} required disabled={!permissions.edit||busy} value={value} onInput={e=>setValue(e.currentTarget.value)}/></label><p class="muted">{tr("Сохраните обозначения в фигурных скобках, например {id}. HTML не поддерживается.")}</p><label>{tr("Сейчас опубликовано")}<blockquote>{row.published_value}</blockquote></label><ErrorLine error={error}/>{notice&&<p role="status">{tr(notice)}</p>}<div class="row">
 {permissions.edit&&<button class="primary" disabled={busy||!value.trim()||(!dirty&&row.revision>0)}>{tr("Сохранить черновик")}</button>}
 {permissions.publish&&<><button type="button" class="ghost" disabled={busy||dirty||row.revision===0||row.reviewed_revision===row.revision} onClick={()=>void action("review")}>{tr("Подтвердить проверку")}</button><button type="button" class="primary" disabled={busy||dirty||row.reviewed_revision!==row.revision||row.revision===0||row.published_revision===row.revision} onClick={()=>void action("publish")}>{tr("Опубликовать")}</button></>}
 </div></form>;
}

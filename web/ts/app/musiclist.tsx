import {h} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {ApiError,get,post} from "./api.js";
import {me} from "./session.js";
import {useLocale} from "./i18n.js";
import {resume} from "./musicreceipt.js";

type Entry={kind:"track"|"artist"|"album";artist:string;title?:string;playlist?:string;track_id?:string;skip?:boolean};
type Result={item:Entry;status:string;next_choice_offset?:number;choices?:{id:string;seconds:number}[]};
type Report={items:Result[];counts:{imported:number;missing:number;skipped:number}};
type Pending={request_id:string;source:string;items:Entry[]};
const root="/music/imports/";
const label=(i:Entry)=>[i.artist,i.title].filter(Boolean).join(" — ");
export function MusicList({owner,done}:{owner:number;done:()=>void}){
 const en=useLocale()==="en", t=(ru:string,eng:string)=>en?eng:ru;
 const status:Record<string,string>={
  ready:t("Готово","Ready"),choose:t("Выберите версию","Choose recording"),missing:t("Не найдено","Not found"),
  duplicate:t("Повтор","Duplicate"),existing:t("Уже добавлено","Already added"),skipped:t("Пропущено","Skipped"),
  imported:t("Перенесено","Imported"),artist:t("Исполнитель","Artist"),album:t("Альбом","Album"),track:t("Трек","Track")
 };
 const options:Record<string,string>={file:t("Файл или текст","File or text"),deezer:t("Deezer · плейлист","Deezer · playlist"),
 "deezer-tracks":t("Deezer · любимые треки","Deezer · favorite tracks"),"deezer-artists":t("Deezer · исполнители","Deezer · artists"),
 "deezer-albums":t("Deezer · альбомы","Deezer · albums"),audius:t("Audius · плейлист","Audius · playlist")};
 const [service,setService]=useState("file"),[id,setId]=useState(""),[name,setName]=useState(""),[text,setText]=useState(""),[format,setFormat]=useState("txt");
 const [rows,setRows]=useState<Result[]>([]),[report,setReport]=useState<Report|null>(null);
 const [busy,setBusy]=useState(false),[offline,setOffline]=useState(false),[error,setError]=useState("");
 const [favorites,setFavorites]=useState<Entry[]>([]),[more,setMore]=useState(false);
 const [showSaved,setShowSaved]=useState(false);
 const key="sn-transfer-pending-"+owner;
 const [pending,setPending]=useState<Pending|null>(()=>{try{
  const data=JSON.parse(sessionStorage.getItem(key)||"null");
  return Array.isArray(data?.items)&&data.items.length<=1000?data:null;
 }catch{return null;}});
 const abort=useRef<AbortController|null>(null),active=useRef(true);
 useEffect(()=>()=>{active.current=false;abort.current?.abort();},[]);
 const valid=()=>{if(!active.current||me()?.id!==owner)throw Error("Account changed");};
 const reset=()=>{setRows([]);setReport(null);setError("");};
 function remember(data:Pending|null){
  setPending(data);
  try{if(data)sessionStorage.setItem(key,JSON.stringify(data));else sessionStorage.removeItem(key);}catch{/* Still available in memory. */}
 }
 async function read(f?:File){
  if(!f)return;
  reset();setBusy(true);setText("");
  try{
   const kind=f.name.split(".").pop()?.toLowerCase()||"";
   if(!["txt","csv","json","m3u","m3u8"].includes(kind)||f.size>524288)throw Error();
   const raw=new TextDecoder("utf-8",{fatal:true}).decode(await f.arrayBuffer());valid();
   setText(raw);setFormat(kind);setName(f.name.replace(/\.[^.]+$/,"").slice(0,100));
  }catch{setError(t("Нужен файл UTF-8 до 512 КиБ.","Choose a UTF-8 file up to 512 KiB."));}
  finally{setBusy(false);}
 }
 async function saved(offset=0){
  valid();
  const data=await get<{items:Entry[];more:boolean}>(root+"favorites?limit=50&offset="+offset);valid();
  setFavorites(old=>offset?[...old,...data.items]:data.items);setMore(data.more);setShowSaved(true);
 }
 async function request(task:()=>Promise<void>){
  if(busy)return;setBusy(true);setError("");
  try{valid();await task();}
  catch(e){if(active.current&&!abort.current?.signal.aborted)setError(
    e instanceof ApiError&&e.status===502?t("Сервис недоступен. Проверьте, что список открыт, и повторите позже.","Service unavailable. Check that the list is public and try later."):
    e instanceof ApiError&&e.code==="invalid_list"?t("Проверьте формат, кодировку UTF-8 или ID источника.","Check the format, UTF-8 encoding or source ID."):
    e instanceof TypeError?t("Нет связи. Повторите после подключения.","Offline. Try again when connected."):
    e instanceof Error?e.message:t("Ошибка переноса","Import failed"));}
  finally{abort.current=null;if(active.current){setBusy(false);setOffline(false);}}
 }
 function preview(){
  reset();
  void request(async()=>{
   const response=await post<{items:Result[]}>(root+"preview",{format:service==="file"?format:service,text:service==="file"?text:"",source_id:service==="file"?"":id.trim(),name:name.trim()||(service==="file"?"SocialNet":options[service])});
   valid();setRows(response.items);
  });
 }
 function loadVersions(row:Result,index:number){
  void request(async()=>{
   const track={artist:row.item.artist,title:row.item.title};
   const result=await post<{items:Result[]}>(root+"preview",{
    format:"json",text:JSON.stringify([track]),choice_offset:row.next_choice_offset
   });
   valid();
   const page=result.items[0];
   const choices=[...new Map([...(row.choices||[]),...(page.choices||[])].map(c=>[c.id,c])).values()];
   setRows(old=>old.map((r,i)=>i===index?{...r,choices,next_choice_offset:page.next_choice_offset}:r));
  });
 }
 function apply(data:Pending){
  void request(async()=>{
   remember(data);
   const controller=new AbortController();abort.current=controller;
   const result=await resume(()=>post<Report>(root+"apply",data),valid,setOffline,controller.signal);
   valid();remember(null);setReport(result);setRows([]);done();
   if(showSaved)await saved();
  });
 }
 function exportReport(){
  const url=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}));
  const a=document.createElement("a");a.href=url;a.download="socialnet-transfer.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 function update(index:number,changes:Partial<Entry>){setRows(old=>old.map((r,i)=>i===index?{...r,item:{...r.item,...changes}}:r));}
 const transfer=rows.map(r=>({...r.item,skip:!!r.item.skip||r.status==="existing"||(r.status==="choose"&&!r.item.track_id)}));
 const selected=transfer.filter((v,i)=>!v.skip&&rows[i].status!=="missing").length;
 return <details class="music-panel music-list"><summary>{t("Плейлисты и избранное","Playlists and favorites")}</summary>
  <div class="import-content">
   <p>{t("Совпадения добавятся в плейлисты SocialNet. Исполнители и альбомы сохранятся в избранном. Аудиофайлы с площадок не скачиваются.","Matches go into SocialNet playlists. Artists and albums are saved as favorites. No external audio is downloaded.")}</p>
   {pending&&!busy&&<div class="import-actions">
    <button class="primary" onClick={()=>apply(pending)}>{t("Продолжить перенос","Resume import")} · {pending.items.length}</button>
    <button class="ghost" onClick={()=>remember(null)}>{t("Забыть очередь","Discard queue")}</button>
   </div>}
   <fieldset disabled={busy}>
    <label>{t("Источник","Source")}<select value={service} onChange={e=>{reset();setService(e.currentTarget.value);setId("");setName("");}}>
     {Object.entries(options).map(([v,k])=><option value={v}>{k}</option>)}
    </select></label>
    {service==="file"?<div>
     <input aria-label={t("Файл списка","Playlist file")} type="file" accept=".csv,.json,.m3u,.m3u8,.txt" onChange={e=>{void read(e.currentTarget.files?.[0]);e.currentTarget.value="";}}/>
     <label>{t("Формат","Format")}<select value={format} onChange={e=>{reset();setFormat(e.currentTarget.value);}}>
      {["txt","csv","json","m3u","m3u8"].map(v=><option value={v}>{v.toUpperCase()}</option>)}
     </select></label>
     <textarea rows={3} aria-label={t("Список треков","Track list")} value={text} onInput={e=>{reset();setText(e.currentTarget.value);}}
      placeholder={format==="csv"?"artist,title,playlist":format==="json"?'{"tracks":[],"artists":[],"albums":[]}':t("Исполнитель — Название","Artist — Title")}/>
     <small>{t("UTF-8 · до 512 КиБ и 1 000 строк. Поддерживаются выгрузки Spotify JSON. Для M3U используйте #EXTINF.","UTF-8 · 512 KiB and 1,000 entries maximum. Spotify JSON exports supported. Use #EXTINF in M3U.")}</small>
    </div>:<label>{service.startsWith("deezer-")?t("ID открытого профиля","Public profile ID"):t("ID открытого плейлиста","Public playlist ID")}
      <input value={id} maxLength={40} onInput={e=>{reset();setId(e.currentTarget.value);}}/></label>}
    <label>{t("Плейлист для треков без списка","Playlist for ungrouped tracks")}<input value={name} maxLength={100} placeholder={service==="file"?"SocialNet":options[service]} onInput={e=>{reset();setName(e.currentTarget.value);}}/></label>
    <button class="ghost" disabled={!(service==="file"?text.trim():id.trim())} onClick={preview}>{t("Предпросмотр","Preview")}</button>
    {rows.length>0&&<div>
     <p>{t("Выбрано","Selected")} {selected} / {rows.length}</p>
     <ul class="import-track-list">{rows.map(({item:v,status:s,choices},i)=><li key={i}>
      <label><input type="checkbox" disabled={["missing","existing","duplicate"].includes(s)||s==="choose"&&!v.track_id} checked={!transfer[i].skip&&s!=="missing"} onChange={e=>update(i,{skip:!e.currentTarget.checked})}/>
       {label(v)} · {v.playlist||status[v.kind]} · {status[s]}</label>
      {s==="choose"&&<select aria-label={label(v)} value={v.track_id||""} onChange={e=>update(i,{track_id:e.currentTarget.value,skip:false})}>
       <option value="">{t("Пропустить","Skip")}</option>{choices?.map((c,n)=><option value={c.id}>#{n+1} · {c.seconds} {t("с","s")}</option>)}
      </select>}
      {!!rows[i].next_choice_offset&&<button type="button" class="ghost" onClick={()=>loadVersions(rows[i],i)}>{t("Ещё версии","More versions")}</button>}
     </li>)}</ul>
     <button class="primary" disabled={!!pending} onClick={()=>apply({request_id:crypto.randomUUID(),source:service==="file"?"file":service+":"+id.trim(),items:transfer})}>{selected?t("Перенести выбранное","Import selection"):t("Получить отчёт","Get report")}</button>
    </div>}
   </fieldset>
   {busy&&<p role="status">{offline?t("Ждём подключения","Waiting for connection"):t("Обработка…","Processing…")}</p>}
   {offline&&<button class="ghost" onClick={()=>abort.current?.abort()}>{t("Приостановить","Pause")}</button>}
   {error&&<p role="alert">{error}</p>}
   {report&&<div class="import-results"><strong>{Object.entries(report.counts).map(([k,v])=>status[k]+" "+v).join(" · ")}</strong>
    <ul class="import-track-list">{report.items.map(r=><li>{label(r.item)} · {status[r.status]}</li>)}</ul>
    <button class="ghost" onClick={exportReport}>{t("Скачать отчёт","Download report")}</button></div>}
   <button class="ghost" disabled={busy} onClick={()=>showSaved?setShowSaved(false):void request(()=>saved())}>{t("Любимые исполнители и альбомы","Favorite artists and albums")}</button>
   {showSaved&&<div>{!favorites.length&&<p>{t("Список пока пуст","No favorites yet")}</p>}
    {favorites.map(v=><p>{label(v)} · {status[v.kind]} <button class="ghost" disabled={busy} onClick={()=>void request(async()=>{await post(root+"favorites/remove",v);await saved();})}>{t("Убрать","Remove")}</button></p>)}
    {more&&<button class="ghost" disabled={busy} onClick={()=>void request(()=>saved(favorites.length))}>{t("Показать ещё","Load more")}</button>}
   </div>}
  </div></details>
}

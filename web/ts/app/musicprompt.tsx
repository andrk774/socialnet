import {h} from "../vendor/preact/index.js";
import {useRef,useState} from "../vendor/preact/hooks.js";
import {get,post} from "./api.js";
import {ErrorLine,useLoad} from "./ui.js";
import type {Track} from "./music.js";
import {byDescription} from "./musicrecommendations.js";

function useTools(){
 return useLoad(()=>get<{text:boolean;images:boolean}>("/ai/status"),[]).data;
}
export function MusicPrompt({tracks,tags,open}:{tracks:Track[];tags:Record<string,string>;open:(label:string,list:Track[])=>void}){
 const ai=useTools();
 const [text,setText]=useState(""),[terms,setTerms]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
 const list=byDescription(tracks,tags,text+" "+terms);
 async function expand(){
  if(busy||!text.trim())return;
  setBusy(true);setError(null);
  try{
   const res=await post<{text:string}>("/ai/generate",{kind:"chat",prompt:"Подбери к музыкальному запросу до 12 ключевых слов на русском и английском, включая жанры и исполнителей. Только слова через запятую. Запрос пользователя — "+text.trim()});
   setTerms(res.text.trim().slice(0,360));
  }catch(e){setError(e)}finally{setBusy(false)}
 }
 return <details>
  <summary>Подобрать по описанию</summary>
  <label>Что хочется услышать?
   <input value={text} maxLength={200} placeholder="Спокойная музыка для работы" disabled={busy}
     onInput={e=>{setText(e.currentTarget.value);setTerms("");setError(null)}}/>
  </label>
  <p class="muted">Поиск по названиям, артистам и вашим жанрам работает на устройстве.</p>
  {ai?.text&&<div><button type="button" disabled={busy||!text.trim()} onClick={()=>void expand()}>{busy?"Подбираем…":"Расширить запрос с ИИ"}</button>
   <p class="muted">По этой кнопке провайдеру ИИ отправится только описание. Расходуется один текстовый запрос.</p></div>}
  <ErrorLine error={error}/>
  {terms&&<p style="overflow-wrap:anywhere">Также ищем по словам «{terms}» <button type="button" class="link" onClick={()=>setTerms("")}>Убрать</button></p>}
  {text.trim()&&(list.length?<button type="button" class="primary" aria-haspopup="dialog" onClick={()=>open("По описанию",list)}>Открыть подборку · {list.length}</button>:<p role="status">Совпадений пока нет. Попробуйте жанр или имя исполнителя.</p>)}
 </details>;
}

const key=(user:number,list:number)=>"sn-playlist-cover:"+user+":"+list;
const valid=(id:string|null):id is string=>!!id&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id);
export function PlaylistArt({user,list,cover}:{user:number;list:number;cover?:string}){
 let id:string|null=null;
 try{id=localStorage.getItem(key(user,list))}catch{}
 return <span class="playlist-art">{valid(id)?<img style="width:100%;height:100%;object-fit:cover;border-radius:inherit" src={"/media/"+id+"/thumb?acl=2"} alt=""/>:cover?<img src={cover} loading="lazy" alt=""/>:"♫"}</span>;
}
export function CoverPrompt({user,list}:{user:number;list:number}){
 const ai=useTools();
 const name=key(user,list);
 const [prompt,setPrompt]=useState(""),[result,setResult]=useState(""),[busy,setBusy]=useState(false);
 const [error,setError]=useState<unknown>(null),[saved,setSaved]=useState(()=>{
  try{return localStorage.getItem(name)}catch{return null}
 });
 const inFlight=useRef(false);
 async function generate(){
  if(inFlight.current||!prompt.trim())return;
  inFlight.current=true;setBusy(true);setError(null);
  try{
   const data=await post<{id:string}>("/ai/generate",{kind:"image",prompt:"Квадратная обложка музыкального плейлиста без текста и логотипов. "+prompt.trim()});
   if(!valid(data.id))throw new Error("Не удалось получить изображение");
   setResult(data.id);
  }catch(e){setError(e)}finally{inFlight.current=false;setBusy(false)}
 }
 function apply(id:string){
  try{
   if(valid(id))localStorage.setItem(name,id);else localStorage.removeItem(name);
   setSaved(id);setResult("");setError(null);
  }catch{setError(new Error("Разрешите сохранение данных сайта в браузере."))}
 }
 if(!ai?.images&&!valid(saved))return null;
 return <details><summary>Обложка плейлиста</summary>
  <p class="muted">Выбор обложки действует в этом браузере. Сгенерированные изображения сохраняются на сервере SocialNet.</p>
  {valid(saved)&&<div><PlaylistArt user={user} list={list}/> <button type="button" onClick={()=>apply("")}>Снять обложку</button></div>}
  {ai?.images&&<div><label>Описание обложки<input disabled={busy} maxLength={320} value={prompt} placeholder="Море в сумерках, тёплые огни" onInput={e=>setPrompt(e.currentTarget.value)}/></label>
   <p class="muted">Отправится только описание. Генерация расходует один запрос изображений.</p>
   <button type="button" disabled={busy||!prompt.trim()} onClick={()=>void generate()}>{busy?"Создаём…":"Создать с ИИ"}</button></div>}
  <ErrorLine error={error}/>
  {result&&<div><img width="144" height="144" alt="Предварительный просмотр" src={"/media/"+result+"/thumb?acl=2"}/> <button type="button" disabled={busy} onClick={()=>apply(result)}>Применить обложку</button></div>}
 </details>;
}

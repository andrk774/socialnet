import {LearnMedia} from "./learn-media.js";
import {h,Fragment} from "../vendor/preact/index.js";
import {useEffect,useRef,useState} from "../vendor/preact/hooks.js";
import {get,put,post} from "./api.js";
import {useLocale} from "./i18n.js";
import {ErrorLine,Loading,useLoad} from "./ui.js";

import {Performance,lyricWord} from "./music-performance.js";
type Cue={ms:number;line:string};
type Lyrics={text:string;can_edit:boolean;lookup_status?:string;source?:string;cues?:Cue[]};

function TimedLines({cues,elapsed,seek}:{cues:Cue[];elapsed:number;seek:(seconds:number)=>void}) {
 const ref=useRef<HTMLDivElement>(null);
 const [follow,setFollow]=useState(true);
 const [karaoke,toggle]=useState(false),[offset,shift]=useState(0);
 const en=useLocale()==="en";
 let active=-1;
 for(let i=0;i<cues.length&&cues[i].ms<=elapsed*1000+(karaoke?offset:0);i++)active=i;
 useEffect(()=>{
  const list=ref.current;
  if(!list||!follow||active<0)return;
  const row=list.children[active] as HTMLElement;
  if(row)list.scrollTop=row.offsetTop-(list.clientHeight-row.clientHeight)/2;
 },[active,follow,cues,karaoke]);
 const current=cues[active],next=cues[active+1];
 return <>
  <button type="button" class="ghost" aria-pressed={karaoke} onClick={()=>{toggle(!karaoke);setFollow(true)}}>{en?"Karaoke":"Караоке"}</button>
  {karaoke?<section class="karaoke-stage" style={{padding:"1rem",marginBlock:".75rem",background:"#132a31",color:"white",textAlign:"center",borderRadius:"16px",overflowWrap:"anywhere"}}>
   <small>{en?"Sing along with the original recording":"Пойте вместе с оригинальной записью"}</small>
   <p style={{fontSize:"clamp(22px,4vw,34px)",fontWeight:700,lineHeight:1.3,color:"#7af1cd"}}>{current?.line?lyricWord(current.line,(elapsed*1000+offset-current.ms)/Math.max(1,(next?.ms??current.ms+4000)-current.ms)):"♫"}</p>
   <Performance en={en}/>
   {current&&next&&<progress style={{width:"100%"}} aria-label={en?"Line progress":"Время строки"} max={Math.max(1,next.ms-current.ms)} value={Math.max(0,elapsed*1000+offset-current.ms)}/>}
   {next&&<p style={{fontSize:"1.12rem"}}>{next.line||"♫"} · {Math.ceil((next.ms-offset)/1000-elapsed)} {en?"s":"с"}</p>}
   <div class="row">
    <button type="button" class="ghost" disabled={active<0} onClick={()=>seek(Math.max(0,(current.ms-offset)/1000))}>{en?"Repeat line":"Повторить строку"}</button>
    <button type="button" class="ghost" disabled={!next} onClick={()=>seek(Math.max(0,(next.ms-offset)/1000))}>{en?"Next":"Дальше"}</button>
   </div>
   <label style={{color:"white"}}>{en?"Lyrics advance":"Опережение текста"} · {offset} {en?"ms":"мс"}<input type="range" min="-2000" max="2000" step="100" value={offset} onInput={e=>shift(+e.currentTarget.value)}/></label>
  </section>:<div class="lyrics-timed" ref={ref} onWheel={()=>setFollow(false)} onTouchMove={()=>setFollow(false)}
   onKeyDown={e=>{if(["ArrowUp","ArrowDown","PageUp","PageDown","Tab"].includes(e.key))setFollow(false);}}>
   {cues.map((cue,i)=>cue.line?
    <button key={cue.ms} type="button" aria-current={i===active?"true":undefined}
     onClick={()=>{seek(cue.ms/1000);setFollow(true);}}>{cue.line}</button>:
    <div key={cue.ms} aria-hidden="true" class="lyrics-pause"/>)}
  </div>}
  {!karaoke&&!follow&&<button class="ghost" onClick={()=>setFollow(true)}>{en?"Follow lyrics":"Следить за текстом"}</button>}
 </>;
}

export function MusicLyrics({id,title,artist,elapsed,seek}:{id:string;title:string;artist:string;elapsed:number;seek:(seconds:number)=>void}) {
 const retry=useRef("");
 const data=useLoad(()=>{
  const manual=retry.current===id;
  retry.current="";
  return get<Lyrics>(`/tracks/${encodeURIComponent(id)}/lyrics${manual?"?retry=1":""}`);
 },[id]);
 const [editing,setEditing]=useState(false),[text,setText]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null),[saved,setSaved]=useState(false);
 const en=useLocale()==="en",t=(ru:string,eng:string)=>en?eng:ru;
 const status:Record<string,string>={
  instrumental:t("Инструментальная композиция — без текста.","Instrumental track."),
  unavailable:t("Поиск текста временно недоступен. Попробуйте позже.","Lyrics search is temporarily unavailable. Try again later."),
  not_found:t("Текст песни не найден.","No matching lyrics found."),
  missing_metadata:t("Для поиска нужны название песни и исполнитель.","Lyrics search needs a song title and artist.")
 };
 const song=data.data;
 return <section class="music-lyrics">
  <h3>{title}</h3><p class="muted">{artist}</p><ErrorLine error={data.error||error}/>
  {data.error?<button class="ghost" onClick={data.reload}>{t("Повторить загрузку","Retry")}</button>:!song?<Loading/>:editing?
   <form onSubmit={async e=>{
    e.preventDefault();if(busy)return;setBusy(true);setError(null);
    try{data.set(await put(`/tracks/${id}/lyrics`,{text}));setEditing(false);setSaved(true);}
    catch(e){setError(e);}finally{setBusy(false);}
   }}>
    <label>{t("Текст песни","Lyrics")}<textarea maxLength={20000} rows={14} value={text} disabled={busy} onInput={e=>setText(e.currentTarget.value)}/></label>
    <p class="muted">{t("Добавьте текст, который вы вправе публиковать. Поддерживаются отметки времени LRC.","Only add lyrics you have the right to publish. LRC timestamps are supported.")}</p>
    <button class="primary" disabled={busy}>{busy?t("Сохраняем…","Saving…"):t("Сохранить текст","Save lyrics")}</button>
    <button type="button" class="ghost" disabled={busy} onClick={()=>setEditing(false)}>{t("Отмена","Cancel")}</button>
   </form>:<>
    {(song.text||song.cues?.length)&&<LearnMedia key={id} source="песне" seek={seek}
      lines={song.cues?.length?song.cues.map(c=>({from:c.ms/1000,text:c.line})):song.text.split("\n").map(text=>({text}))}/>}
    {song.text&&<LyricsTranslation key={song.text} text={song.cues?.length?song.cues.map(c=>c.line).join("\n"):song.text}/>}
    {song.cues?.length?<TimedLines cues={song.cues} elapsed={elapsed} seek={seek}/>:
     song.text?<div class="music-lyrics-text">{song.text}</div>:<p>{status[song.lookup_status||""]||t("Текст этой песни пока не добавлен.","No lyrics added yet.")}</p>}
    {song.source==="LRCLIB"&&<p class="muted">{t("Источник","Source")} · <a href="https://lrclib.net" target="_blank" rel="noopener noreferrer">LRCLIB</a></p>}
    {(song.lookup_status==="unavailable"||song.lookup_status==="not_found")&&<button class="ghost" onClick={()=>{retry.current=id;data.reload()}}>{t("Повторить поиск","Retry lookup")}</button>}
    {song.can_edit&&<button class="ghost" onClick={()=>{setText(song.text);setEditing(true);setSaved(false);}}>
     {song.text?t("Редактировать текст","Edit lyrics"):t("Добавить текст","Add lyrics")}
    </button>}
    {saved&&<p role="status">{t("Текст сохранён.","Lyrics saved.")}</p>}
   </>}
 </section>;
}

function LyricsTranslation({text}:{text:string}) {
 const [busy,setBusy]=useState(false),[translation,setTranslation]=useState(""),[error,setError]=useState<unknown>(null);
 const en=useLocale()==="en",alive=useRef(true);
 useEffect(()=>()=>{alive.current=false},[]);
 async function translate(language:string){
  if(busy)return;
  setBusy(true);setTranslation("");setError(null);
  try{
   const chars=Array.from(text);
   while(chars.length&&alive.current){
    const chunk=chars.slice(0,3600);
    const split=chunk.lastIndexOf("\n");
    const part=chars.splice(0,chars.length>3600&&split>1800?split+1:chunk.length).join("");
    const prompt="Переведи песню, сохрани переносы строк. Язык — "+language+". Верни только перевод.\n\n"+part;
    const reply=await post<{text:string}>("/ai/generate",{kind:"chat",prompt});
    if(alive.current)setTranslation(value=>value+reply.text.trim()+"\n");
   }
  }catch(e){if(alive.current)setError(e)}
  finally{if(alive.current)setBusy(false)}
 }
 return <details>
  <summary>{en?"Translate lyrics":"Перевести текст песни"}</summary>
  <p class="muted">{en?"Choosing a language sends the lyrics to the Mango AI provider. Long texts use multiple requests.":"При выборе языка провайдер Mango AI получит текст песни. Для длинных текстов потребуется несколько запросов."}</p>
  <div class="network-line">
   <button disabled={busy} class="ghost" onClick={()=>void translate("русский")}>Русский</button>
   <button disabled={busy} class="ghost" onClick={()=>void translate("английский")}>English</button>
  </div>
  {busy&&<Loading/>}
  <ErrorLine error={error}/>
  {translation&&<div class="music-lyrics-text">{translation}</div>}
 </details>
}

// Saving audio never triggers external lyrics lookup. Only fetch on an explicit
// request and cache the displayed content, without account or edit permissions.
export function OfflineLyrics({cache,path,id,elapsed,seek}:{
 cache:string;path:string;id:string;elapsed:number;seek:(seconds:number)=>void
}){
 type Copy=Pick<Lyrics,"text"|"cues"|"source">;
 const [song,setSong]=useState<Copy|null>(null),[busy,setBusy]=useState(true),[error,setError]=useState<unknown>(null);
 const key=path+"/lyrics";
 const live=useRef(true);
 useEffect(()=>{
  if(!document.getElementById("music-deck-styles")){
   const link=document.createElement("link");
   link.id="music-deck-styles";link.rel="stylesheet";link.href="/static/music-player.css";
   document.head.append(link);
  }
  void caches.open(cache).then(c=>c.match(key)).then(r=>r?.json()).then(data=>{
   if(live.current&&data?.text)setSong(data);
  }).catch(()=>{}).finally(()=>{if(live.current)setBusy(false)});
  return()=>{live.current=false};
 },[cache,key]);
 async function toggle(){
  if(busy)return;
  setBusy(true);setError(null);
  try{
   const c=await caches.open(cache);
   if(song){await c.delete(key);setSong(null);return}
   const {text,cues,source,lookup_status}=await get<Lyrics>(`/tracks/${encodeURIComponent(id)}/lyrics`);
   if(!text?.trim())throw new Error(lookup_status==="unavailable"?"Поиск текста временно недоступен.":"У этого трека пока нет текста.");
   if(!live.current||!await c.match(path))return;
   const copy={text,cues,source};
   await c.put(key,Response.json(copy));
   if(live.current)setSong(copy);
  }catch(e){if(live.current)setError(e)}
  finally{if(live.current)setBusy(false)}
 }
 return <details class="music-lyrics">
  <summary>Текст песни{song?" · сохранён":""}</summary>
  {song?.cues?.length?<TimedLines cues={song.cues} elapsed={elapsed} seek={seek}/>:
    song?<div class="music-lyrics-text">{song.text}</div>:<p class="muted">Для сохранения текста потребуется интернет.</p>}
  {song?.source==="LRCLIB"&&<p class="muted">Источник · LRCLIB</p>}
  <button class="link" disabled={busy} onClick={()=>void toggle()}>{busy?"Загрузка…":song?"Удалить копию текста":"Сохранить текст офлайн"}</button>
  <ErrorLine error={error}/>
 </details>;
}

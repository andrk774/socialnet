import { h } from "../vendor/preact/index.js";
import { useEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { ApiError, get, put, signedIn } from "./api.js";
import { on } from "./realtime.js";
import { me } from "./session.js";

type Draft = {
  user_id:number; enabled:boolean; body:string; revision:number;
  encrypted:boolean; group:boolean; channel:boolean; role:string;
};

// The editor is keyed by account and conversation. Only ordinary text goes
// into this queue. Reply metadata, edits, files and recordings stay local.
export function useChatDraft(id:number) {
  const uid=me()?.id;
  const path=`/conversations/${id}/draft`;
  const [text,display]=useState(""),[saved,setSaved]=useState<Draft>();
  const [failed,setFailed]=useState(false),[busy,setBusy]=useState(false);
  const [conflict,setConflict]=useState<Draft>();
  const base=useRef<Draft>(),local=useRef(""),blocked=useRef<Draft>();
  const timer=useRef<number>(),active=useRef(false),queue=useRef(Promise.resolve());
  const sameAccount=()=>uid!==undefined&&me()?.id===uid&&signedIn();
  function show(value:string){local.current=value;if(active.current)display(value)}
  function accept(d:Draft){
    base.current=d;blocked.current=undefined;
    if(active.current){setSaved(d);setConflict(undefined);setFailed(false)}
  }
  async function read(){
    if(!active.current||!sameAccount())return;
    const d=await get<Draft>(path);
    if(!active.current||!sameAccount()||d.user_id!==uid)return;
    const old=base.current;
    const dirty=local.current!==(old?.body??"");
    if(!d.enabled||d.encrypted){
      // Opt-out on another device stops future uploads immediately.
      if(old?.enabled&&!dirty)show("");
      accept(d);
    }else if(!dirty||local.current===d.body){
      show(d.body);accept(d);
    }else if((!old&&d.body!=="")||(old&&d.revision!==old.revision)){
      blocked.current=d;setConflict(d);setFailed(false);
    }else{
      accept(d);debounce();
    }
  }
  function enqueue(task:()=>Promise<void>){
    queue.current=queue.current.then(task).catch(()=>{if(active.current)setFailed(true)});
  }
  function reload(){enqueue(read)}
  function flush(enable?:boolean){
    clearTimeout(timer.current);
    enqueue(async()=>{
      const d=base.current;
      if(!sameAccount()||!d||blocked.current||d.encrypted)return;
      const enabled=enable??d.enabled;
      const body=enabled?local.current:"";
      if(enabled===d.enabled && d.body===body)return;
      if(active.current)setBusy(true);
      try{
        const next=await put<Draft>(path,{user_id:uid,revision:d.revision,enabled,body});
        if(next.user_id!==uid||!sameAccount())return;
        accept(next);
        if(enabled&&body!==local.current)debounce();
      }catch(e){
        if(e instanceof ApiError&&e.status===409)await read();
        else throw e;
      }finally{if(active.current)setBusy(false)}
    });
  }
  function debounce(){
    clearTimeout(timer.current);
    if(!active.current)flush();
    else timer.current=window.setTimeout(()=>flush(),500);
  }
  function setText(value:string|((old:string)=>string)){
    show(typeof value==="string"?value:value(local.current));
    if(base.current?.enabled&&!blocked.current)debounce();
  }
  function clearSent(body:string){
    // Never clear text received from another device while delivery was pending.
    if(local.current===body){show("");flush()}
  }
  useEffect(()=>{
    active.current=true;
    reload();
    const changed=(e:{conversation_id:number;revision?:number})=>{
      if(e.conversation_id===id&&(!e.revision||e.revision>(base.current?.revision??0)))reload();
    };
    const cleanups=[on("chat_draft",changed),on("chat_channel",changed),on("realtime_connected",reload),
      on("message",(m:{conversation_id:number;encrypted:boolean;kind:string})=>{if(m.encrypted||m.kind==="service")changed(m)})];
    const visibility=()=>document.hidden?flush():reload();
    document.addEventListener("visibilitychange",visibility);
    window.addEventListener("online",reload);
    return ()=>{
      active.current=false;
      cleanups.forEach(fn=>fn());
      document.removeEventListener("visibilitychange",visibility);
      window.removeEventListener("online",reload);
      flush();
    };
  },[id,uid]);
  function toggle(){
    if(!saved||busy||blocked.current)return;
    const description=saved.enabled
      ?"Выключить синхронизацию и удалить облачный черновик? Текст останется в поле ввода на этом устройстве."
      :"Синхронизировать текст черновика этого чата между устройствами? Сервер получит текст и сохранит его в зашифрованном виде. Вложения останутся на устройстве.";
    if(confirm(description))flush(!saved.enabled);
  }
  const label=saved?.enabled?(busy||saved.body!==text?"Сохраняем черновик…":text?"Черновик сохранён":"Синхронизация включена"):"Облачный черновик";
  const compact=saved?.enabled?(busy||saved.body!==text?"Сохраняем…":text?"Сохранено":"Синхронизация"):"Черновик";
  const controls=<div class="chat-sync">
    {failed?<button type="button" onClick={reload}>Не удалось синхронизировать · Повторить</button>:
     conflict?<div class="chat-sync-conflict" role="alert">
       <strong>На другом устройстве есть изменения</strong>
       <p>{conflict.body||"Облачный черновик удалён"}</p>
       <button type="button" onClick={()=>{accept(conflict);show(conflict.body)}}>Принять изменения</button>
       <button type="button" onClick={()=>{accept(conflict);flush()}}>Оставить мой текст</button>
     </div>:saved?.encrypted?<small>Синхронизация выключена. Веб-версия отправляет текст без сквозного шифрования.</small>:
     saved&&<button type="button" disabled={busy} onClick={toggle} aria-pressed={saved.enabled} aria-label={label} title={label}>
       <span class="sync-full">{label}</span><span class="sync-short" aria-hidden="true">{compact}</span>
     </button>}
  </div>;
  return {text,setText,clearSent,controls,saved,reload};
}

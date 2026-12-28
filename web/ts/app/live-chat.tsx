import { h } from "../vendor/preact/index.js";
import { useLayoutEffect, useRef, useState } from "../vendor/preact/hooks.js";
import { activeAnimations, Attachment, fetchBlob, Photo } from "./api.js";
import { me } from "./session.js";

export type QueueLiveFile = (file:File)=>Promise<void>;
type Release = ()=>void;
declare global {
  interface Window {
    MangoLive?: {
      owner(id:number|null):void;
      mount(node:HTMLElement,options:{onFile:QueueLiveFile; gifts?:boolean; ai?:()=>void}):Release;
      play(node:HTMLElement,load:()=>Promise<Blob>,name?:string):Release;
      gift(node:HTMLElement,key:string):Release;
      fromImage(source:Blob,label?:string):Promise<File>;
    }
  }
}

const liveName=/^mango-live-[a-z0-9_-]{1,80}(?:\.gif)?$/i;
const uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const limit=10*1024*1024;
export const liveLabel=(name:string)=>/^mango-live-gift-/i.test(name)?"Открытка":"Живой стикер";
export function liveDoc(a:Attachment) {
  return !!window.MangoLive && a.kind==="document" && a.ext==="gif" &&
    !!a.size && a.size>0 && a.size<=limit && liveName.test(a.title||"") &&
    uuid.test(a.id) && a.url==="/api/v1/documents/"+a.id+"/download";
}
export function liveFile(file:File) {
  return !!window.MangoLive && file.type==="image/gif" && file.size>0 && file.size<=limit &&
    liveName.test(file.name) && /\.gif$/i.test(file.name);
}

// Studio and AI callbacks can complete after switching the open dialog or account.
// Check both again *before* any upload to the authenticated documents endpoint.
function useQueue(attach:QueueLiveFile) {
  const owner=me()?.id, active=useRef(false), latest=useRef(attach);
  latest.current=attach;
  useLayoutEffect(()=>{active.current=true;return()=>{active.current=false}},[owner]);
  const valid=()=>!!owner && active.current && owner===me()?.id;
  const send=async(file:File)=>{
    if(!valid())return;
    if(!liveFile(file))throw Error("Не удалось подготовить анимацию. Выберите другой файл.");
    await latest.current(file);
  };
  return {valid,send};
}

export function LiveStudio({attach,gifts=false}:{attach:QueueLiveFile;gifts?:boolean}) {
  const host=useRef<HTMLDivElement>(null), [note,setNote]=useState("");
  const owner=me()?.id,{send}=useQueue(attach);
  useLayoutEffect(()=>{
    const root=host.current;
    if(!root||!window.MangoLive||!owner)return;
    const ai=()=>{
      const field=root.closest(".custom-stickers")?.querySelector<HTMLElement>(".ai-sticker-editor button");
      if(!field){setNote("Генерация с ИИ сейчас недоступна. Выберите готового персонажа или свой файл.");return;}
      setNote("");field.scrollIntoView({block:"center"});field.focus({preventScroll:true});
    };
    return window.MangoLive.mount(root,{onFile:send,gifts,ai:gifts?undefined:ai});
  },[owner,gifts]);
  if(!window.MangoLive||!owner)return null;
  return <div class="sn-live-studio">
    <div ref={host}/>
    <small class="muted">GIF загрузится в ваши документы. В чат он попадёт после нажатия «Отправить».</small>
    {note&&<p role="status">{note}</p>}
  </div>;
}

export function AnimateResult({photo,attach,disabled}:{photo:Photo;attach:QueueLiveFile;disabled:boolean}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const {valid,send}=useQueue(attach);
  async function animate(){
    if(busy||disabled||!window.MangoLive||!valid())return;
    setBusy(true);setError("");
    try {
      if(!uuid.test(photo.id))throw Error();
      const image=await fetchBlob("/media/"+photo.id+"/full?acl=2");
      if(!valid())return;
      await send(await window.MangoLive.fromImage(image,"Стикер с ИИ"));
    } catch { if(valid())setError("Не удалось создать анимацию. Проверьте доступ к изображению и число вложений."); }
    finally { if(valid())setBusy(false); }
  }
  return window.MangoLive?<div>
    <button type="button" class="ghost" disabled={disabled||busy} onClick={animate}>
      {busy?"Создаём анимацию…":"Оживить и прикрепить"}
    </button>
    {error&&<span role="alert">{error}</span>}
  </div>:null;
}

export function AnimatedGift({name,size=88}:{name:string;size?:number}) {
  const ref=useRef<HTMLSpanElement>(null);
  const enabled=!!window.MangoLive && activeAnimations(me()).gifts!=="off";
  useLayoutEffect(()=>{
    return enabled&&ref.current ? window.MangoLive?.gift(ref.current,name) : undefined;
  },[name,enabled]);
  return enabled?<span class="sn-live-gift" role="img" aria-label={name} ref={ref}
    style={{display:"inline-block",width:size,maxWidth:"100%",verticalAlign:"middle"}}/>:<span>🎁</span>;
}

export function LivePlayer({doc,file}:{doc?:Attachment;file?:File}) {
  const ref=useRef<HTMLDivElement>(null),owner=me()?.id;
  const name=liveLabel(doc?.title||file?.name||"");
  useLayoutEffect(()=>{
    if(!owner||!window.MangoLive||!ref.current)return;
    let active=true;
    const release=window.MangoLive.play(ref.current,async()=>{
      if(!active||me()?.id!==owner)throw Error();
      if(file&&liveFile(file))return file;
      if(!doc||!liveDoc(doc))throw Error();
      // Documents are intentionally served as octet-stream. Only the same-origin
      // attachment endpoint is eligible, never a URL from user-supplied text.
      const blob=await fetchBlob(doc.url);
      if(!active||me()?.id!==owner||blob.size!==doc.size)throw Error();
      return blob.slice(0,blob.size,"image/gif");
    },name);
    return ()=>{active=false;release()};
  },[doc?.id,doc?.url,doc?.size,file,owner,name]);
  return <div ref={ref} class="sn-live-player" style={file?{width:48,flexShrink:0}:{width:210,maxWidth:"100%"}}/>;
}

export function GreetingCard({attach}:{attach:QueueLiveFile}) {
  const [open,setOpen]=useState(false);
  if(!window.MangoLive)return null;
  return <div class="sn-live-cards">
    <button type="button" class="ghost" aria-expanded={open} onClick={()=>setOpen(!open)}>
      {open?"Свернуть открытки":"Бесплатные открытки для чата"}
    </button>
    {open&&<LiveStudio attach={attach} gifts/>}
  </div>;
}

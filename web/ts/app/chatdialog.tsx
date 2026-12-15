import { h, ComponentChildren } from "../vendor/preact/index.js";
import { useEffect, useRef } from "../vendor/preact/hooks.js";
import { Icon } from "./shellparts.js";

export function useChatDesign() {
 useEffect(()=>{
   for(const id of ["chat-design","chat-workspace"]){
     if(document.getElementById(id))continue;
     const link=document.createElement("link");
     link.id=id;link.rel="stylesheet";link.href=`/static/${id}.css`;document.head.append(link);
   }
 },[]);
}

export function ChatDialog({title,close,back,children}:{title:string;close:()=>void;back?:()=>void;children:ComponentChildren}) {
 const dialog=useRef<HTMLDialogElement>(null);
 useChatDesign();
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;dialog.current?.showModal();return()=>{dialog.current?.close();if(previous?.isConnected)previous.focus()}},[]);
 return <dialog ref={dialog} class="chat-dialog" aria-label={title} onCancel={e=>{e.preventDefault();close()}}>
  <header class="chat-dialog-head">{back&&<button type="button" class="icon-btn" aria-label="Назад к меню беседы" onClick={back}>←</button>}<h2>{title}</h2><button type="button" class="icon-btn" aria-label="Закрыть окно" onClick={close}><Icon name="close"/></button></header>
  <div class="chat-dialog-body">{children}</div>
 </dialog>;
}

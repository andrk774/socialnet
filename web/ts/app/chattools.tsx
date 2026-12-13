import { h } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { ChatDialog } from "./chatdialog.js";
import { ChatExtensions } from "./chatextensions.js";
import { CallRoomsCard } from "./conference.js";
import { Icon } from "./shellparts.js";

import {MessageTrash} from "./message-trash.js";
import {Message} from "./api.js";
import {translate as t} from "./i18n.js";
export function ChatTools({id,group,restore}:{id:number;group:boolean;restore:(m:Message)=>void}) {
 const [panel,setPanel]=useState<"menu"|"room"|"topics"|"trash"|null>(null);
 const topics=group?"Темы и отложенные сообщения":"Отложенные сообщения";
 return <div class="chat-tools"><button type="button" class="icon-btn" aria-label="Меню беседы" aria-haspopup="dialog" aria-expanded={panel!==null} onClick={()=>setPanel("menu")}><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button>
 {panel&&<ChatDialog title={panel==="trash"?t("trash.title"):panel==="menu"?"Возможности беседы":panel==="room"?"Комната звонка":topics} close={()=>setPanel(null)} back={panel!=="menu"?()=>setPanel("menu"):undefined}>
  {panel==="menu"?<div class="chat-tool-options">
   <button type="button" onClick={()=>setPanel("room")}><span class="chat-tool-symbol"><Icon name="phone"/></span><span><strong>Комната звонка</strong><small>Созвон, экран и совместное видео</small></span><span aria-hidden="true">›</span></button>
   <button type="button" onClick={()=>setPanel("topics")}><span class="chat-tool-symbol"><Icon name="clock"/></span><span><strong>{topics}</strong><small>{group?"Обсуждения и отправка в нужное время":"Подготовьте сообщение заранее"}</small></span><span aria-hidden="true">›</span></button>
   <button type="button" onClick={()=>setPanel("trash")}><span class="chat-tool-symbol"><Icon name="trash"/></span><strong>{t("trash.title")}</strong><span aria-hidden="true">›</span></button>
  </div>:panel==="trash"?<MessageTrash id={id} restore={restore}/>:panel==="room"?<CallRoomsCard conversationID={id}/>:<ChatExtensions id={id} group={group}/>}
 </ChatDialog>}
 </div>;
}

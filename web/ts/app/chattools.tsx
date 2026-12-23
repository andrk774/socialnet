import { h, ComponentChildren } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { ChatDialog } from "./chatdialog.js";
import { ChatExtensions } from "./chatextensions.js";
import { CallRoomsCard } from "./conference.js";
import { Icon } from "./shellparts.js";
import {MessageTrash} from "./message-trash.js";
import {Message} from "./api.js";
import {translate as t} from "./i18n.js";
import { BusinessSettings, ChannelPanel } from "./chatworkspace.js";

interface Props {
 sync?:{enabled:boolean;busy:boolean;toggle:()=>void;status:string};
 insertTemplate?:(value:string)=>void;
 id:number;group:boolean;restore:(m:Message)=>void;
 role?:string;encrypted?:boolean;event?:boolean;changed:()=>void;translation:ComponentChildren;
}

export function ChatTools({id,group,sync,insertTemplate,restore,role,encrypted,event,changed,translation}:Props) {
 const [panel,setPanel]=useState<"menu"|"templates"|"room"|"topics"|"trash"|"channel"|"translate"|null>(null);
 const topics=group?"Темы и отложенные сообщения":"Отложенные сообщения";
 return <div class="chat-tools"><button type="button" class="icon-btn" aria-label="Меню беседы" aria-haspopup="dialog" aria-expanded={panel!==null} onClick={()=>setPanel("menu")}><svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button>
 {panel&&<ChatDialog title={panel==="templates"?"Шаблоны и автоответ":panel==="channel"?"Канал":panel==="translate"?"Перевод сообщений":panel==="trash"?t("trash.title"):panel==="menu"?"Возможности беседы":panel==="room"?"Комната звонка":topics} close={()=>setPanel(null)} back={panel!=="menu"?()=>setPanel("menu"):undefined}>
  {panel==="menu"?<div class="chat-tool-options">
   <button type="button" onClick={()=>setPanel("room")}><span class="chat-tool-symbol"><Icon name="phone"/></span><span><strong>Комната звонка</strong><small>Созвон, экран и совместное видео</small></span><span aria-hidden="true">›</span></button>
   {!encrypted&&sync&&<button type="button" aria-pressed={sync.enabled} disabled={sync.busy} onClick={sync.toggle}><span class="chat-tool-symbol"><Icon name="settings"/></span><span><strong>Синхронизация</strong><small>Черновик · {sync.status}</small></span><span aria-hidden="true">{sync.enabled?"✓":"○"}</span></button>}
   {!encrypted&&insertTemplate&&<button type="button" onClick={()=>setPanel("templates")}><span class="chat-tool-symbol"><Icon name="file"/></span><span><strong>Шаблоны</strong><small>Быстрые ответы и автоответ</small></span><span aria-hidden="true">›</span></button>}
   {!encrypted&&<button type="button" onClick={()=>setPanel("topics")}><span class="chat-tool-symbol"><Icon name="clock"/></span><span><strong>{topics}</strong><small>{group?"Обсуждения и отправка в нужное время":"Подготовьте сообщение заранее"}</small></span><span aria-hidden="true">›</span></button>}
   {group&&!event&&(role==="owner"||role==="admin")&&<button type="button" onClick={()=>setPanel("channel")}><span class="chat-tool-symbol"><Icon name="grid"/></span><span><strong>Канал</strong><small>Права публикации и статистика</small></span><span aria-hidden="true">›</span></button>}
   {!encrypted&&<button type="button" onClick={()=>setPanel("translate")}><span class="chat-tool-symbol"><Icon name="message"/></span><span><strong>Перевод сообщений</strong><small>Язык и автоперевод</small></span><span aria-hidden="true">›</span></button>}
   <button type="button" onClick={()=>setPanel("trash")}><span class="chat-tool-symbol"><Icon name="trash"/></span><strong>{t("trash.title")}</strong><span aria-hidden="true">›</span></button>
  </div>:panel==="templates"?(!encrypted&&insertTemplate?<BusinessSettings insert={value=>{insertTemplate(value);setPanel(null)}}/>:<p>Шаблоны недоступны в этом диалоге.</p>):panel==="translate"?translation:panel==="channel"?<ChannelPanel id={id} owner={role==="owner"} changed={changed}/>:panel==="trash"?<MessageTrash id={id} restore={restore}/>:panel==="room"?<CallRoomsCard conversationID={id}/>:<ChatExtensions id={id} group={group}/>}
 </ChatDialog>}
 </div>;
}

import { h, Fragment } from "../vendor/preact/index.js";
import { useState } from "../vendor/preact/hooks.js";
import { get, put, post } from "./api.js";
import { ChatDialog } from "./chatdialog.js";
import { ErrorLine, Loading, useLoad } from "./ui.js";

type Business={auto_reply:string;templates:string[]};
export function BusinessPanel({insert}:{insert?:(text:string)=>void}) {
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" class="chip" onClick={()=>setOpen(true)}>{insert?"Шаблоны":"Для бизнеса"}</button>
    {open&&<ChatDialog title="Шаблоны и автоответ" close={()=>setOpen(false)}>
      <BusinessSettings insert={insert?text=>{insert(text);setOpen(false)}:undefined}/>
    </ChatDialog>}
  </>;
}

export function BusinessSettings({insert}:{insert?:(text:string)=>void}){
  const path="/messages/business";
  const result=useLoad(()=>get<Business>(path),[]);
  const [busy,setBusy]=useState(false),[saved,setSaved]=useState(false),[error,setError]=useState<unknown>(null);
  const data=result.data;
  if(!data)return result.error?<ErrorLine error={result.error}/>:<Loading/>;
  function update(value:Business){setSaved(false);result.set(value)}
  return <form class="chat-extensions" onSubmit={async e=>{
    e.preventDefault();
    if(busy)return;
    setBusy(true);setError(null);
    try{result.set(await put<Business>(path,data));setSaved(true)}catch(err){setError(err)}finally{setBusy(false)}
  }}>
    <section class="chat-settings-card">
      <h3>Быстрые ответы</h3>
      {data.templates.map((text,i)=><div key={i} class="chat-template">
        <textarea aria-label={`Шаблон ${i+1}`} value={text} maxLength={1000} required disabled={busy} onInput={e=>update({...data,templates:data.templates.map((v,j)=>i===j?e.currentTarget.value:v)})}/>
        {insert&&<button type="button" disabled={!text.trim()||busy} onClick={()=>insert(text)}>Вставить в сообщение</button>}
        <button type="button" disabled={busy} onClick={()=>update({...data,templates:data.templates.filter((_,j)=>i!==j)})}>Удалить</button>
      </div>)}
      <button type="button" disabled={busy||data.templates.length>=12} onClick={()=>update({...data,templates:[...data.templates,""]})}>Добавить шаблон</button>
    </section>
    <section class="chat-settings-card">
      <label>Автоответ в личных диалогах
        <textarea maxLength={1000} disabled={busy} placeholder="Спасибо за сообщение! Мы ответим в рабочее время." value={data.auto_reply} onInput={e=>update({...data,auto_reply:e.currentTarget.value})}/>
      </label>
      <p class="muted">После сохранения этот текст отправится в ответ на входящее сообщение каждому собеседнику не чаще раза в сутки. Диалоги со сквозным шифрованием исключены. Очистите поле и сохраните, чтобы выключить автоответ.</p>
    </section>
    <ErrorLine error={error}/>
    {saved&&<p role="status">Настройки сохранены</p>}
    <button class="primary" disabled={busy||data.templates.some(t=>!t.trim())}>Сохранить настройки</button>
  </form>;
}

interface Channel {enabled:boolean;subscribers:number;new_subscribers:number;posts:number;reach:number;views:number;reactions:number}
export function ChannelPanel({id,owner,changed}:{id:number;owner:boolean;changed:()=>void}){
  const path=`/conversations/${id}/channel`;
  const result=useLoad(()=>get<Channel>(path),[id]);
  const [error,setError]=useState<unknown>(null),[busy,setBusy]=useState(false);
  const data=result.data;
  if(!data)return result.error?<ErrorLine error={result.error}/>:<Loading/>;
  return <section class="chat-settings-card">
    <h3>{data.enabled?"Статистика канала":"Режим канала"}</h3>
    <p>В канале публикуют владелец и администраторы. Подписчики могут читать сообщения и ставить реакции.</p>
    {data.enabled&&<>
      <dl class="chat-stats">{[["Подписчики",data.subscribers],["Новые подписки",data.new_subscribers],["Публикации",data.posts],["Охват",data.reach],["Просмотры",data.views],["Реакции",data.reactions]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <p class="muted">За последние 30 дней с момента включения канала. Подписчики — текущие участники без администраторов. Просмотры оценены по отметкам о прочтении, охват учитывает каждого читателя один раз.</p>
      <button type="button" onClick={result.reload}>Обновить</button>
    </>}
    <ErrorLine error={error}/>
    {owner&&<button type="button" disabled={busy} onClick={async()=>{
      if(!confirm(data.enabled?"Вернуться к обычной беседе? При повторном включении статистика начнётся заново.":"Включить канал? Публиковать смогут только администраторы. Отложенные сообщения остальных участников не будут отправлены в режиме канала."))return;
      setBusy(true);setError(null);
      try{await put(path,{enabled:!data.enabled});result.reload();changed()}catch(e){setError(e)}finally{setBusy(false)}
    }}>{data.enabled?"Вернуться к беседе":"Включить канал"}</button>}
  </section>;
}

export function VoiceTranscript({voice,id,mid,own}:{voice:string;id:number;mid:number;own:boolean}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState<unknown>(null);
  const [text,setText]=useState(""),[notice,setNotice]=useState("");
  async function run(task:()=>Promise<void>){
    if(busy)return;
    setBusy(true);setError(null);setNotice("");
    try{await task()}catch(e){setError(e)}finally{setBusy(false)}
  }
  function consent(allowed:boolean){
    if(allowed&&!confirm("Разрешить получателям передавать эту запись в Mango AI для расшифровки?"))return;
    void run(async()=>{await put(`/voice/${voice}/transcription-consent`,{allowed});setNotice(allowed?"Расшифровка разрешена":"Разрешение отозвано")});
  }
  return <details class="chat-transcript"><summary>Расшифровка с Mango AI</summary>
    <p>Эта запись будет передана в Mango AI. Расходуется запрос ИИ. Результат увидите только вы.</p>
    {own&&<div>
      <button type="button" class="link" disabled={busy} onClick={()=>consent(true)}>Разрешить получателям</button>
      <button type="button" class="link" disabled={busy} onClick={()=>consent(false)}>Отозвать разрешение</button>
    </div>}
    {notice&&<p role="status">{notice}</p>}
    <ErrorLine error={error}/>
    {text?<p>{text}</p>:<button type="button" disabled={busy} onClick={()=>void run(async()=>{
      const result=await post<{text:string}>(`/conversations/${id}/messages/${mid}/transcribe`,{voice_id:voice,consent:true});
      setText(result.text)
    })}>{busy?"Распознаём…":"Передать запись и расшифровать"}</button>}
  </details>;
}

export function ChatMiniApps({select}:{select:(text:string)=>void}){
  const apps=useLoad(()=>get<{items:{id:number;name:string}[]}>("/app-directory?view=catalog&kind=miniapp"),[]);
  return <div class="chat-choice-list">
    <ErrorLine error={apps.error}/>
    {!apps.data&&!apps.error&&<Loading/>}
    {apps.data?.items.length===0&&<p>В каталоге пока нет мини-приложений.</p>}
    {apps.data?.items.map(app=><button key={app.id} type="button" onClick={()=>select(`Мини-приложение: ${app.name}\n/mini-apps/${app.id}`)}>{app.name}</button>)}
  </div>
}
